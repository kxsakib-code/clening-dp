-- ============================================================================
-- Migration 004: Foreign Keys, Unique Constraints, and Query Indexes
-- Hardens relational integrity across catalog, orders, tracking, and CRM.
-- ============================================================================

-- 1. Ensure product_stock enforces unique (product_id, variant_id)
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'product_stock_product_variant_uniq'
      and conrelid = 'public.product_stock'::regclass
  ) then
    alter table public.product_stock
      add constraint product_stock_product_variant_uniq unique (product_id, variant_id);
  end if;
end; $$;

-- 2. Bind promo_pages.product_id to public.products(id) ON DELETE RESTRICT
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'promo_pages_product_id_fkey'
      and conrelid = 'public.promo_pages'::regclass
  ) then
    -- Only attach FK cleanly if no legacy orphaned rows exist
    if not exists (
      select 1 from public.promo_pages pp
      where not exists (select 1 from public.products p where p.id = pp.product_id)
    ) then
      alter table public.promo_pages
        add constraint promo_pages_product_id_fkey
        foreign key (product_id) references public.products(id)
        on update cascade on delete restrict;
    end if;
  end if;
end; $$;

create index if not exists idx_promo_pages_product on public.promo_pages(product_id);
create index if not exists idx_promo_pages_published on public.promo_pages(is_published);

-- 3. Bind order_tracking.order_number to public.orders(order_number) ON DELETE CASCADE
delete from public.order_tracking ot
where not exists (
  select 1 from public.orders o where o.order_number = ot.order_number
);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'order_tracking_order_number_fkey'
      and conrelid = 'public.order_tracking'::regclass
  ) then
    alter table public.order_tracking
      add constraint order_tracking_order_number_fkey
      foreign key (order_number) references public.orders(order_number)
      on update cascade on delete cascade;
  end if;
end; $$;

-- 4. High-value operational & storefront indexes
create index if not exists idx_products_cat_active_created
  on public.products(category_id, is_active, created_at desc);

create index if not exists idx_products_featured_active
  on public.products(featured, is_active)
  where is_active = true;

create index if not exists idx_orders_status_created
  on public.orders(status, created_at desc);

create index if not exists idx_orders_created_desc
  on public.orders(created_at desc);

create index if not exists idx_orders_customer_phone
  on public.orders(customer_phone);

create index if not exists idx_customers_email
  on public.customers(email);

create index if not exists idx_customers_created_desc
  on public.customers(created_at desc);

create index if not exists idx_support_tickets_status_created
  on public.support_tickets(status, created_at desc);

create index if not exists idx_support_tickets_customer_uid
  on public.support_tickets(customer_uid, created_at desc)
  where customer_uid is not null;
