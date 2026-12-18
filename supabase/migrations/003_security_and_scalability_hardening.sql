-- ============================================================================
-- Migration 003: Security & Scalability Hardening
-- Implements locked Admin RBAC RPCs, Server-Authoritative place_order_atomic,
-- and Admin Analytics RPCs (get_analytics_summary, get_admin_order_analytics).
-- ============================================================================

-- 1. First Super Admin Bootstrap RPC (SQL Editor / service_role only)
-- Atomically verifies auth.users row exists and locks permanently once 1 admin exists.
create or replace function public.initialize_first_super_admin(p_uid uuid)
returns public.admins
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_email text;
  v_row public.admins;
begin
  if p_uid is null then
    raise exception 'User UUID is required.';
  end if;

  -- Serialize bootstrap calls to prevent race conditions
  lock table public.admins in exclusive mode;

  if exists (select 1 from public.admins) then
    raise exception 'Initial Super Admin has already been configured. Use manage_admin_account instead.';
  end if;

  select lower(u.email) into v_email
  from auth.users u
  where u.id = p_uid;

  if not found or v_email is null or length(trim(v_email)) = 0 then
    raise exception 'Supabase Auth user % was not found or has no email.', p_uid;
  end if;

  insert into public.admins (uid, email, role, created_at, updated_at)
  values (p_uid, v_email, 'super_admin', now(), now())
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.initialize_first_super_admin(uuid) from public, anon, authenticated;
grant execute on function public.initialize_first_super_admin(uuid) to service_role;

-- 2. Super-Admin Account Management RPC (called by authenticated super_admin)
create or replace function public.manage_admin_account(
  p_target_uid uuid,
  p_target_email text,
  p_role text,
  p_action text
)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_caller_uid uuid := auth.uid();
  v_caller_role text;
  v_auth_email text;
  v_target_existing_role text;
  v_super_count integer;
  v_clean_email text := lower(trim(coalesce(p_target_email, '')));
begin
  if v_caller_uid is null then
    raise exception 'Authentication required.';
  end if;

  select role into v_caller_role
  from public.admins
  where uid = v_caller_uid;

  if v_caller_role is distinct from 'super_admin' then
    raise exception 'Only a verified super_admin can manage administrator accounts.';
  end if;

  if p_target_uid is null then
    raise exception 'Target user UUID is required.';
  end if;

  if p_action not in ('upsert', 'delete') then
    raise exception 'Invalid admin management action: %.', coalesce(p_action, 'null');
  end if;

  if p_action = 'delete' then
    if p_target_uid = v_caller_uid then
      raise exception 'You cannot revoke your own administrator account.';
    end if;

    select role into v_target_existing_role
    from public.admins
    where uid = p_target_uid
    for update;

    if not found then
      raise exception 'Target administrator record not found.';
    end if;

    if v_target_existing_role = 'super_admin' then
      select count(*) into v_super_count
      from public.admins
      where role = 'super_admin';
      if v_super_count <= 1 then
        raise exception 'Cannot revoke the last remaining super_admin account.';
      end if;
    end if;

    delete from public.admins where uid = p_target_uid;
    return;
  end if;

  -- Upsert branch
  if p_role not in ('admin', 'super_admin') then
    raise exception 'Invalid role: %. Allowed roles are admin and super_admin.', coalesce(p_role, 'null');
  end if;

  select lower(u.email) into v_auth_email
  from auth.users u
  where u.id = p_target_uid;

  if not found then
    raise exception 'Target Supabase Auth user % does not exist.', p_target_uid;
  end if;

  if v_clean_email = '' then
    v_clean_email := coalesce(v_auth_email, '');
  end if;

  if v_clean_email = '' then
    raise exception 'Target administrator email is required.';
  end if;

  -- Prevent demoting the last super_admin
  select role into v_target_existing_role
  from public.admins
  where uid = p_target_uid
  for update;

  if found and v_target_existing_role = 'super_admin' and p_role <> 'super_admin' then
    select count(*) into v_super_count
    from public.admins
    where role = 'super_admin';
    if v_super_count <= 1 then
      raise exception 'Cannot demote the last remaining super_admin account.';
    end if;
  end if;

  insert into public.admins (uid, email, role, created_at, updated_at)
  values (p_target_uid, v_clean_email, p_role, now(), now())
  on conflict (uid) do update
  set email = excluded.email,
      role = excluded.role,
      updated_at = now();
