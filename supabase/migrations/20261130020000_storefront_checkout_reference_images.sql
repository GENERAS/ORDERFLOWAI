create or replace function public.get_storefront_checkout_reference(
  p_store_slug text,
  p_reference text
)
returns table (
  store_name text,
  store_slug text,
  currency text,
  items jsonb,
  estimated_total numeric,
  expires_at timestamptz,
  channel text
)
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  normalized_slug text := lower(btrim(p_store_slug));
  normalized_reference text := lower(btrim(p_reference));
  reference_row public.storefront_checkout_references;
  store_row public.stores;
  business_row public.businesses;
  item jsonb;
  item_product_id uuid;
  item_variant_id uuid;
  item_quantity integer;
  item_name text;
  item_variant_name text;
  item_price numeric;
  item_image_path text;
  item_image_url text;
  line_total numeric;
  resolved_items jsonb := '[]'::jsonb;
  resolved_total numeric := 0;
begin
  if normalized_reference is null or char_length(normalized_reference) > 256 then
    raise exception 'This checkout link is not valid.'
      using errcode = '22023';
  end if;

  select r.* into reference_row
  from public.storefront_checkout_references r
  where r.token_hash = encode(extensions.digest(normalized_reference, 'sha256'), 'hex')
    and r.status = 'active'
    and r.expires_at > now();

  if not found then
    raise exception 'This checkout link has expired or has already been used.'
      using errcode = '22023';
  end if;

  select s.* into store_row
  from public.stores s
  where s.id = reference_row.store_id
    and s.slug = normalized_slug
    and s.status = 'active';

  if not found then
    raise exception 'This checkout link is not valid for this store.'
      using errcode = '22023';
  end if;

  select b.* into business_row
  from public.businesses b
  where b.id = store_row.business_id;

  for item in select * from jsonb_array_elements(reference_row.items)
  loop
    item_product_id := (item ->> 'product_id')::uuid;
    item_variant_id := nullif(item ->> 'variant_id', '')::uuid;
    item_quantity := (item ->> 'quantity')::integer;

    select
      p.name,
      v.name,
      coalesce(v.price_override, p.price),
      img.storage_path,
      public.media_resolve_image_url(img.storage_path)
    into
      item_name,
      item_variant_name,
      item_price,
      item_image_path,
      item_image_url
    from public.products p
    left join public.product_variants v
      on v.id = item_variant_id
     and v.business_id = p.business_id
     and v.status = 'active'
    left join lateral (
      select pi.storage_path
      from public.product_images pi
      where pi.product_id = p.id
        and pi.business_id = p.business_id
      order by pi.is_primary desc, pi.sort_order asc, pi.created_at asc
      limit 1
    ) img on true
    where p.id = item_product_id
      and p.business_id = store_row.business_id
      and p.status = 'active'
      and p.storefront_visible;

    if not found then
      raise exception 'One or more products in this checkout link are no longer available.'
        using errcode = '22023';
    end if;

    line_total := item_price * item_quantity;
    resolved_total := resolved_total + line_total;
    resolved_items := resolved_items || jsonb_build_array(
      jsonb_build_object(
        'productId', item_product_id,
        'variantId', item_variant_id,
        'name', item_name,
        'variantName', coalesce(item_variant_name, ''),
        'imagePath', coalesce(item_image_path, ''),
        'imageUrl', coalesce(item_image_url, ''),
        'quantity', item_quantity,
        'unitPrice', item_price,
        'lineTotal', line_total
      )
    );
  end loop;

  return query
  select
    store_row.name,
    store_row.slug,
    business_row.currency,
    resolved_items,
    resolved_total,
    reference_row.expires_at,
    reference_row.channel;
end;
$$;
