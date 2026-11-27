create or replace function public.normalize_store_slug(p_value text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select nullif(
    regexp_replace(
      left(
        regexp_replace(
          regexp_replace(lower(coalesce(p_value, '')), '[^a-z0-9]+', '-', 'g'),
          '-{2,}', '-', 'g'
        ),
        80
      ),
      '^-+|-+$',
      '',
      'g'
    ),
    ''
  );
$$;

revoke all on function public.normalize_store_slug(text) from public, anon, authenticated;
grant execute on function public.normalize_store_slug(text) to anon, authenticated, service_role;

create or replace function public.update_store_profile(
  p_business_id uuid,
  p_slug text,
  p_name text,
  p_description text default null,
  p_logo_path text default null,
  p_contact_email text default null,
  p_contact_phone text default null,
  p_contact_address text default null,
  p_show_contact boolean default false,
  p_brand_color text default '#4f46e5',
  p_status text default 'active',
  p_logo_media_asset_id uuid default null
)
returns public.stores
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_store public.stores;
  v_logo_asset public.media_assets;
  normalized_slug text := coalesce(
    public.normalize_store_slug(p_slug),
    public.normalize_store_slug(p_name)
  );
  normalized_name text := btrim(p_name);
  normalized_color text := lower(btrim(p_brand_color));
  normalized_status text := lower(btrim(p_status));
  resolved_logo_path text := nullif(btrim(p_logo_path), '');
begin
  if auth.uid() is null then
    raise exception 'Sign in to manage your online store.'
      using errcode = '28000';
  end if;

  if not public.has_business_role(
    p_business_id,
    array['owner', 'admin', 'manager']
  ) then
    raise exception 'You do not have permission to manage this online store.'
      using errcode = '42501';
  end if;

  if normalized_slug is null
     or char_length(normalized_slug) not between 2 and 80
     or normalized_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'Store links must be 2-80 lowercase letters, numbers, or hyphens.'
      using errcode = '22023';
  end if;

  if normalized_name is null or char_length(normalized_name) not between 1 and 160 then
    raise exception 'Store name must be between 1 and 160 characters.'
      using errcode = '22023';
  end if;

  if normalized_color !~ '^#[0-9a-f]{6}$' then
    raise exception 'Choose a valid brand color.'
      using errcode = '22023';
  end if;

  if normalized_status not in ('active', 'inactive') then
    raise exception 'Choose a valid store status.'
      using errcode = '22023';
  end if;

  if p_logo_media_asset_id is not null then
    select * into v_logo_asset
    from public.media_assets ma
    where ma.id = p_logo_media_asset_id
    for update;

    if not found
       or v_logo_asset.business_id <> p_business_id
       or v_logo_asset.asset_category <> 'store_logo'
       or v_logo_asset.status <> 'ready' then
      raise exception 'Choose a valid uploaded logo.'
        using errcode = '22023';
    end if;

    resolved_logo_path := public.media_asset_reference(v_logo_asset);
  end if;

  update public.stores
  set
    slug = normalized_slug,
    name = normalized_name,
    description = nullif(btrim(p_description), ''),
    logo_path = resolved_logo_path,
    logo_media_asset_id = p_logo_media_asset_id,
    contact_email = nullif(btrim(p_contact_email), ''),
    contact_phone = nullif(btrim(p_contact_phone), ''),
    contact_address = nullif(btrim(p_contact_address), ''),
    show_contact = coalesce(p_show_contact, false),
    brand_color = normalized_color,
    status = normalized_status
  where business_id = p_business_id
  returning * into current_store;

  if not found then
    raise exception 'This online store could not be found.'
      using errcode = '22023';
  end if;

  return current_store;
exception
  when unique_violation then
    raise exception 'That store link is already taken.'
      using errcode = '23505';
end;
$$;
