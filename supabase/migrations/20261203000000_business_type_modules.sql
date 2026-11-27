create table public.business_types (
  code text primary key,
  label text not null,
  description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.business_types enable row level security;

revoke all on public.business_types from anon, authenticated;

grant select on public.business_types to authenticated;

create policy business_types_select_active
on public.business_types
for select
to authenticated
using (is_active);

insert into public.business_types (code, label, description, sort_order)
values
  ('retail', 'Retail business', 'Sells products directly to consumers.', 1),
  ('wholesale', 'Wholesale business', 'Sells products in bulk to businesses and resellers.', 2),
  ('distribution', 'Distribution business', 'Supplies products to retailers, institutions and other customers.', 3),
  ('service', 'Service business', 'Sells booked services such as appointments, rentals and consultations.', 4);

alter table public.businesses
add column business_type text;

alter table public.businesses
add constraint businesses_business_type_fkey
foreign key (business_type) references public.business_types(code)
on update cascade on delete set null;

create table public.business_modules (
  code text primary key,
  label text not null,
  route text,
  category text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.business_modules enable row level security;

revoke all on public.business_modules from anon, authenticated;

grant select on public.business_modules to authenticated;

create policy business_modules_select_active
on public.business_modules
for select
to authenticated
using (is_active);

insert into public.business_modules (code, label, route, category, sort_order)
values
  ('overview', 'Overview', '/overview', 'core', 1),
  ('ai_assistant', 'AI Assistant', '/assistant', 'core', 2),
  ('inbox', 'Inbox', '/inbox', 'core', 3),
  ('channels', 'Channels', '/channels', 'core', 4),
  ('bookings', 'Bookings', '/bookings', 'sales', 5),
  ('orders', 'Orders', '/orders', 'core', 6),
  ('products', 'Products', '/products', 'core', 7),
  ('image_search', 'Image Search', '/image-intelligence', 'discovery', 8),
  ('storefront', 'Online Store', '/store', 'sales', 9),
  ('inventory', 'Inventory', '/inventory', 'core', 10),
  ('customers', 'Customers', '/customers', 'core', 11),
  ('payments', 'Payments', '/payments', 'core', 12),
  ('reports', 'Reports', '/reports', 'core', 13),
  ('team', 'Team', '/team', 'core', 14),
  ('settings', 'Settings', '/settings', 'core', 15);

create table public.business_type_modules (
  business_type_code text not null references public.business_types(code) on delete cascade,
  module_code text not null references public.business_modules(code) on delete cascade,
  enabled boolean not null default true,
  primary key (business_type_code, module_code)
);

alter table public.business_type_modules enable row level security;

revoke all on public.business_type_modules from anon, authenticated;

grant select on public.business_type_modules to authenticated;

create policy business_type_modules_select
on public.business_type_modules
for select
to authenticated
using (true);

insert into public.business_type_modules (business_type_code, module_code, enabled)
select
  t.code,
  m.code,
  case
    when t.code = 'retail' and m.code in ('image_search', 'storefront') then true
    when t.code = 'service' and m.code = 'bookings' then true
    when m.code in ('image_search', 'storefront', 'bookings') then false
    else true
  end
from public.business_types t
cross join public.business_modules m;

create table public.workspace_modules (
  business_id uuid not null references public.businesses(id) on delete cascade,
  module_code text not null references public.business_modules(code) on delete cascade,
  enabled boolean not null default true,
  source text not null default 'default' check (source in ('default', 'override')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (business_id, module_code)
);

alter table public.workspace_modules enable row level security;

revoke all on public.workspace_modules from anon, authenticated;

grant select on public.workspace_modules to authenticated;

create policy workspace_modules_select_members
on public.workspace_modules
for select
to authenticated
using (public.is_business_member(business_id));

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists workspace_modules_set_updated_at on public.workspace_modules;

create trigger workspace_modules_set_updated_at
before update on public.workspace_modules
for each row
execute function public.set_updated_at();

create or replace function public.set_business_type_from_industry()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_industry text := lower(btrim(coalesce(new.industry, '')));
begin
  if new.business_type is null then
    if v_industry in ('wholesale', 'wholesale-distribution', 'wholesale and distribution') then
      new.business_type := 'wholesale';
    elsif v_industry in ('distribution', 'logistics') then
      new.business_type := 'distribution';
    elsif v_industry in ('services', 'service', 'hospitality', 'education', 'consulting', 'repair') then
      new.business_type := 'service';
    else
      new.business_type := 'retail';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists businesses_set_type_from_industry on public.businesses;

create trigger businesses_set_type_from_industry
before insert or update of industry on public.businesses
for each row
execute function public.set_business_type_from_industry();

create or replace function public.workspace_module_enabled(
  p_business_id uuid,
  p_module_code text
)
returns boolean
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select coalesce(
    (
      select wm.enabled
      from public.workspace_modules wm
      where wm.business_id = p_business_id
        and wm.module_code = p_module_code
    ),
    (
      select btm.enabled
      from public.business_type_modules btm
      join public.businesses b on b.business_type = btm.business_type_code
      where b.id = p_business_id
        and btm.module_code = p_module_code
    ),
    false
  );
$$;

create or replace function public.require_workspace_module(
  p_business_id uuid,
  p_module_code text
)
returns void
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
begin
  if not public.workspace_module_enabled(p_business_id, p_module_code) then
    raise exception 'This module is not available for this business type.'
      using errcode = '42501';
  end if;
end;
$$;

create or replace function public.workspace_initialize_modules(
  p_business_id uuid,
  p_reset boolean default false
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_business_type text;
begin
  select business_type into v_business_type
  from public.businesses
  where id = p_business_id;

  if v_business_type is null then
    return;
  end if;

  if p_reset then
    delete from public.workspace_modules where business_id = p_business_id;
  end if;

  insert into public.workspace_modules (business_id, module_code, enabled, source)
  select p_business_id, btm.module_code, btm.enabled, 'default'
  from public.business_type_modules btm
  where btm.business_type_code = v_business_type
  on conflict (business_id, module_code) do nothing;
end;
$$;

create or replace function public.workspace_initialize_modules_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.workspace_initialize_modules(new.id, false);
  return null;
end;
$$;

drop trigger if exists businesses_initialize_modules on public.businesses;

create trigger businesses_initialize_modules
after insert on public.businesses
for each row
execute function public.workspace_initialize_modules_after_insert();

update public.businesses
set business_type = case
  when lower(btrim(coalesce(industry, ''))) in ('wholesale', 'wholesale-distribution', 'wholesale and distribution') then 'wholesale'
  when lower(btrim(coalesce(industry, ''))) in ('distribution', 'logistics') then 'distribution'
  when lower(btrim(coalesce(industry, ''))) in ('services', 'service', 'hospitality', 'education', 'consulting', 'repair') then 'service'
  else 'retail'
end
where business_type is null;

insert into public.workspace_modules (business_id, module_code, enabled, source)
select b.id, btm.module_code, btm.enabled, 'default'
from public.businesses b
join public.business_type_modules btm on btm.business_type_code = b.business_type
on conflict (business_id, module_code) do nothing;

create or replace function public.workspace_get_modules(p_business_id uuid)
returns table (
  module_code text,
  label text,
  route text,
  category text,
  enabled boolean,
  source text
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
begin
  if p_business_id is null then
    raise exception 'A business is required to load modules.'
      using errcode = '22023';
  end if;

  if not public.is_business_member(p_business_id)
     and coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  return query
  select
    m.code,
    m.label,
    m.route,
    m.category,
    coalesce(wm.enabled, btm.enabled, false),
    coalesce(wm.source, 'default')
  from public.business_modules m
  left join public.workspace_modules wm
    on wm.module_code = m.code
   and wm.business_id = p_business_id
  left join public.businesses b
    on b.id = p_business_id
  left join public.business_type_modules btm
    on btm.module_code = m.code
   and btm.business_type_code = b.business_type
  where m.is_active
  order by m.sort_order;
end;
$$;

create or replace function public.workspace_set_business_type(
  p_business_id uuid,
  p_business_type text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_type text := lower(btrim(coalesce(p_business_type, '')));
begin
  if auth.uid() is null then
    raise exception 'Sign in to change business type.'
      using errcode = '28000';
  end if;

  if not public.has_business_role(p_business_id, array['owner', 'admin']) then
    raise exception 'You cannot change the business type.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.business_types
    where code = v_type and is_active
  ) then
    raise exception 'Choose a valid business type.'
      using errcode = '22023';
  end if;

  update public.businesses
  set business_type = v_type,
      updated_at = now()
  where id = p_business_id;

  perform public.workspace_initialize_modules(p_business_id, true);
end;
$$;

create or replace function public.workspace_set_module(
  p_business_id uuid,
  p_module_code text,
  p_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_module_code text := lower(btrim(coalesce(p_module_code, '')));
begin
  if auth.uid() is null then
    raise exception 'Sign in to manage modules.'
      using errcode = '28000';
  end if;

  if not public.has_business_role(p_business_id, array['owner', 'admin']) then
    raise exception 'You cannot manage workspace modules.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.business_modules
    where code = v_module_code and is_active
  ) then
    raise exception 'Choose a valid module.'
      using errcode = '22023';
  end if;

  if not p_enabled and v_module_code in ('overview', 'settings') then
    raise exception 'Overview and settings cannot be disabled.'
      using errcode = '22023';
  end if;

  insert into public.workspace_modules (business_id, module_code, enabled, source)
  values (p_business_id, v_module_code, p_enabled, 'override')
  on conflict (business_id, module_code)
  do update set enabled = excluded.enabled,
                source = 'override',
                updated_at = now();
end;
$$;

drop function if exists public.create_business(text, text, text, text, text, text);

create or replace function public.create_business(
  business_name text,
  business_slug text,
  business_industry text default null,
  business_country text default 'RW',
  business_currency text default 'RWF',
  business_timezone text default 'Africa/Kigali',
  business_business_type text default null
)
returns public.businesses
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  normalized_name text := btrim(business_name);
  normalized_slug text := lower(btrim(business_slug));
  normalized_industry text := nullif(btrim(business_industry), '');
  normalized_type text := lower(btrim(coalesce(business_business_type, '')));
  normalized_country text := coalesce(nullif(upper(btrim(business_country)), ''), 'RW');
  normalized_currency text := coalesce(nullif(upper(btrim(business_currency)), ''), 'RWF');
  normalized_timezone text := coalesce(nullif(btrim(business_timezone), ''), 'Africa/Kigali');
  new_business public.businesses;
begin
  if current_user_id is null then
    raise exception 'Authentication is required to create a business.'
      using errcode = '28000';
  end if;

  if normalized_name is null
     or char_length(normalized_name) not between 1 and 160 then
    raise exception 'Business name must be between 1 and 160 characters.'
      using errcode = '22023';
  end if;

  if normalized_slug is null
     or char_length(normalized_slug) not between 2 and 80
     or normalized_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'Business slug must be 2-80 lowercase letters, numbers, or hyphens.'
      using errcode = '22023';
  end if;

  if normalized_industry is not null
     and char_length(normalized_industry) not between 1 and 80 then
    raise exception 'Business industry must be between 1 and 80 characters.'
      using errcode = '22023';
  end if;

  if normalized_type <> ''
     and not exists (
       select 1 from public.business_types where code = normalized_type and is_active
     ) then
    raise exception 'Choose a valid business type.'
      using errcode = '22023';
  end if;

  if normalized_country !~ '^[A-Z]{2}$' then
    raise exception 'Business country must be a two-letter ISO code.'
      using errcode = '22023';
  end if;

  if normalized_currency !~ '^[A-Z]{3}$' then
    raise exception 'Business currency must be a three-letter ISO code.'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
    from pg_timezone_names
    where name = normalized_timezone
  ) then
    raise exception 'Business timezone is not valid.'
      using errcode = '22023';
  end if;

  insert into public.businesses (
    name,
    slug,
    industry,
    business_type,
    country,
    currency,
    timezone
  )
  values (
    normalized_name,
    normalized_slug,
    normalized_industry,
    nullif(normalized_type, ''),
    normalized_country,
    normalized_currency,
    normalized_timezone
  )
  returning * into new_business;

  insert into public.business_members (
    business_id,
    user_id,
    role,
    status
  )
  values (
    new_business.id,
    current_user_id,
    'owner',
    'active'
  );

  return new_business;
exception
  when unique_violation then
    raise exception 'That business slug is already taken.'
      using errcode = '23505';
end;
$$;

revoke all on function public.set_business_type_from_industry() from public, anon, authenticated;
revoke all on function public.workspace_module_enabled(uuid, text) from public, anon, authenticated;
revoke all on function public.require_workspace_module(uuid, text) from public, anon, authenticated;
revoke all on function public.workspace_initialize_modules(uuid, boolean) from public, anon, authenticated;
revoke all on function public.workspace_initialize_modules_after_insert() from public, anon, authenticated;
revoke all on function public.workspace_get_modules(uuid) from public, anon;
revoke all on function public.workspace_set_business_type(uuid, text) from public, anon;
revoke all on function public.workspace_set_module(uuid, text, boolean) from public, anon;
revoke all on function public.create_business(text, text, text, text, text, text, text) from public, anon;

grant execute on function public.set_business_type_from_industry() to service_role;
grant execute on function public.workspace_module_enabled(uuid, text) to service_role;
grant execute on function public.require_workspace_module(uuid, text) to service_role;
grant execute on function public.workspace_initialize_modules(uuid, boolean) to service_role;
grant execute on function public.workspace_initialize_modules_after_insert() to service_role;
grant execute on function public.workspace_get_modules(uuid) to authenticated, service_role;
grant execute on function public.workspace_set_business_type(uuid, text) to authenticated, service_role;
grant execute on function public.workspace_set_module(uuid, text, boolean) to authenticated, service_role;
grant execute on function public.create_business(text, text, text, text, text, text, text) to authenticated, service_role;

create or replace function public.storefront_business_for_slug(p_store_slug text)
returns uuid
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select s.business_id
  from public.stores s
  where s.slug = lower(btrim(p_store_slug))
    and s.status = 'active'
  limit 1;
$$;

alter function public.get_public_store(text) rename to get_public_store_internal;
alter function public.list_storefront_categories(text) rename to list_storefront_categories_internal;
alter function public.search_storefront_products(text, text, uuid, text, integer, integer) rename to search_storefront_products_internal;
alter function public.submit_storefront_order(text, text, text, text, text, text, text, jsonb, text) rename to submit_storefront_order_internal;
alter function public.submit_storefront_order(text, text, text, text, text, text, text, jsonb, text, text, text) rename to submit_storefront_order_reference_internal;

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

create or replace function public.list_storefront_categories(p_store_slug text)
returns table (
  id uuid,
  name text,
  product_count bigint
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
  select * from public.list_storefront_categories_internal(p_store_slug);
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

create or replace function public.submit_storefront_order(
  p_store_slug text,
  p_customer_name text,
  p_phone text,
  p_email text default null,
  p_address text default null,
  p_city text default null,
  p_instructions text default null,
  p_items jsonb default '[]'::jsonb,
  p_idempotency_key text default null
)
returns table (
  order_number text,
  status text,
  total numeric,
  currency text,
  created_at timestamptz,
  message text
)
language plpgsql
security definer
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
  from public.submit_storefront_order_internal(
    p_store_slug,
    p_customer_name,
    p_phone,
    p_email,
    p_address,
    p_city,
    p_instructions,
    p_items,
    p_idempotency_key
  );
end;
$$;

create or replace function public.submit_storefront_order(
  p_store_slug text,
  p_customer_name text,
  p_phone text,
  p_email text,
  p_address text,
  p_city text,
  p_instructions text,
  p_items jsonb,
  p_idempotency_key text,
  p_checkout_reference text,
  p_channel text
)
returns table (
  order_number text,
  status text,
  total numeric,
  currency text,
  created_at timestamptz,
  message text
)
language plpgsql
security definer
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
  from public.submit_storefront_order_reference_internal(
    p_store_slug,
    p_customer_name,
    p_phone,
    p_email,
    p_address,
    p_city,
    p_instructions,
    p_items,
    p_idempotency_key,
    p_checkout_reference,
    p_channel
  );
end;
$$;

revoke all on function public.storefront_business_for_slug(text) from public, anon, authenticated;
revoke all on function public.get_public_store_internal(text) from public, anon, authenticated;
revoke all on function public.list_storefront_categories_internal(text) from public, anon, authenticated;
revoke all on function public.search_storefront_products_internal(text, text, uuid, text, integer, integer) from public, anon, authenticated;
revoke all on function public.submit_storefront_order_internal(text, text, text, text, text, text, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.submit_storefront_order_reference_internal(text, text, text, text, text, text, text, jsonb, text, text, text) from public, anon, authenticated;

grant execute on function public.storefront_business_for_slug(text) to service_role;
grant execute on function public.get_public_store_internal(text) to service_role;
grant execute on function public.list_storefront_categories_internal(text) to service_role;
grant execute on function public.search_storefront_products_internal(text, text, uuid, text, integer, integer) to service_role;
grant execute on function public.submit_storefront_order_internal(text, text, text, text, text, text, text, jsonb, text) to service_role;
grant execute on function public.submit_storefront_order_reference_internal(text, text, text, text, text, text, text, jsonb, text, text, text) to service_role;
grant execute on function public.get_public_store(text) to anon, authenticated, service_role;
grant execute on function public.list_storefront_categories(text) to anon, authenticated, service_role;
grant execute on function public.search_storefront_products(text, text, uuid, text, integer, integer) to anon, authenticated, service_role;
grant execute on function public.submit_storefront_order(text, text, text, text, text, text, text, jsonb, text) to anon, authenticated, service_role;
grant execute on function public.submit_storefront_order(text, text, text, text, text, text, text, jsonb, text, text, text) to anon, authenticated, service_role;

alter function public.commerce_create_service_offer(uuid, text, text, text, integer, integer, integer, numeric, boolean, jsonb, integer, integer) rename to commerce_create_service_offer_internal;
alter function public.commerce_create_booking_resource(uuid, uuid, text, text, jsonb) rename to commerce_create_booking_resource_internal;
alter function public.commerce_list_service_offers(uuid) rename to commerce_list_service_offers_internal;
alter function public.commerce_available_slots(uuid, date) rename to commerce_available_slots_internal;
alter function public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text) rename to commerce_create_service_booking_internal;
alter function public.commerce_update_booking_status(uuid, text, text) rename to commerce_update_booking_status_internal;
alter function public.commerce_list_bookings(uuid, timestamptz, timestamptz, integer) rename to commerce_list_bookings_internal;

create or replace function public.commerce_create_service_offer(
  p_business_id uuid,
  p_name text,
  p_service_kind text,
  p_description text default null,
  p_duration_minutes integer default 60,
  p_buffer_minutes integer default 0,
  p_capacity integer default 1,
  p_price numeric default 0,
  p_require_resource boolean default false,
  p_working_hours jsonb default '[]'::jsonb,
  p_advance_booking_minutes integer default 60,
  p_max_booking_days integer default 60
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.require_workspace_module(p_business_id, 'bookings');
  return public.commerce_create_service_offer_internal(
    p_business_id,
    p_name,
    p_service_kind,
    p_description,
    p_duration_minutes,
    p_buffer_minutes,
    p_capacity,
    p_price,
    p_require_resource,
    p_working_hours,
    p_advance_booking_minutes,
    p_max_booking_days
  );
end;
$$;

create or replace function public.commerce_create_booking_resource(
  p_business_id uuid,
  p_offer_id uuid,
  p_name text,
  p_resource_kind text default 'other',
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.require_workspace_module(p_business_id, 'bookings');
  return public.commerce_create_booking_resource_internal(
    p_business_id,
    p_offer_id,
    p_name,
    p_resource_kind,
    p_metadata
  );
end;
$$;

create or replace function public.commerce_list_service_offers(p_business_id uuid)
returns table (
  id uuid,
  name text,
  service_kind text,
  description text,
  duration_minutes integer,
  buffer_minutes integer,
  capacity integer,
  price numeric,
  currency text,
  status text,
  require_resource boolean,
  working_hours jsonb,
  advance_booking_minutes integer,
  max_booking_days integer,
  product_id uuid
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
begin
  perform public.require_workspace_module(p_business_id, 'bookings');
  return query
  select * from public.commerce_list_service_offers_internal(p_business_id);
end;
$$;

create or replace function public.commerce_available_slots(
  p_offer_id uuid,
  p_date date
)
returns table (slot timestamptz, available boolean)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_business_id uuid;
begin
  select o.business_id into v_business_id
  from public.commerce_service_offers o
  where o.id = p_offer_id;

  if v_business_id is null then
    raise exception 'Choose a service from this workspace.'
      using errcode = '22023';
  end if;

  perform public.require_workspace_module(v_business_id, 'bookings');

  return query
  select * from public.commerce_available_slots_internal(p_offer_id, p_date);
end;
$$;

create or replace function public.commerce_create_service_booking(
  p_offer_id uuid,
  p_customer_id uuid,
  p_starts_at timestamptz,
  p_party_size integer default 1,
  p_resource_id uuid default null,
  p_notes text default null,
  p_source text default 'dashboard'
)
returns public.commerce_bookings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_business_id uuid;
begin
  select o.business_id into v_business_id
  from public.commerce_service_offers o
  where o.id = p_offer_id;

  if v_business_id is null then
    raise exception 'Choose a service from this workspace.'
      using errcode = '22023';
  end if;

  perform public.require_workspace_module(v_business_id, 'bookings');

  return public.commerce_create_service_booking_internal(
    p_offer_id,
    p_customer_id,
    p_starts_at,
    p_party_size,
    p_resource_id,
    p_notes,
    p_source
  );
end;
$$;

create or replace function public.commerce_update_booking_status(
  p_booking_id uuid,
  p_status text,
  p_reason text default null
)
returns public.commerce_bookings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_business_id uuid;
begin
  select b.business_id into v_business_id
  from public.commerce_bookings b
  where b.id = p_booking_id;

  if v_business_id is null then
    raise exception 'Choose a booking from this workspace.'
      using errcode = '22023';
  end if;

  perform public.require_workspace_module(v_business_id, 'bookings');

  return public.commerce_update_booking_status_internal(
    p_booking_id,
    p_status,
    p_reason
  );
end;
$$;

create or replace function public.commerce_list_bookings(
  p_business_id uuid,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_limit integer default 100
)
returns table (
  id uuid,
  confirmation_code text,
  status text,
  starts_at timestamptz,
  ends_at timestamptz,
  party_size integer,
  source text,
  notes text,
  customer_id uuid,
  customer_name text,
  customer_phone text,
  offer_id uuid,
  offer_name text,
  service_kind text,
  resource_id uuid,
  resource_name text,
  order_id uuid,
  order_number text
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
begin
  perform public.require_workspace_module(p_business_id, 'bookings');
  return query
  select * from public.commerce_list_bookings_internal(
    p_business_id,
    p_from,
    p_to,
    p_limit
  );
end;
$$;

revoke all on function public.commerce_create_service_offer_internal(uuid, text, text, text, integer, integer, integer, numeric, boolean, jsonb, integer, integer) from public, anon, authenticated;
revoke all on function public.commerce_create_booking_resource_internal(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.commerce_list_service_offers_internal(uuid) from public, anon, authenticated;
revoke all on function public.commerce_available_slots_internal(uuid, date) from public, anon, authenticated;
revoke all on function public.commerce_create_service_booking_internal(uuid, uuid, timestamptz, integer, uuid, text, text) from public, anon, authenticated;
revoke all on function public.commerce_update_booking_status_internal(uuid, text, text) from public, anon, authenticated;
revoke all on function public.commerce_list_bookings_internal(uuid, timestamptz, timestamptz, integer) from public, anon, authenticated;

grant execute on function public.commerce_create_service_offer_internal(uuid, text, text, text, integer, integer, integer, numeric, boolean, jsonb, integer, integer) to service_role;
grant execute on function public.commerce_create_booking_resource_internal(uuid, uuid, text, text, jsonb) to service_role;
grant execute on function public.commerce_list_service_offers_internal(uuid) to service_role;
grant execute on function public.commerce_available_slots_internal(uuid, date) to service_role;
grant execute on function public.commerce_create_service_booking_internal(uuid, uuid, timestamptz, integer, uuid, text, text) to service_role;
grant execute on function public.commerce_update_booking_status_internal(uuid, text, text) to service_role;
grant execute on function public.commerce_list_bookings_internal(uuid, timestamptz, timestamptz, integer) to service_role;
grant execute on function public.commerce_create_service_offer(uuid, text, text, text, integer, integer, integer, numeric, boolean, jsonb, integer, integer) to authenticated, service_role;
grant execute on function public.commerce_create_booking_resource(uuid, uuid, text, text, jsonb) to authenticated, service_role;
grant execute on function public.commerce_list_service_offers(uuid) to authenticated, service_role;
grant execute on function public.commerce_available_slots(uuid, date) to authenticated, service_role;
grant execute on function public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text) to authenticated, service_role;
grant execute on function public.commerce_update_booking_status(uuid, text, text) to authenticated, service_role;
grant execute on function public.commerce_list_bookings(uuid, timestamptz, timestamptz, integer) to authenticated, service_role;

create or replace function public.image_intelligence_enqueue_media(p_media_asset_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_asset public.media_assets;
  v_job_id uuid;
begin
  select * into v_asset
  from public.media_assets
  where id = p_media_asset_id;

  if not found then
    return null;
  end if;

  if not public.workspace_module_enabled(v_asset.business_id, 'image_search') then
    return null;
  end if;

  insert into public.image_processing_jobs (business_id, media_asset_id, source)
  values (v_asset.business_id, v_asset.id, 'product_upload')
  on conflict do nothing
  returning id into v_job_id;

  return v_job_id;
end;
$$;

create or replace function public.image_intelligence_enqueue_whatsapp_image(
  p_business_id uuid,
  p_connection_id uuid,
  p_conversation_id uuid,
  p_provider_media_id text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job_id uuid;
  v_media_id text := nullif(left(btrim(coalesce(p_provider_media_id, '')), 255), '');
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This image intelligence function is server-only.'
      using errcode = '42501';
  end if;

  if v_media_id is null then
    return null;
  end if;

  if not public.workspace_module_enabled(p_business_id, 'image_search') then
    return null;
  end if;

  insert into public.image_processing_jobs (
    business_id,
    source,
    provider_media_id,
    connection_id,
    conversation_id
  )
  values (
    p_business_id,
    'whatsapp_customer',
    v_media_id,
    p_connection_id,
    p_conversation_id
  )
  on conflict do nothing
  returning id into v_job_id;

  return v_job_id;
end;
$$;

alter function public.image_intelligence_search(uuid, jsonb, integer) rename to image_intelligence_search_internal;
alter function public.image_intelligence_list_jobs(uuid, integer) rename to image_intelligence_list_jobs_internal;

create or replace function public.image_intelligence_search(
  p_business_id uuid,
  p_fingerprint jsonb,
  p_limit integer default 8
)
returns table (
  product_id uuid,
  product_name text,
  product_description text,
  price numeric,
  currency text,
  status text,
  content_hash text,
  media_asset_id uuid,
  fingerprint_distance numeric,
  description text,
  attributes jsonb
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
begin
  if not public.workspace_module_enabled(p_business_id, 'image_search') then
    raise exception 'This module is not available for this business type.'
      using errcode = '42501';
  end if;

  return query
  select *
  from public.image_intelligence_search_internal(p_business_id, p_fingerprint, p_limit);
end;
$$;

create or replace function public.image_intelligence_list_jobs(
  p_business_id uuid,
  p_limit integer default 50
)
returns table (
  id uuid,
  media_asset_id uuid,
  source text,
  status text,
  attempts integer,
  error_message text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
begin
  if not public.workspace_module_enabled(p_business_id, 'image_search') then
    raise exception 'This module is not available for this business type.'
      using errcode = '42501';
  end if;

  return query
  select * from public.image_intelligence_list_jobs_internal(p_business_id, p_limit);
end;
$$;

revoke all on function public.image_intelligence_search_internal(uuid, jsonb, integer) from public, anon, authenticated;
revoke all on function public.image_intelligence_list_jobs_internal(uuid, integer) from public, anon, authenticated;
grant execute on function public.image_intelligence_search_internal(uuid, jsonb, integer) to service_role;
grant execute on function public.image_intelligence_list_jobs_internal(uuid, integer) to service_role;
grant execute on function public.image_intelligence_search(uuid, jsonb, integer) to authenticated, service_role;
grant execute on function public.image_intelligence_list_jobs(uuid, integer) to authenticated, service_role;
grant execute on function public.image_intelligence_enqueue_media(uuid) to service_role;
grant execute on function public.image_intelligence_enqueue_whatsapp_image(uuid, uuid, uuid, text) to service_role;
