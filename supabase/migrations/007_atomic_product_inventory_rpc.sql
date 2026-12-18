-- ============================================================================
-- Migration 007: Atomic Product & Variant Inventory Synchronization RPC
-- Synchronizes products + product_stock inside a single serializable unit.
-- ============================================================================

create or replace function public.save_product_atomic(
  p_product jsonb,
  p_variants jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prod_id text := nullif(trim(coalesce(p_product ->> 'id', '')), '');
  v_cat_id text := nullif(trim(coalesce(p_product ->> 'category_id', '')), '');
  v_variants jsonb := coalesce(p_variants, '[]'::jsonb);
  v_var jsonb;
  v_var_id text;
  v_var_ids text[] := '{}';
  v_stock integer;
  v_tags text[] := '{}';
  v_sizes text[] := '{}';
  v_colors text[] := '{}';
begin
  if v_prod_id is null then
    raise exception 'Product ID is required.';
  end if;

  if v_cat_id is null then
    raise exception 'Category ID is required.';
  end if;

  if jsonb_typeof(v_variants) <> 'array' then
    raise exception 'Product variants must be a JSON array.';
  end if;

  -- Validate variant IDs and reject duplicates cleanly before mutating rows
  for v_var in select * from jsonb_array_elements(v_variants)
  loop
    v_var_id := nullif(trim(coalesce(v_var ->> 'id', '')), '');
    if v_var_id is null then
      raise exception 'Every product variant must define a non-empty id.';
    end if;
    if v_var_id = any(v_var_ids) then
      raise exception 'Duplicate variant ID detected: %.', v_var_id;
    end if;
    v_var_ids := array_append(v_var_ids, v_var_id);
  end loop;

  if jsonb_typeof(p_product -> 'tags') = 'array' then
    select coalesce(array_agg(val), '{}') into v_tags
    from jsonb_array_elements_text(p_product -> 'tags') as val;
  end if;

  if jsonb_typeof(p_product -> 'sizes') = 'array' then
    select coalesce(array_agg(val), '{}') into v_sizes
    from jsonb_array_elements_text(p_product -> 'sizes') as val;
  end if;

  if jsonb_typeof(p_product -> 'colors') = 'array' then
    select coalesce(array_agg(val), '{}') into v_colors
    from jsonb_array_elements_text(p_product -> 'colors') as val;
  end if;

  insert into public.products (
    id,
    category_id,
    subcategory_id,
    slug,
    title_bn,
    title_en,
    subtitle_bn,
    subtitle_en,
    description_bn,
    description_en,
    seo_title,
    seo_description,
    tags,
    sizes,
    colors,
    color_options,
    sku,
    price_bdt,
    compare_at_price_bdt,
    images,
    promo_video_url,
    variants,
    featured,
    is_active,
    updated_at
  ) values (
    v_prod_id,
    v_cat_id,
    nullif(trim(coalesce(p_product ->> 'subcategory_id', '')), ''),
    coalesce(nullif(trim(coalesce(p_product ->> 'slug', '')), ''), v_prod_id),
    coalesce(p_product ->> 'title_bn', ''),
    coalesce(p_product ->> 'title_en', ''),
    coalesce(p_product ->> 'subtitle_bn', ''),
    coalesce(p_product ->> 'subtitle_en', ''),
    coalesce(p_product ->> 'description_bn', ''),
    coalesce(p_product ->> 'description_en', ''),
    coalesce(p_product ->> 'seo_title', ''),
    coalesce(p_product ->> 'seo_description', ''),
    v_tags,
    v_sizes,
    v_colors,
    coalesce(p_product -> 'color_options', '[]'::jsonb),
    coalesce(nullif(trim(coalesce(p_product ->> 'sku', '')), ''), 'DP-' || right(v_prod_id, 6)),
    greatest(1, coalesce((p_product ->> 'price_bdt')::numeric, 1)),
    case
      when p_product ? 'compare_at_price_bdt' and p_product ->> 'compare_at_price_bdt' is not null
        then (p_product ->> 'compare_at_price_bdt')::numeric
      else null
    end,
    coalesce(p_product -> 'images', '[]'::jsonb),
    nullif(trim(coalesce(p_product ->> 'promo_video_url', '')), ''),
    v_variants,
    coalesce((p_product ->> 'featured')::boolean, false),
    coalesce((p_product ->> 'is_active')::boolean, true),
    now()
  )
  on conflict (id) do update
  set category_id = excluded.category_id,
      subcategory_id = excluded.subcategory_id,
      slug = excluded.slug,
      title_bn = excluded.title_bn,
      title_en = excluded.title_en,
      subtitle_bn = excluded.subtitle_bn,
      subtitle_en = excluded.subtitle_en,
      description_bn = excluded.description_bn,
      description_en = excluded.description_en,
      seo_title = excluded.seo_title,
      seo_description = excluded.seo_description,
      tags = excluded.tags,
      sizes = excluded.sizes,
      colors = excluded.colors,
      color_options = excluded.color_options,
      sku = excluded.sku,
      price_bdt = excluded.price_bdt,
      compare_at_price_bdt = excluded.compare_at_price_bdt,
      images = excluded.images,
      promo_video_url = excluded.promo_video_url,
      variants = excluded.variants,
      featured = excluded.featured,
      is_active = excluded.is_active,
      updated_at = now();

  -- Remove obsolete variant stock rows for this product
  delete from public.product_stock
  where product_id = v_prod_id
    and not (variant_id = any(v_var_ids));

  -- Upsert active variant stock counts atomically
  for v_var in select * from jsonb_array_elements(v_variants)
  loop
    v_var_id := trim(v_var ->> 'id');
    v_stock := greatest(0, floor(coalesce((v_var ->> 'stock')::numeric, 0))::integer);

    insert into public.product_stock (id, product_id, variant_id, stock, updated_at)
    values (v_prod_id || '_' || v_var_id, v_prod_id, v_var_id, v_stock, now())
    on conflict (id) do update
    set product_id = excluded.product_id,
        variant_id = excluded.variant_id,
        stock = excluded.stock,
        updated_at = now();
  end loop;

  return jsonb_build_object(
    'ok', true,
    'productId', v_prod_id,
    'variantCount', coalesce(array_length(v_var_ids, 1), 0)
  );
end;
$$;

revoke all on function public.save_product_atomic(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_product_atomic(jsonb, jsonb) to service_role;
