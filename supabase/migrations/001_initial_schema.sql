-- ============================================================================
-- Migration 001: Initial Core Schema, Helper Functions, Storage & Base RLS
-- Brand: DP Studio (New Digital Point)
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Admins table (Database-backed RBAC source of truth)
create table if not exists public.admins (
  uid uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  role text not null default 'super_admin' check (role in ('super_admin', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Server-side helpers to check verified admin permissions safely
create or replace function public.is_dp_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    auth.uid() is not null
    and exists (
      select 1 from public.admins a
      where a.uid = auth.uid()
    );
$$;

create or replace function public.is_dp_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    auth.uid() is not null
    and exists (
      select 1 from public.admins a
      where a.uid = auth.uid()
        and a.role = 'super_admin'
    );
$$;

-- Backward-compatible alias for legacy policy/doc references
create or replace function public.is_fuglu_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_dp_admin();
$$;

revoke all on function public.is_dp_admin() from public;
revoke all on function public.is_dp_super_admin() from public;
revoke all on function public.is_fuglu_admin() from public;
grant execute on function public.is_dp_admin() to authenticated, service_role;
grant execute on function public.is_dp_super_admin() to authenticated, service_role;
grant execute on function public.is_fuglu_admin() to authenticated, service_role;

-- 2. Categories
create table if not exists public.categories (
  id text primary key,
  slug text not null unique,
  name_bn text not null,
  name_en text not null,
  description_bn text not null default '',
  description_en text not null default '',
  image_url text not null default '',
  sort_order integer not null default 10,
  is_active boolean not null default true,
  is_core boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Products
create table if not exists public.products (
  id text primary key,
  category_id text not null references public.categories(id) on update cascade on delete restrict,
  slug text not null unique,
  title_bn text not null,
  title_en text not null,
  subtitle_bn text not null default '',
  subtitle_en text not null default '',
  description_bn text not null default '',
  description_en text not null default '',
  seo_title text not null default '',
  seo_description text not null default '',
  tags text[] not null default '{}',
  sku text not null,
  price_bdt numeric(12, 2) not null check (price_bdt > 0),
  compare_at_price_bdt numeric(12, 2),
  images jsonb not null default '[]'::jsonb,
  promo_video_url text,
  variants jsonb not null default '[]'::jsonb,
  featured boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_category on public.products(category_id);
create index if not exists idx_products_active on public.products(is_active);

-- 4. Product variant live stock (row-locked FOR UPDATE during checkout)
create table if not exists public.product_stock (
  id text primary key,
  product_id text not null references public.products(id) on delete cascade,
  variant_id text not null,
  stock integer not null check (stock >= 0),
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_stock_product on public.product_stock(product_id);

-- 5. Promo landing funnels
create table if not exists public.promo_pages (
  id text primary key,
  slug text not null unique,
  title_bn text not null,
  title_en text not null,
  eyebrow_bn text not null default '',
  eyebrow_en text not null default '',
  subtitle_bn text not null default '',
  subtitle_en text not null default '',
  product_id text not null,
  offer_price_bdt numeric(12, 2) not null check (offer_price_bdt > 0),
  benefits_bn jsonb not null default '[]'::jsonb,
  benefits_en jsonb not null default '[]'::jsonb,
  hero_image_url text not null default '',
  promo_video_caption_bn text not null default '',
  promo_video_caption_en text not null default '',
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Customers (strictly PII isolated)
create table if not exists public.customers (
  uid uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null,
  phone text not null default '',
  default_address text not null default '',
  default_city text not null default 'Dhaka',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. Orders (strictly PII isolated)
create table if not exists public.orders (
  id text primary key,
  order_number text not null unique,
  customer_uid uuid references auth.users(id) on delete set null,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  address text not null,
  city text not null,
  shipping_zone text not null check (shipping_zone in ('dhaka', 'outside_dhaka')),
  items jsonb not null default '[]'::jsonb,
  subtotal_bdt numeric(12, 2) not null check (subtotal_bdt >= 0),
  delivery_fee_bdt numeric(12, 2) not null check (delivery_fee_bdt >= 0),
  total_bdt numeric(12, 2) not null check (total_bdt >= 0),
  payment_method text not null check (payment_method in ('cod', 'bkash', 'nagad', 'rocket', 'card')),
  payment_reference text,
  payment_verification_status text not null default 'pending_cod'
    check (payment_verification_status in ('pending_cod', 'manual_unverified', 'gateway_not_integrated', 'verified')),
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'shipped', 'delivered', 'cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_customer on public.orders(customer_uid, created_at desc);

-- 8. Order Tracking summary (zero customer PII)
create table if not exists public.order_tracking (
  order_number text primary key,
  status text not null default 'pending',
  payment_method text not null default 'cod',
  payment_verification_status text not null default 'pending_cod',
  city text not null default '',
  item_count integer not null default 1,
  subtotal_bdt numeric(12, 2) not null default 0,
  delivery_fee_bdt numeric(12, 2) not null default 0,
  total_bdt numeric(12, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 9. Support tickets (Contact Form, Wholesale Inquiries & Agent B escalations)
create table if not exists public.support_tickets (
  id text primary key,
  source text not null check (source in ('agent_b', 'contact_form', 'wholesale_inquiry')),
  customer_uid uuid references auth.users(id) on delete set null,
  customer_name text not null,
  customer_contact text not null default '',
  order_number text,
  question text not null,
  agent_reply_summary text,
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. Site settings ('public' storefront CMS vs 'admin_integrations')
create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Enable RLS on all core tables
alter table public.admins enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_stock enable row level security;
alter table public.promo_pages enable row level security;
alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.order_tracking enable row level security;
alter table public.support_tickets enable row level security;
alter table public.site_settings enable row level security;

-- AI STUDIO NOTE:
-- Every PL/pgSQL DO block must end with `END;` before the closing `$$;` delimiter.
-- Audit all migration files for this syntax and validate PostgreSQL/Supabase catalog
-- identifiers before asking the user to execute migrations.

-- Enable Realtime only for product_stock deltas
do $$
begin
  -- AI STUDIO NOTE:
-- Supabase PostgreSQL exposes pg_publication.pubname (not pgname).
-- Keep this catalog check on `pubname`. When reviewing or generating future
-- migrations, verify PostgreSQL system-catalog column names against the
-- target Supabase PostgreSQL version and audit all remaining migrations for
-- similar compatibility/identifier errors before asking the user to run them.
if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'product_stock'
    ) then
      alter publication supabase_realtime add table public.product_stock;
    end if;
  end if;
end;
$$;

-- Ensure public storage bucket 'fuglu-media' exists (safe idempotent insert if storage schema is present)
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public)
    values ('fuglu-media', 'fuglu-media', true)
    on conflict (id) do update set public = true;
  end if;
end;
$$;
