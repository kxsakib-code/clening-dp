-- ============================================================================
-- Migration 006: Strict Row-Level Security (Customer vs Admin Separation)
-- Separates anonymous/public, authenticated customer, and verified admin access.
-- ============================================================================

-- 1. Admins: users can check only their own row; admins can list; direct client writes blocked
-- (All mutations MUST run through initialize_first_super_admin or manage_admin_account RPCs)
drop policy if exists "admins_select" on public.admins;
create policy "admins_select" on public.admins
  for select
  using (auth.uid() = uid or public.is_dp_admin());

drop policy if exists "admins_write" on public.admins;
drop policy if exists "admins_insert_block" on public.admins;
drop policy if exists "admins_update_block" on public.admins;
drop policy if exists "admins_delete_block" on public.admins;

create policy "admins_insert_block" on public.admins
  for insert
  with check (false);

create policy "admins_update_block" on public.admins
  for update
  using (false) with check (false);

create policy "admins_delete_block" on public.admins
  for delete
  using (false);

-- 2. Categories: public reads active only; admins manage; core categories protected from delete
drop policy if exists "categories_public_read" on public.categories;
create policy "categories_public_read" on public.categories
  for select
  using (is_active = true or public.is_dp_admin());

drop policy if exists "categories_admin_insert" on public.categories;
create policy "categories_admin_insert" on public.categories
  for insert
  with check (public.is_dp_admin());

drop policy if exists "categories_admin_update" on public.categories;
create policy "categories_admin_update" on public.categories
  for update
  using (public.is_dp_admin()) with check (public.is_dp_admin());

drop policy if exists "categories_admin_delete_noncore" on public.categories;
create policy "categories_admin_delete_noncore" on public.categories
  for delete
  using (public.is_dp_admin() and is_core = false);

-- 3. Products: public reads active only; admins write
drop policy if exists "products_public_read" on public.products;
create policy "products_public_read" on public.products
  for select
  using (is_active = true or public.is_dp_admin());

drop policy if exists "products_admin_write" on public.products;
create policy "products_admin_write" on public.products
  for all
  using (public.is_dp_admin()) with check (public.is_dp_admin());

-- 4. Product Stock: public reads live counts for active products; admin writes only
drop policy if exists "product_stock_public_read" on public.product_stock;
create policy "product_stock_public_read" on public.product_stock
  for select
  using (
    public.is_dp_admin()
    or exists (
      select 1 from public.products p
      where p.id = product_stock.product_id
        and p.is_active = true
    )
  );

drop policy if exists "product_stock_admin_write" on public.product_stock;
create policy "product_stock_admin_write" on public.product_stock
  for all
  using (public.is_dp_admin()) with check (public.is_dp_admin());

-- 5. Promo Pages: public reads published only; admins write
drop policy if exists "promo_pages_public_read" on public.promo_pages;
create policy "promo_pages_public_read" on public.promo_pages
  for select
  using (is_published = true or public.is_dp_admin());

drop policy if exists "promo_pages_admin_write" on public.promo_pages;
create policy "promo_pages_admin_write" on public.promo_pages
  for all
  using (public.is_dp_admin()) with check (public.is_dp_admin());

-- 6. Promo Codes: admin-only direct access (shoppers validate via Worker /api/promo/validate)
drop policy if exists "promo_codes_admin_only" on public.promo_codes;
create policy "promo_codes_admin_only" on public.promo_codes
  for all
  using (public.is_dp_admin()) with check (public.is_dp_admin());

-- 7. Customers: strict owner + admin isolation
drop policy if exists "customers_owner_or_admin_read" on public.customers;
create policy "customers_owner_or_admin_read" on public.customers
  for select
  using (auth.uid() = uid or public.is_dp_admin());

drop policy if exists "customers_owner_insert" on public.customers;
create policy "customers_owner_insert" on public.customers
  for insert
  with check (auth.uid() = uid or public.is_dp_admin());

drop policy if exists "customers_owner_update" on public.customers;
create policy "customers_owner_update" on public.customers
  for update
  using (auth.uid() = uid or public.is_dp_admin())
  with check (auth.uid() = uid or public.is_dp_admin());

drop policy if exists "customers_admin_delete" on public.customers;
create policy "customers_admin_delete" on public.customers
  for delete
  using (public.is_dp_admin());

-- 8. Wishlists: strict owner + admin read
drop policy if exists "wishlists_owner_or_admin_select" on public.wishlists;
create policy "wishlists_owner_or_admin_select" on public.wishlists
  for select
  using (auth.uid() = customer_uid or public.is_dp_admin());

drop policy if exists "wishlists_owner_insert" on public.wishlists;
create policy "wishlists_owner_insert" on public.wishlists
  for insert
  with check (auth.uid() = customer_uid);

