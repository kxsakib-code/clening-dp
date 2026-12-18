-- ============================================================================
-- Migration 008: Production Readiness (SSLCommerz, Email Logs, Media Assets,
-- Meta CAPI Deduplication, Automated Order Tracking Sync, and Final Hardening)
-- ============================================================================

-- 1. Orders gateway, payment transaction linkage & CAPI deduplication columns
alter table public.orders
  add column if not exists payment_gateway text,
  add column if not exists payment_tx_id text,
  add column if not exists paid_at timestamptz,
  add column if not exists capi_purchase_sent_at timestamptz;

-- Expand payment_verification_status CHECK constraint for live SSLCommerz states
alter table public.orders
  drop constraint if exists orders_payment_verification_status_check;

alter table public.orders
  add constraint orders_payment_verification_status_check
  check (
    payment_verification_status in (
      'pending_cod',
      'manual_unverified',
      'gateway_not_integrated',
      'awaiting_gateway',
      'verified',
      'failed',
      'refunded'
    )
  );

create index if not exists idx_orders_payment_tx_id
  on public.orders(payment_tx_id)
  where payment_tx_id is not null;

-- 2. Payment Transactions table (SSLCommerz / Gateway Audit Trail)
create table if not exists public.payment_transactions (
  id text primary key,
  tran_id text not null unique,
  order_id text not null references public.orders(id) on delete cascade,
  order_number text not null,
  gateway text not null default 'sslcommerz',
  amount_bdt numeric(12, 2) not null check (amount_bdt >= 0),
  currency text not null default 'BDT',
  status text not null default 'initiated'
    check (status in ('initiated', 'validated', 'failed', 'cancelled', 'refunded')),
  session_key text,
  val_id text,
  bank_tran_id text,
  validated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.payment_transactions enable row level security;

create index if not exists idx_payment_tx_order_id on public.payment_transactions(order_id);
create index if not exists idx_payment_tx_order_number on public.payment_transactions(order_number);
create index if not exists idx_payment_tx_status_created on public.payment_transactions(status, created_at desc);

drop trigger if exists trg_touch_updated_at_payment_transactions on public.payment_transactions;
create trigger trg_touch_updated_at_payment_transactions
  before update on public.payment_transactions
  for each row execute function public.touch_updated_at();

drop policy if exists "payment_transactions_admin_only" on public.payment_transactions;
create policy "payment_transactions_admin_only" on public.payment_transactions
  for all
  using (public.is_dp_admin()) with check (public.is_dp_admin());

-- 3. Transactional Email Delivery Logs table
create table if not exists public.email_logs (
  id text primary key,
  order_number text,
  template text not null,
  recipient text not null,
  provider text not null,
  status text not null check (status in ('sent', 'failed', 'not_configured')),
  provider_message_id text,
  attempts integer not null default 1 check (attempts >= 0),
  last_error text,
  created_at timestamptz not null default now()
);

alter table public.email_logs enable row level security;

create index if not exists idx_email_logs_created_desc on public.email_logs(created_at desc);
create index if not exists idx_email_logs_order_number on public.email_logs(order_number)
  where order_number is not null;

drop policy if exists "email_logs_admin_only" on public.email_logs;
create policy "email_logs_admin_only" on public.email_logs
  for all
  using (public.is_dp_admin()) with check (public.is_dp_admin());

-- 4. Verified Media Assets Registry (Magic-byte validated CDN objects)
create table if not exists public.media_assets (
  id text primary key,
  bucket text not null default 'fuglu-media',
  object_path text not null,
  public_url text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint media_assets_bucket_path_uniq unique (bucket, object_path)
);

alter table public.media_assets enable row level security;

create index if not exists idx_media_assets_created_desc on public.media_assets(created_at desc);
create index if not exists idx_media_assets_uploaded_by on public.media_assets(uploaded_by)
  where uploaded_by is not null;

drop policy if exists "media_assets_admin_read_write" on public.media_assets;
create policy "media_assets_admin_read_write" on public.media_assets
  for all
  using (public.is_dp_admin()) with check (public.is_dp_admin());

-- 5. Automatic Order Tracking Synchronization Trigger
-- Keeps public.order_tracking cleanly in sync on every order insert/update (RPC, IPN, or Admin)
create or replace function public.sync_order_tracking_from_orders()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item_count integer := 1;
begin
  if jsonb_typeof(new.items) = 'array' and jsonb_array_length(new.items) > 0 then
    select greatest(
      1,
      coalesce(sum(greatest(1, coalesce((elem ->> 'quantity')::integer, 1))), 1)
    )
    into v_item_count
    from jsonb_array_elements(new.items) as elem;
  end if;

  insert into public.order_tracking (
    order_number,
    status,
    payment_method,
    payment_verification_status,
    city,
    item_count,
    subtotal_bdt,
    discount_bdt,
    promo_code,
    delivery_fee_bdt,
    total_bdt,
    created_at,
    updated_at
  ) values (
    new.order_number,
    new.status,
    new.payment_method,
    new.payment_verification_status,
    new.city,
    v_item_count,
    new.subtotal_bdt,
    coalesce(new.discount_bdt, 0),
    new.promo_code,
    new.delivery_fee_bdt,
    new.total_bdt,
    new.created_at,
    now()
  )
  on conflict (order_number) do update
  set status = excluded.status,
      payment_method = excluded.payment_method,
      payment_verification_status = excluded.payment_verification_status,
      city = excluded.city,
      item_count = excluded.item_count,
      subtotal_bdt = excluded.subtotal_bdt,
      discount_bdt = excluded.discount_bdt,
      promo_code = excluded.promo_code,
      delivery_fee_bdt = excluded.delivery_fee_bdt,
      total_bdt = excluded.total_bdt,
      updated_at = now();

  return new;
end;
$$;

drop trigger if exists trg_sync_order_tracking_from_orders on public.orders;
create trigger trg_sync_order_tracking_from_orders
  after insert or update of
    status,
    payment_method,
    payment_verification_status,
    city,
    items,
    subtotal_bdt,
    discount_bdt,
    promo_code,
    delivery_fee_bdt,
    total_bdt
  on public.orders
  for each row execute function public.sync_order_tracking_from_orders();

-- Backfill order_tracking for any pre-existing orders
insert into public.order_tracking (
  order_number,
  status,
  payment_method,
  payment_verification_status,
  city,
  item_count,
  subtotal_bdt,
  discount_bdt,
  promo_code,
  delivery_fee_bdt,
  total_bdt,
  created_at,
  updated_at
)
select
  o.order_number,
  o.status,
  o.payment_method,
  o.payment_verification_status,
  o.city,
  greatest(
    1,
    coalesce(
      (select sum(greatest(1, coalesce((elem ->> 'quantity')::integer, 1)))
       from jsonb_array_elements(coalesce(o.items, '[]'::jsonb)) as elem),
      1
    )
  ),
  o.subtotal_bdt,
  coalesce(o.discount_bdt, 0),
  o.promo_code,
  o.delivery_fee_bdt,
  o.total_bdt,
  o.created_at,
  now()
from public.orders o
on conflict (order_number) do nothing;
