-- ============================================================================
-- Migration 005: Timestamp Triggers & Data Integrity Constraints
-- Ensures automatic updated_at maintenance and valid numeric/date invariants.
-- ============================================================================

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'admins',
    'categories',
    'products',
    'product_stock',
    'promo_pages',
    'promo_codes',
    'customers',
    'orders',
    'order_tracking',
    'support_tickets',
    'site_settings',
    'wishlists'
  ]
  loop
    execute format('drop trigger if exists trg_touch_updated_at_%I on public.%I;', tbl, tbl);
    execute format(
      'create trigger trg_touch_updated_at_%I before update on public.%I for each row execute function public.touch_updated_at();',
      tbl,
      tbl
    );
  end loop;
end; $$;

-- Additional domain constraints
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_compare_at_nonneg_chk'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_compare_at_nonneg_chk
      check (compare_at_price_bdt is null or compare_at_price_bdt >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'promo_codes_window_chk'
      and conrelid = 'public.promo_codes'::regclass
  ) then
    alter table public.promo_codes
      add constraint promo_codes_window_chk
      check (expires_at >= starts_at);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'order_tracking_item_count_chk'
      and conrelid = 'public.order_tracking'::regclass
  ) then
    alter table public.order_tracking
      add constraint order_tracking_item_count_chk
      check (item_count >= 1);
  end if;
end; $$;