end;
$$;

revoke all on function public.manage_admin_account(uuid, text, text, text) from public, anon;
grant execute on function public.manage_admin_account(uuid, text, text, text) to authenticated, service_role;

-- 3. Server-Authoritative Atomic Checkout & Inventory Decrement RPC
-- Drops legacy 17-argument signature if present so PostgREST resolves cleanly.
drop function if exists public.place_order_atomic(
  text, text, uuid, text, text, text, text, text, text,
  jsonb, numeric, numeric, numeric, text, text, text, text
);

create or replace function public.place_order_atomic(
  p_order_id text,
  p_order_number text,
  p_customer_uid uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_address text,
  p_city text,
  p_shipping_zone text,
  p_items jsonb,
  p_payment_method text,
  p_payment_reference text,
  p_payment_verification_status text,
  p_notes text,
  p_promo_code text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_idem text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_existing_order public.orders;
  v_item jsonb;
  v_product_id text;
  v_variant_id text;
  v_promo_page_id text;
  v_req_color text;
  v_qty integer;
  v_stock_id text;
  v_current_stock integer;
  v_new_stock integer;
  v_product_row public.products;
  v_variant_obj jsonb;
  v_updated_variants jsonb;
  v_base_price numeric(12, 2);
  v_offer_price numeric(12, 2);
  v_price_delta numeric(12, 2);
  v_unit_price numeric(12, 2);
  v_variant_label text;
  v_variant_sku text;
  v_variant_color text;
  v_variant_color_bn text;
  v_variant_color_hex text;
  v_variant_size text;
  v_enriched_items jsonb := '[]'::jsonb;
  v_subtotal_bdt numeric(12, 2) := 0;
  v_discount_bdt numeric(12, 2) := 0;
  v_discounted_sub numeric(12, 2) := 0;
  v_delivery_fee_bdt numeric(12, 2) := 0;
  v_total_bdt numeric(12, 2) := 0;
  v_clean_promo text := nullif(upper(trim(coalesce(p_promo_code, ''))), '');
  v_promo_row public.promo_codes;
  v_public_settings jsonb;
  v_cms jsonb;
  v_dhaka_fee numeric(12, 2) := 70;
  v_outside_fee numeric(12, 2) := 130;
  v_free_threshold numeric(12, 2) := 5000;
  v_invoice_number text := 'INV-' || p_order_number;
  v_ver_status text := coalesce(nullif(trim(coalesce(p_payment_verification_status, '')), ''), 'pending_cod');
  v_created_at timestamptz := now();
begin
  -- 0. Idempotency deduplication
  if v_clean_idem is not null then
    select * into v_existing_order
    from public.orders
    where idempotency_key = v_clean_idem
    limit 1;

    if found then
      return jsonb_build_object(
        'duplicate', true,
        'id', v_existing_order.id,
        'orderNumber', v_existing_order.order_number,
        'invoiceNumber', v_existing_order.invoice_number,
        'customerUid', v_existing_order.customer_uid,
        'customerName', v_existing_order.customer_name,
        'customerPhone', v_existing_order.customer_phone,
        'customerEmail', v_existing_order.customer_email,
        'address', v_existing_order.address,
        'city', v_existing_order.city,
        'shippingZone', v_existing_order.shipping_zone,
        'items', v_existing_order.items,
        'subtotalBDT', v_existing_order.subtotal_bdt,
        'discountBDT', v_existing_order.discount_bdt,
        'promoCode', v_existing_order.promo_code,
        'deliveryFeeBDT', v_existing_order.delivery_fee_bdt,
        'totalBDT', v_existing_order.total_bdt,
        'paymentMethod', v_existing_order.payment_method,
        'paymentReference', v_existing_order.payment_reference,
        'paymentVerificationStatus', v_existing_order.payment_verification_status,
        'paymentGateway', v_existing_order.payment_gateway,
        'paymentTxId', v_existing_order.payment_tx_id,
        'status', v_existing_order.status,
        'notes', v_existing_order.notes,
        'createdAt', v_existing_order.created_at
      );
    end if;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Shopping bag must contain at least one item.';
  end if;

  if jsonb_array_length(p_items) > 50 then
    raise exception 'Shopping bag cannot exceed 50 line items.';
  end if;

  if p_shipping_zone not in ('dhaka', 'outside_dhaka') then
    raise exception 'Invalid shipping zone: %.', coalesce(p_shipping_zone, 'null');
  end if;

  if p_payment_method not in ('cod', 'bkash', 'nagad', 'rocket', 'card') then
    raise exception 'Invalid payment method: %.', coalesce(p_payment_method, 'null');
  end if;

  -- 1. Validate catalog prices, lock & decrement inventory atomically
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := trim(coalesce(v_item ->> 'productId', ''));
    v_variant_id := trim(coalesce(v_item ->> 'variantId', ''));
    v_promo_page_id := nullif(trim(coalesce(v_item ->> 'promoPageId', '')), '');
    v_req_color := nullif(trim(coalesce(v_item ->> 'color', '')), '');
    v_qty := greatest(1, least(20, coalesce((v_item ->> 'quantity')::integer, 1)));
    v_stock_id := v_product_id || '_' || v_variant_id;

    if v_product_id = '' or v_variant_id = '' then
      raise exception 'Invalid product or variant identifier in checkout payload.';
    end if;

    -- Lock product row first (consistent lock ordering: products -> product_stock)
    select * into v_product_row
    from public.products
    where id = v_product_id
    for update;

    if not found or v_product_row.is_active is false then
      raise exception 'Product % is unavailable or inactive.', v_product_id;
    end if;

    select elem into v_variant_obj
    from jsonb_array_elements(coalesce(v_product_row.variants, '[]'::jsonb)) as elem
    where elem ->> 'id' = v_variant_id
    limit 1;

    if v_variant_obj is null then
      raise exception 'Selected variation % was not found for product %.', v_variant_id, v_product_id;
    end if;

    -- Lock stock row
    select stock into v_current_stock
    from public.product_stock
    where id = v_stock_id
    for update;

    if not found then
      raise exception 'Inventory record missing for %.', v_stock_id;
    end if;

    if v_current_stock < v_qty then
      raise exception 'Insufficient stock for product % (available: %, requested: %).', v_product_id, v_current_stock, v_qty;
    end if;

    v_new_stock := v_current_stock - v_qty;

    update public.product_stock
    set stock = v_new_stock,
        updated_at = now()
    where id = v_stock_id;

    select jsonb_agg(
      case
        when (elem ->> 'id') = v_variant_id
          then jsonb_set(elem, '{stock}', to_jsonb(v_new_stock), true)
        else elem
      end
    )
    into v_updated_variants
    from jsonb_array_elements(coalesce(v_product_row.variants, '[]'::jsonb)) as elem;

    update public.products
    set variants = coalesce(v_updated_variants, v_product_row.variants),
        updated_at = now()
    where id = v_product_id;

    -- Authoritative pricing (promo page override if active & bound to product)
    v_base_price := v_product_row.price_bdt;
    if v_promo_page_id is not null then
      select offer_price_bdt into v_offer_price
      from public.promo_pages
      where id = v_promo_page_id
        and product_id = v_product_id
        and is_published = true
      limit 1;

      if not found then
        raise exception 'Promotional offer % is inactive or does not match product %.', v_promo_page_id, v_product_id;
      end if;

      if v_offer_price > 0 then
        v_base_price := v_offer_price;
      end if;
    end if;

    v_price_delta := coalesce((v_variant_obj ->> 'priceDeltaBDT')::numeric, 0);
    v_unit_price := greatest(1, round(v_base_price + v_price_delta));
    v_subtotal_bdt := v_subtotal_bdt + (v_unit_price * v_qty);

    v_variant_label := coalesce(nullif(v_variant_obj ->> 'labelEn', ''), nullif(v_variant_obj ->> 'labelBn', ''), 'Standard');
    v_variant_sku := coalesce(nullif(v_variant_obj ->> 'sku', ''), v_product_row.sku);
    v_variant_color := coalesce(v_req_color, nullif(v_variant_obj ->> 'color', ''));
    v_variant_color_bn := nullif(v_variant_obj ->> 'colorBn', '');
    v_variant_color_hex := nullif(v_variant_obj ->> 'colorHex', '');
    v_variant_size := nullif(v_variant_obj ->> 'size', '');

    v_enriched_items := v_enriched_items || jsonb_build_array(
      jsonb_strip_nulls(
        jsonb_build_object(
          'productId', v_product_id,
          'variantId', v_variant_id,
          'titleBn', v_product_row.title_bn,
          'titleEn', v_product_row.title_en,
          'variantLabel', v_variant_label,
          'color', v_variant_color,
          'colorBn', v_variant_color_bn,
          'colorHex', v_variant_color_hex,
          'size', v_variant_size,
          'sku', v_variant_sku,
          'unitPriceBDT', v_unit_price,
          'quantity', v_qty
        )
      )
    );
  end loop;

  -- 2. Validate & apply promo code atomically
  if v_clean_promo is not null then
    select * into v_promo_row
    from public.promo_codes
    where upper(code) = v_clean_promo
    for update;

    if not found or v_promo_row.is_active is false then
      raise exception 'Invalid or inactive promo code.';
    end if;

    if now() < v_promo_row.starts_at then
      raise exception 'This promo code is not active yet.';
    end if;

    if now() > v_promo_row.expires_at then
      raise exception 'This promo code has expired.';
    end if;

    if v_promo_row.usage_limit is not null and v_promo_row.usage_limit > 0 and v_promo_row.used_count >= v_promo_row.usage_limit then
      raise exception 'Promo code usage limit has been reached.';
    end if;

    if v_subtotal_bdt < coalesce(v_promo_row.min_order_bdt, 0) then
      raise exception 'Minimum order amount not met for promo code %.', v_clean_promo;
    end if;

    v_discount_bdt := round((v_subtotal_bdt * v_promo_row.discount_percent) / 100.0);
    if v_promo_row.max_discount_bdt is not null and v_promo_row.max_discount_bdt > 0 then
      v_discount_bdt := least(v_discount_bdt, v_promo_row.max_discount_bdt);
    end if;
    v_discount_bdt := least(v_subtotal_bdt, greatest(0, v_discount_bdt));

    update public.promo_codes
    set used_count = used_count + 1,
        updated_at = now()
    where id = v_promo_row.id;
  end if;

  -- 3. Authoritative shipping fees from public site_settings
  select value into v_public_settings
  from public.site_settings
  where key = 'public'
  limit 1;

  v_cms := coalesce(v_public_settings -> 'cms', '{}'::jsonb);
  v_dhaka_fee := greatest(0, coalesce((v_cms ->> 'dhakaDeliveryFee')::numeric, 70));
  v_outside_fee := greatest(0, coalesce((v_cms ->> 'outsideDhakaDeliveryFee')::numeric, 130));
  v_free_threshold := greatest(0, coalesce((v_cms ->> 'freeShippingThreshold')::numeric, 5000));

  v_discounted_sub := greatest(0, v_subtotal_bdt - v_discount_bdt);
  if v_discounted_sub <= 0 or (v_free_threshold > 0 and v_discounted_sub >= v_free_threshold) then
    v_delivery_fee_bdt := 0;
  elsif p_shipping_zone = 'dhaka' then
    v_delivery_fee_bdt := v_dhaka_fee;
  else
    v_delivery_fee_bdt := v_outside_fee;
  end if;

  v_total_bdt := v_discounted_sub + v_delivery_fee_bdt;

  -- 4. Insert Order (order_tracking syncs via trigger or explicit upsert)
  insert into public.orders (
    id, order_number, invoice_number, customer_uid, customer_name, customer_phone, customer_email,
    address, city, shipping_zone, items, subtotal_bdt, discount_bdt, promo_code,
    delivery_fee_bdt, total_bdt, payment_method, payment_reference,
    payment_verification_status, idempotency_key, status, notes, created_at, updated_at
  ) values (
    p_order_id,
    p_order_number,
    v_invoice_number,
    p_customer_uid,
    trim(p_customer_name),
    trim(p_customer_phone),
    nullif(trim(coalesce(p_customer_email, '')), ''),
    trim(p_address),
    trim(p_city),
    p_shipping_zone,
    v_enriched_items,
    v_subtotal_bdt,
    v_discount_bdt,
    v_clean_promo,
    v_delivery_fee_bdt,
    v_total_bdt,
    p_payment_method,
    nullif(trim(coalesce(p_payment_reference, '')), ''),
    v_ver_status,
    v_clean_idem,
    'pending',
    nullif(trim(coalesce(p_notes, '')), ''),
    v_created_at,
    v_created_at
  );

  return jsonb_build_object(
    'duplicate', false,
    'id', p_order_id,
    'orderNumber', p_order_number,
    'invoiceNumber', v_invoice_number,
    'customerUid', p_customer_uid,
    'customerName', trim(p_customer_name),
    'customerPhone', trim(p_customer_phone),
    'customerEmail', nullif(trim(coalesce(p_customer_email, '')), ''),
    'address', trim(p_address),
    'city', trim(p_city),
    'shippingZone', p_shipping_zone,
    'items', v_enriched_items,
    'subtotalBDT', v_subtotal_bdt,
    'discountBDT', v_discount_bdt,
    'promoCode', v_clean_promo,
    'deliveryFeeBDT', v_delivery_fee_bdt,
    'totalBDT', v_total_bdt,
    'paymentMethod', p_payment_method,
    'paymentReference', nullif(trim(coalesce(p_payment_reference, '')), ''),
    'paymentVerificationStatus', v_ver_status,
    'status', 'pending',
    'notes', nullif(trim(coalesce(p_notes, '')), ''),
    'createdAt', v_created_at
  );
end;
$$;

revoke all on function public.place_order_atomic(
  text, text, uuid, text, text, text, text, text, text,
  jsonb, text, text, text, text, text, text
) from public, anon, authenticated;

grant execute on function public.place_order_atomic(
  text, text, uuid, text, text, text, text, text, text,
  jsonb, text, text, text, text, text, text
) to service_role;

-- 4. First-Party Traffic Analytics Summary RPC
create or replace function public.get_analytics_summary(
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today_start timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  v_total_visitors bigint := 0;
  v_total_sessions bigint := 0;
  v_total_page_views bigint := 0;
  v_today_visitors bigint := 0;
  v_today_sessions bigint := 0;
  v_today_page_views bigint := 0;
begin
  select
    count(distinct visitor_id),
    count(distinct session_id),
    count(*) filter (where event_type = 'page_view')
  into v_total_visitors, v_total_sessions, v_total_page_views
  from public.site_analytics_events
  where (p_from is null or created_at >= p_from)
    and (p_to is null or created_at <= p_to);

  select
    count(distinct visitor_id),
    count(distinct session_id),
    count(*) filter (where event_type = 'page_view')
  into v_today_visitors, v_today_sessions, v_today_page_views
  from public.site_analytics_events
  where created_at >= v_today_start;

  return jsonb_build_object(
    'totalVisitors', coalesce(v_total_visitors, 0),
    'totalSessions', coalesce(v_total_sessions, 0),
    'totalPageViews', coalesce(v_total_page_views, 0),
    'todayVisitors', coalesce(v_today_visitors, 0),
    'todaySessions', coalesce(v_today_sessions, 0),
    'todayPageViews', coalesce(v_today_page_views, 0)
  );
end;
$$;

revoke all on function public.get_analytics_summary(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.get_analytics_summary(timestamptz, timestamptz) to service_role;

-- 5. Admin Order & Revenue Analytics Report RPC
create or replace function public.get_admin_order_analytics(
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_from timestamptz := coalesce(p_from, now() - interval '30 days');
  v_to timestamptz := coalesce(p_to, now());
  v_today_start timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  v_month_start timestamptz := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';
  v_total_orders bigint := 0;
  v_total_revenue numeric := 0;
  v_today_orders bigint := 0;
  v_today_pending bigint := 0;
  v_today_confirmed bigint := 0;
  v_today_revenue numeric := 0;
  v_monthly_orders bigint := 0;
  v_monthly_pending bigint := 0;
  v_monthly_delivered bigint := 0;
  v_monthly_revenue numeric := 0;
  v_in_transit_count bigint := 0;
  v_total_customers bigint := 0;
  v_new_customers_in_range bigint := 0;
  v_range_total_orders bigint := 0;
  v_range_non_cancelled bigint := 0;
  v_range_revenue numeric := 0;
  v_range_discounts numeric := 0;
  v_status_breakdown jsonb;
  v_daily_series jsonb;
  v_top_products jsonb;
begin
  select
    count(*),
    coalesce(sum(total_bdt) filter (where status <> 'cancelled'), 0),
    count(*) filter (where created_at >= v_today_start),
    count(*) filter (where created_at >= v_today_start and status = 'pending'),
    count(*) filter (where created_at >= v_today_start and status = 'confirmed'),
    coalesce(sum(total_bdt) filter (where created_at >= v_today_start and status <> 'cancelled'), 0),
    count(*) filter (where created_at >= v_month_start),
    count(*) filter (where created_at >= v_month_start and status = 'pending'),
    count(*) filter (where created_at >= v_month_start and status = 'delivered'),
    coalesce(sum(total_bdt) filter (where created_at >= v_month_start and status <> 'cancelled'), 0),
    count(*) filter (where status in ('confirmed', 'shipped'))
  into
    v_total_orders,
    v_total_revenue,
    v_today_orders,
    v_today_pending,
    v_today_confirmed,
    v_today_revenue,
    v_monthly_orders,
    v_monthly_pending,
    v_monthly_delivered,
    v_monthly_revenue,
    v_in_transit_count
  from public.orders;

  select
    count(*),
    count(*) filter (where created_at >= v_from and created_at <= v_to)
  into v_total_customers, v_new_customers_in_range
  from public.customers;

  select
    count(*),
    count(*) filter (where status <> 'cancelled'),
    coalesce(sum(total_bdt) filter (where status <> 'cancelled'), 0),
    coalesce(sum(discount_bdt) filter (where status <> 'cancelled'), 0),
    jsonb_build_object(
      'pending', count(*) filter (where status = 'pending'),
      'confirmed', count(*) filter (where status = 'confirmed'),
      'shipped', count(*) filter (where status = 'shipped'),
      'delivered', count(*) filter (where status = 'delivered'),
      'cancelled', count(*) filter (where status = 'cancelled')
    )
  into
    v_range_total_orders,
    v_range_non_cancelled,
    v_range_revenue,
    v_range_discounts,
    v_status_breakdown
  from public.orders
  where created_at >= v_from and created_at <= v_to;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'day', d.day_key,
        'orders', d.order_count,
        'revenue', d.revenue_sum
      )
      order by d.day_key asc
    ),
    '[]'::jsonb
  )
  into v_daily_series
  from (
    select
      to_char(created_at at time zone 'UTC', 'YYYY-MM-DD') as day_key,
      count(*) as order_count,
      coalesce(sum(total_bdt), 0) as revenue_sum
    from public.orders
    where created_at >= v_from
      and created_at <= v_to
      and status <> 'cancelled'
    group by 1
  ) d;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'productId', p.product_id,
        'titleBn', p.title_bn,
        'titleEn', p.title_en,
        'units', p.units_sold,
        'revenue', p.rev_sum
      )
    ),
    '[]'::jsonb
  )
  into v_top_products
  from (
    select
      coalesce(it ->> 'productId', 'unknown') as product_id,
      max(coalesce(it ->> 'titleBn', '')) as title_bn,
      max(coalesce(it ->> 'titleEn', '')) as title_en,
      sum(greatest(1, coalesce((it ->> 'quantity')::integer, 1))) as units_sold,
      sum(
        greatest(0, coalesce((it ->> 'unitPriceBDT')::numeric, 0))
        * greatest(1, coalesce((it ->> 'quantity')::integer, 1))
      ) as rev_sum
    from public.orders o,
      lateral jsonb_array_elements(coalesce(o.items, '[]'::jsonb)) as it
    where o.created_at >= v_from
      and o.created_at <= v_to
      and o.status <> 'cancelled'
    group by 1
    order by units_sold desc, rev_sum desc
    limit 8
  ) p;

  return jsonb_build_object(
    'totalOrders', v_total_orders,
    'totalRevenue', v_total_revenue,
    'todayOrders', v_today_orders,
    'todayPending', v_today_pending,
    'todayConfirmed', v_today_confirmed,
    'todayRevenue', v_today_revenue,
    'monthlyOrders', v_monthly_orders,
    'monthlyPending', v_monthly_pending,
    'monthlyDelivered', v_monthly_delivered,
    'monthlyRevenue', v_monthly_revenue,
    'inTransitCount', v_in_transit_count,
    'totalCustomers', v_total_customers,
    'newCustomersInRange', v_new_customers_in_range,
    'rangeTotalOrders', v_range_total_orders,
    'rangeNonCancelledOrders', v_range_non_cancelled,
    'rangeRevenue', v_range_revenue,
    'rangeDiscounts', v_range_discounts,
    'statusBreakdown', coalesce(
      v_status_breakdown,
      '{"pending":0,"confirmed":0,"shipped":0,"delivered":0,"cancelled":0}'::jsonb
    ),
    'dailySeries', v_daily_series,
    'topProducts', v_top_products
  );
end;
$$;

revoke all on function public.get_admin_order_analytics(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.get_admin_order_analytics(timestamptz, timestamptz) to service_role;
