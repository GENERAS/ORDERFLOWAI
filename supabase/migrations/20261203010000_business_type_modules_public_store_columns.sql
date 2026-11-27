drop function if exists public.get_public_store(text);

drop function if exists public.search_storefront_products(text, text, uuid, text, integer, integer);

create or replace function public.get_public_store(p_store_slug text)
returns table (
  store_slug text,
  store_name text,
  description text,
  logo_path text,
  logo_url text,
  brand_color text,
  contact_email text,
  contact_phone text,
  contact_address text,
  currency text
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_business_id uuid := public.storefront_business_for_slug(p_store_slug);
begin
  if v_business_id is null then
    raise exception 'This online store is not available.'
      using errcode = '22023';
  end if;

  perform public.require_workspace_module(v_business_id, 'storefront');

  return query
  select * from public.get_public_store_internal(p_store_slug);
end;
$$;

create or replace function public.search_storefront_products(
  p_store_slug text,
  p_search text default null,
  p_category_id uuid default null,
  p_sort text default 'featured',
  p_limit integer default 24,
  p_offset integer default 0
)
returns table (
  id uuid,
  name text,
  description text,
  price numeric,
  currency text,
  category_name text,
  brand_name text,
  primary_image_path text,
  primary_image_url text,
  primary_image_alt text,
  availability text,
  has_variants boolean,
  price_from boolean,
  total_count bigint
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_business_id uuid := public.storefront_business_for_slug(p_store_slug);
begin
  if v_business_id is null then
    raise exception 'This online store is not available.'
      using errcode = '22023';
  end if;

  perform public.require_workspace_module(v_business_id, 'storefront');

  return query
  select *
  from public.search_storefront_products_internal(
    p_store_slug,
    p_search,
    p_category_id,
    p_sort,
    p_limit,
    p_offset
  );
end;
$$;

revoke all on function public.get_public_store(text) from public, anon;
revoke all on function public.search_storefront_products(text, text, uuid, text, integer, integer) from public, anon;
grant execute on function public.get_public_store(text) to anon, authenticated, service_role;
grant execute on function public.search_storefront_products(text, text, uuid, text, integer, integer) to anon, authenticated, service_role;
