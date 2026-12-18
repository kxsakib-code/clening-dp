-- ============================================================================
-- Migration 002: Master Commerce Enhancements
-- Adds hierarchical categories, product attributes (sizes/colors), promo_codes,
-- wishlists, first-party analytics events, order discount/invoice fields,
-- and wholesale_inquiry support ticket source.
-- ============================================================================

-- 1. Hierarchical Categories (parent_id + level)
alter table public.categories
  add column if not exists parent_id text references public.categories(id) on delete restrict,
  add column if not exists level integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'categories_level_nonneg_chk' and conrelid = 'public.categories'::regclass
  ) then
    alter table public.categories
      add constraint categories_level_nonneg_chk check (level >= 0);
  end if;
end; $$;

create index if not exists idx_categories_parent on public.categories(parent_id);
create index if not exists idx_categories_active_sort on public.categories(is_active, sort_order);

-- 2. Product taxonomy & variant attributes
alter table public.products
  add column if not exists subcategory_id text references public.categories(id) on update cascade on delete set null,
  add column if not exists sizes text[] not null default '{}',
  add column if not exists colors text[] not null default '{}',
  add column if not exists color_options jsonb not null default '[]'::jsonb;

create index if not exists idx_products_subcategory on public.products(subcategory_id);

-- 3. Promo Codes table
create table if not exists public.promo_codes (
  id text primary key,
  code text not null unique,
  description_bn text not null default '',
  description_en text not null default '',
  discount_percent integer not null check (discount_percent between 1 and 90),
  min_order_bdt integer not null default 0 check (min_order_bdt >= 0),
  max_discount_bdt integer check (max_discount_bdt is null or max_discount_bdt > 0),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  used_count integer not null default 0 check (used_count >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.promo_codes enable row level security;
create index if not exists idx_promo_codes_code_active on public.promo_codes(code, is_active);

-- 4. Customer Wishlists table
create table if not exists public.wishlists (
  customer_uid uuid primary key references auth.users(id) on delete cascade,
  product_ids text[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.wishlists enable row level security;

-- 5. First-Party Analytics Events table
create table if not exists public.site_analytics_events (
  id text primary key,
  visitor_id text not null,
  session_id text not null,
  event_type text not null,
  path text not null default '/',
  product_id text,
  order_number text,
  created_at timestamptz not null default now()
);

alter table public.site_analytics_events enable row level security;

create index if not exists idx_analytics_created_at on public.site_analytics_events(created_at desc);
create index if not exists idx_analytics_event_type_created on public.site_analytics_events(event_type, created_at desc);
create index if not exists idx_analytics_visitor_created on public.site_analytics_events(visitor_id, created_at desc);
create index if not exists idx_analytics_session_created on public.site_analytics_events(session_id, created_at desc);

-- 6. Order promo, invoice, and idempotency columns
alter table public.orders
  add column if not exists invoice_number text,
  add column if not exists discount_bdt numeric(12, 2) not null default 0,
  add column if not exists promo_code text,
  add column if not exists idempotency_key text;

update public.orders
set invoice_number = 'INV-' || order_number
where invoice_number is null;

alter table public.orders
  alter column invoice_number set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_discount_nonneg_chk' and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_discount_nonneg_chk check (discount_bdt >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_invoice_number_key' and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_invoice_number_key unique (invoice_number);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_idempotency_key_key' and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_idempotency_key_key unique (idempotency_key);
  end if;
end; $$;

alter table public.order_tracking
  add column if not exists discount_bdt numeric(12, 2) not null default 0,
  add column if not exists promo_code text;

-- 7. Support Tickets source constraint update (allow wholesale_inquiry)
alter table public.support_tickets
  drop constraint if exists support_tickets_source_check;

alter table public.support_tickets
  add constraint support_tickets_source_check
  check (source in ('agent_b', 'contact_form', 'wholesale_inquiry'));