drop policy if exists "wishlists_owner_update" on public.wishlists;
create policy "wishlists_owner_update" on public.wishlists
  for update
  using (auth.uid() = customer_uid)
  with check (auth.uid() = customer_uid);

drop policy if exists "wishlists_owner_delete" on public.wishlists;
create policy "wishlists_owner_delete" on public.wishlists
  for delete
  using (auth.uid() = customer_uid or public.is_dp_admin());

-- 9. Orders: owners read own orders only; all mutations blocked for customers (server RPC only)
drop policy if exists "orders_owner_or_admin_read" on public.orders;
create policy "orders_owner_or_admin_read" on public.orders
  for select
  using ((auth.uid() is not null and auth.uid() = customer_uid) or public.is_dp_admin());

drop policy if exists "orders_admin_write" on public.orders;
create policy "orders_admin_write" on public.orders
  for all
  using (public.is_dp_admin()) with check (public.is_dp_admin());

-- 10. Order Tracking: restrict direct bulk enumeration; public lookups go through /api/orders/track
drop policy if exists "order_tracking_public_read" on public.order_tracking;
drop policy if exists "order_tracking_admin_read" on public.order_tracking;
create policy "order_tracking_admin_read" on public.order_tracking
  for select
  using (
    public.is_dp_admin()
    or (
      auth.uid() is not null
      and exists (
        select 1 from public.orders o
        where o.order_number = order_tracking.order_number
          and o.customer_uid = auth.uid()
      )
    )
  );

drop policy if exists "order_tracking_admin_write" on public.order_tracking;
create policy "order_tracking_admin_write" on public.order_tracking
  for all
  using (public.is_dp_admin()) with check (public.is_dp_admin());

-- 11. Support Tickets: public submissions go through Worker /api/support/ticket (Turnstile + rate limit)
drop policy if exists "support_tickets_public_create" on public.support_tickets;
create policy "support_tickets_public_create" on public.support_tickets
  for insert
  with check (
    public.is_dp_admin()
    or (auth.uid() is not null and auth.uid() = customer_uid and status = 'open')
  );

drop policy if exists "support_tickets_read" on public.support_tickets;
create policy "support_tickets_read" on public.support_tickets
  for select
  using (public.is_dp_admin() or (auth.uid() is not null and auth.uid() = customer_uid));

drop policy if exists "support_tickets_admin_update" on public.support_tickets;
create policy "support_tickets_admin_update" on public.support_tickets
  for update
  using (public.is_dp_admin()) with check (public.is_dp_admin());

drop policy if exists "support_tickets_admin_delete" on public.support_tickets;
create policy "support_tickets_admin_delete" on public.support_tickets
  for delete
  using (public.is_dp_admin());

-- 12. Site Settings: public reads ONLY key = 'public'; admin_integrations & cms_versions strictly admin
drop policy if exists "site_settings_read" on public.site_settings;
create policy "site_settings_read" on public.site_settings
  for select
  using (key = 'public' or public.is_dp_admin());

drop policy if exists "site_settings_admin_write" on public.site_settings;
create policy "site_settings_admin_write" on public.site_settings
  for all
  using (public.is_dp_admin()) with check (public.is_dp_admin());

-- 13. First-Party Analytics Events: admin-only reads; Worker inserts via service_role
drop policy if exists "analytics_admin_read" on public.site_analytics_events;
create policy "analytics_admin_read" on public.site_analytics_events
  for select
  using (public.is_dp_admin());

drop policy if exists "analytics_admin_write" on public.site_analytics_events;
create policy "analytics_admin_write" on public.site_analytics_events
  for all
  using (public.is_dp_admin()) with check (public.is_dp_admin());

-- 14. Storage Policies for 'fuglu-media' bucket (public CDN reads; verified admin mutations)
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects') then
    drop policy if exists "fuglu_media_public_read" on storage.objects;
    create policy "fuglu_media_public_read"
      on storage.objects for select
      using (bucket_id = 'fuglu-media');

    drop policy if exists "fuglu_media_admin_upload" on storage.objects;
    create policy "fuglu_media_admin_upload"
      on storage.objects for insert
      with check (bucket_id = 'fuglu-media' and public.is_dp_admin());

    drop policy if exists "fuglu_media_admin_update" on storage.objects;
    create policy "fuglu_media_admin_update"
      on storage.objects for update
      using (bucket_id = 'fuglu-media' and public.is_dp_admin());

    drop policy if exists "fuglu_media_admin_delete" on storage.objects;
    create policy "fuglu_media_admin_delete"
      on storage.objects for delete
      using (bucket_id = 'fuglu-media' and public.is_dp_admin());
  end if;
end; $$;
