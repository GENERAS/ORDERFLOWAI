insert into public.business_modules (code, label, route, category, sort_order)
values
  ('wholesale_pricing', 'Wholesale Pricing', '/wholesale', 'sales', 16),
  ('supplier_orders', 'Supplier Orders', '/distribution', 'operations', 17)
on conflict (code) do update
set label = excluded.label,
    route = excluded.route,
    category = excluded.category,
    sort_order = excluded.sort_order,
    is_active = true;

insert into public.business_type_modules (business_type_code, module_code, enabled)
select t.code, 'wholesale_pricing', t.code = 'wholesale'
from public.business_types t
on conflict (business_type_code, module_code) do update
set enabled = excluded.enabled;

insert into public.business_type_modules (business_type_code, module_code, enabled)
select t.code, 'supplier_orders', t.code = 'distribution'
from public.business_types t
on conflict (business_type_code, module_code) do update
set enabled = excluded.enabled;

insert into public.workspace_modules (business_id, module_code, enabled, source)
select b.id, 'wholesale_pricing', b.business_type = 'wholesale', 'default'
from public.businesses b
on conflict (business_id, module_code) do nothing;

insert into public.workspace_modules (business_id, module_code, enabled, source)
select b.id, 'supplier_orders', b.business_type = 'distribution', 'default'
from public.businesses b
on conflict (business_id, module_code) do nothing;

create table if not exists public.commerce_wholesale_price_rules (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id uuid not null,
  customer_id uuid,
  min_quantity integer not null default 1,
  unit_price numeric(14, 2) not null,
  currency text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commerce_wholesale_price_rules_business_id_id_key unique (business_id, id),
  constraint commerce_wholesale_price_rules_product_fk
    foreign key (business_id, product_id)
    references public.products(business_id, id) on delete cascade,
  constraint commerce_wholesale_price_rules_customer_fk
    foreign key (business_id, customer_id)
    references public.customers(business_id, id) on delete cascade,
  constraint commerce_wholesale_price_rules_min_quantity_check
    check (min_quantity between 1 and 100000),
  constraint commerce_wholesale_price_rules_unit_price_check check (unit_price >= 0),
  constraint commerce_wholesale_price_rules_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint commerce_wholesale_price_rules_status_check check (status in ('active', 'inactive'))
);

create unique index if not exists commerce_wholesale_price_rules_unique
on public.commerce_wholesale_price_rules (
  business_id,
  product_id,
  coalesce(customer_id, '00000000-0000-0000-0000-000000000000'::uuid),
  min_quantity
);

create index if not exists commerce_wholesale_price_rules_business_idx
on public.commerce_wholesale_price_rules (business_id, product_id, min_quantity);

create table if not exists public.commerce_wholesale_quote_counters (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  last_number integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint commerce_wholesale_quote_counters_last_number_check check (last_number >= 0)
);

create table if not exists public.commerce_wholesale_quotes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid not null,
  quote_number text not null,
  status text not null default 'draft',
  currency text not null,
  subtotal numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  notes text,
  valid_until timestamptz,
  accepted_order_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commerce_wholesale_quotes_business_id_id_key unique (business_id, id),
  constraint commerce_wholesale_quotes_business_number_key unique (business_id, quote_number),
  constraint commerce_wholesale_quotes_customer_fk
    foreign key (business_id, customer_id)
    references public.customers(business_id, id) on delete restrict,
  constraint commerce_wholesale_quotes_order_fk
    foreign key (business_id, accepted_order_id)
    references public.orders(business_id, id) on delete set null,
  constraint commerce_wholesale_quotes_status_check
    check (status in ('draft', 'presented', 'accepted', 'rejected', 'expired')),
  constraint commerce_wholesale_quotes_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint commerce_wholesale_quotes_notes_check check (notes is null or char_length(notes) <= 2000)
);

create table if not exists public.commerce_wholesale_quote_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  quote_id uuid not null,
  product_id uuid not null,
  variant_id uuid,
  product_name_snapshot text not null,
  variant_name_snapshot text,
  sku_snapshot text,
  unit_price numeric(14, 2) not null,
  quantity integer not null,
  line_total numeric(14, 2) generated always as ((quantity::numeric) * unit_price) stored,
  created_at timestamptz not null default now(),
  constraint commerce_wholesale_quote_items_business_id_id_key unique (business_id, id),
  constraint commerce_wholesale_quote_items_quote_fk
    foreign key (business_id, quote_id)
    references public.commerce_wholesale_quotes(business_id, id) on delete cascade,
  constraint commerce_wholesale_quote_items_product_fk
    foreign key (business_id, product_id)
    references public.products(business_id, id) on delete restrict,
  constraint commerce_wholesale_quote_items_variant_fk
    foreign key (business_id, product_id, variant_id)
    references public.product_variants(business_id, product_id, id) on delete restrict,
  constraint commerce_wholesale_quote_items_unit_price_check check (unit_price >= 0),
  constraint commerce_wholesale_quote_items_quantity_check check (quantity between 1 and 100000)
);

create unique index if not exists commerce_wholesale_quote_items_unique
on public.commerce_wholesale_quote_items (
  business_id,
  quote_id,
  product_id,
  coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid)
);

create index if not exists commerce_wholesale_quote_items_quote_idx
on public.commerce_wholesale_quote_items (business_id, quote_id);

create table if not exists public.commerce_suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  contact_name text,
  email text,
  phone text,
  payment_terms text,
  status text not null default 'active',
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commerce_suppliers_business_id_id_key unique (business_id, id),
  constraint commerce_suppliers_name_check check (char_length(btrim(name)) between 1 and 160),
  constraint commerce_suppliers_email_check check (
    email is null or (char_length(btrim(email)) between 3 and 254 and btrim(email) ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
  ),
  constraint commerce_suppliers_phone_check check (phone is null or char_length(btrim(phone)) between 7 and 32),
  constraint commerce_suppliers_status_check check (status in ('active', 'inactive'))
);

create unique index if not exists commerce_suppliers_business_name_key
on public.commerce_suppliers (business_id, lower(btrim(name)));

create table if not exists public.commerce_purchase_order_counters (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  last_number integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint commerce_purchase_order_counters_last_number_check check (last_number >= 0)
);

create table if not exists public.commerce_purchase_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  supplier_id uuid not null,
  po_number text not null,
  status text not null default 'draft',
  expected_date date,
  currency text not null,
  subtotal numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commerce_purchase_orders_business_id_id_key unique (business_id, id),
  constraint commerce_purchase_orders_business_number_key unique (business_id, po_number),
  constraint commerce_purchase_orders_supplier_fk
    foreign key (business_id, supplier_id)
    references public.commerce_suppliers(business_id, id) on delete restrict,
  constraint commerce_purchase_orders_status_check check (status in ('draft', 'sent', 'partial', 'received', 'cancelled')),
  constraint commerce_purchase_orders_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint commerce_purchase_orders_notes_check check (notes is null or char_length(notes) <= 2000)
);

create table if not exists public.commerce_purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  purchase_order_id uuid not null,
  product_id uuid not null,
  variant_id uuid,
  product_name_snapshot text not null,
  variant_name_snapshot text,
  sku_snapshot text,
  quantity_ordered integer not null,
  quantity_received integer not null default 0,
  unit_cost numeric(14, 2) not null,
  line_total numeric(14, 2) generated always as ((quantity_ordered::numeric) * unit_cost) stored,
  created_at timestamptz not null default now(),
  constraint commerce_purchase_order_items_business_id_id_key unique (business_id, id),
  constraint commerce_purchase_order_items_purchase_order_fk
    foreign key (business_id, purchase_order_id)
    references public.commerce_purchase_orders(business_id, id) on delete cascade,
  constraint commerce_purchase_order_items_product_fk
    foreign key (business_id, product_id)
    references public.products(business_id, id) on delete restrict,
  constraint commerce_purchase_order_items_variant_fk
    foreign key (business_id, product_id, variant_id)
    references public.product_variants(business_id, product_id, id) on delete restrict,
  constraint commerce_purchase_order_items_quantity_ordered_check check (quantity_ordered between 1 and 100000),
  constraint commerce_purchase_order_items_quantity_received_check check (
    quantity_received >= 0 and quantity_received <= quantity_ordered
  ),
  constraint commerce_purchase_order_items_unit_cost_check check (unit_cost >= 0)
);

create unique index if not exists commerce_purchase_order_items_unique
on public.commerce_purchase_order_items (
  business_id,
  purchase_order_id,
  product_id,
  coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid)
);

create index if not exists commerce_purchase_order_items_po_idx
on public.commerce_purchase_order_items (business_id, purchase_order_id);

alter table public.commerce_wholesale_price_rules enable row level security;
alter table public.commerce_wholesale_quotes enable row level security;
alter table public.commerce_wholesale_quote_items enable row level security;
alter table public.commerce_suppliers enable row level security;
alter table public.commerce_purchase_orders enable row level security;
alter table public.commerce_purchase_order_items enable row level security;

revoke all on public.commerce_wholesale_price_rules from anon, authenticated;
revoke all on public.commerce_wholesale_quotes from anon, authenticated;
revoke all on public.commerce_wholesale_quote_items from anon, authenticated;
revoke all on public.commerce_suppliers from anon, authenticated;
revoke all on public.commerce_purchase_orders from anon, authenticated;
revoke all on public.commerce_purchase_order_items from anon, authenticated;

grant select on public.commerce_wholesale_price_rules to authenticated;
grant select on public.commerce_wholesale_quotes to authenticated;
grant select on public.commerce_wholesale_quote_items to authenticated;
grant select on public.commerce_suppliers to authenticated;
grant select on public.commerce_purchase_orders to authenticated;
grant select on public.commerce_purchase_order_items to authenticated;

drop policy if exists commerce_wholesale_price_rules_select_members on public.commerce_wholesale_price_rules;
create policy commerce_wholesale_price_rules_select_members
on public.commerce_wholesale_price_rules for select to authenticated
using (public.is_business_member(business_id));

drop policy if exists commerce_wholesale_quotes_select_members on public.commerce_wholesale_quotes;
create policy commerce_wholesale_quotes_select_members
on public.commerce_wholesale_quotes for select to authenticated
using (public.is_business_member(business_id));

drop policy if exists commerce_wholesale_quote_items_select_members on public.commerce_wholesale_quote_items;
create policy commerce_wholesale_quote_items_select_members
on public.commerce_wholesale_quote_items for select to authenticated
using (public.is_business_member(business_id));

drop policy if exists commerce_suppliers_select_members on public.commerce_suppliers;
create policy commerce_suppliers_select_members
on public.commerce_suppliers for select to authenticated
using (public.is_business_member(business_id));

drop policy if exists commerce_purchase_orders_select_members on public.commerce_purchase_orders;
create policy commerce_purchase_orders_select_members
on public.commerce_purchase_orders for select to authenticated
using (public.is_business_member(business_id));

drop policy if exists commerce_purchase_order_items_select_members on public.commerce_purchase_order_items;
create policy commerce_purchase_order_items_select_members
on public.commerce_purchase_order_items for select to authenticated
using (public.is_business_member(business_id));

create or replace function public.commerce_wholesale_resolve_price(
  p_business_id uuid,
  p_customer_id uuid,
  p_product_id uuid,
  p_quantity integer,
  p_base_price numeric default null
)
returns numeric
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_base_price numeric;
  v_price numeric;
begin
  if not public.workspace_module_enabled(p_business_id, 'wholesale_pricing') then
    raise exception 'This module is not available for this business type.'
      using errcode = '42501';
  end if;

  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role'
     and not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  if p_quantity is null or p_quantity < 1 then
    raise exception 'Enter a quantity of at least one.'
      using errcode = '22023';
  end if;

  if p_base_price is null then
    select pr.price into v_base_price
    from public.products pr
    where pr.id = p_product_id
      and pr.business_id = p_business_id;

    if not found then
      raise exception 'The selected product could not be found.'
        using errcode = '22023';
    end if;
  else
    v_base_price := p_base_price;
  end if;

  select unit_price into v_price
  from public.commerce_wholesale_price_rules
  where business_id = p_business_id
    and product_id = p_product_id
    and customer_id is not distinct from p_customer_id
    and status = 'active'
    and min_quantity <= p_quantity
  order by min_quantity desc, created_at desc, id desc
  limit 1;

  if not found and p_customer_id is not null then
    select unit_price into v_price
    from public.commerce_wholesale_price_rules
    where business_id = p_business_id
      and product_id = p_product_id
      and customer_id is null
      and status = 'active'
      and min_quantity <= p_quantity
    order by min_quantity desc, created_at desc, id desc
    limit 1;
  end if;

  return coalesce(v_price, v_base_price);
end;
$$;

create or replace function public.commerce_wholesale_list_price_rules(p_business_id uuid)
returns table (
  id uuid,
  product_id uuid,
  product_name text,
  customer_id uuid,
  customer_name text,
  min_quantity integer,
  unit_price numeric,
  currency text,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
begin
  perform public.require_workspace_module(p_business_id, 'wholesale_pricing');

  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role'
     and not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  return query
  select
    r.id,
    r.product_id,
    p.name,
    r.customer_id,
    c.full_name,
    r.min_quantity,
    r.unit_price,
    r.currency,
    r.status,
    r.created_at
  from public.commerce_wholesale_price_rules r
  join public.products p on p.business_id = r.business_id and p.id = r.product_id
  left join public.customers c on c.business_id = r.business_id and c.id = r.customer_id
  where r.business_id = p_business_id
  order by p.name, c.full_name nulls first, r.min_quantity;
end;
$$;

create or replace function public.commerce_wholesale_upsert_price_rule(
  p_business_id uuid,
  p_product_id uuid,
  p_customer_id uuid,
  p_min_quantity integer,
  p_unit_price numeric,
  p_currency text,
  p_status text default 'active',
  p_rule_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_product public.products;
  v_status text := lower(btrim(coalesce(p_status, 'active')));
  v_rule_id uuid;
  v_existing_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to manage wholesale pricing.'
      using errcode = '28000';
  end if;

  perform public.require_workspace_module(p_business_id, 'wholesale_pricing');

  if not public.has_business_role(p_business_id, array['owner', 'admin', 'manager']) then
    raise exception 'You cannot manage wholesale pricing.'
      using errcode = '42501';
  end if;

  if v_status not in ('active', 'inactive') then
    raise exception 'Choose a valid pricing status.'
      using errcode = '22023';
  end if;

  if p_min_quantity is null or p_min_quantity < 1 or p_min_quantity > 100000 then
    raise exception 'Minimum quantity must be between 1 and 100000.'
      using errcode = '22023';
  end if;

  if p_unit_price is null or p_unit_price < 0 then
    raise exception 'Enter a valid unit price.'
      using errcode = '22023';
  end if;

  select * into current_product
  from public.products
  where id = p_product_id
    and business_id = p_business_id;

  if not found then
    raise exception 'Choose a product from this workspace.'
      using errcode = '22023';
  end if;

  if upper(btrim(coalesce(p_currency, ''))) <> current_product.currency then
    raise exception 'The price currency must match the product currency.'
      using errcode = '22023';
  end if;

  if p_customer_id is not null
     and not exists (
       select 1 from public.customers
       where id = p_customer_id and business_id = p_business_id
     ) then
    raise exception 'Choose a customer from this workspace.'
      using errcode = '22023';
  end if;

  select id into v_existing_id
  from public.commerce_wholesale_price_rules
  where business_id = p_business_id
    and product_id = p_product_id
    and customer_id is not distinct from p_customer_id
    and min_quantity = p_min_quantity
    and id is distinct from p_rule_id
  limit 1;

  if v_existing_id is not null then
    raise exception 'A price rule already exists for this product, customer and minimum quantity.'
      using errcode = '23505';
  end if;

  if p_rule_id is null then
    insert into public.commerce_wholesale_price_rules (
      business_id, product_id, customer_id, min_quantity, unit_price, currency, status
    )
    values (
      p_business_id, p_product_id, p_customer_id, p_min_quantity, p_unit_price,
      current_product.currency, v_status
    )
    returning id into v_rule_id;
  else
    update public.commerce_wholesale_price_rules
    set product_id = p_product_id,
        customer_id = p_customer_id,
        min_quantity = p_min_quantity,
        unit_price = p_unit_price,
        currency = current_product.currency,
        status = v_status,
        updated_at = now()
    where id = p_rule_id
      and business_id = p_business_id
    returning id into v_rule_id;

    if v_rule_id is null then
      raise exception 'Price rule not found in this workspace.'
        using errcode = '22023';
    end if;
  end if;

  return v_rule_id;
end;
$$;

create or replace function public.commerce_wholesale_list_quotes(
  p_business_id uuid,
  p_status text default null,
  p_limit integer default 100
)
returns table (
  id uuid,
  quote_number text,
  status text,
  customer_name text,
  currency text,
  subtotal numeric,
  total numeric,
  valid_until timestamptz,
  accepted_order_number text,
  item_count bigint,
  created_at timestamptz
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_status text := nullif(lower(btrim(coalesce(p_status, ''))), '');
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 200);
begin
  perform public.require_workspace_module(p_business_id, 'wholesale_pricing');

  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role'
     and not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  return query
  select
    q.id,
    q.quote_number,
    q.status,
    c.full_name,
    q.currency,
    q.subtotal,
    q.total,
    q.valid_until,
    o.order_number,
    (select count(*) from public.commerce_wholesale_quote_items qi where qi.quote_id = q.id),
    q.created_at
  from public.commerce_wholesale_quotes q
  join public.customers c on c.business_id = q.business_id and c.id = q.customer_id
  left join public.orders o on o.business_id = q.business_id and o.id = q.accepted_order_id
  where q.business_id = p_business_id
    and (v_status is null or q.status = v_status)
  order by q.created_at desc
  limit v_limit;
end;
$$;

create or replace function public.commerce_wholesale_create_quote(
  p_business_id uuid,
  p_customer_id uuid,
  p_items jsonb,
  p_notes text default null,
  p_valid_until timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_id uuid := auth.uid();
  current_customer public.customers;
  current_product public.products;
  current_variant public.product_variants;
  business_currency text;
  normalized_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  new_number text;
  new_quote_id uuid;
  item jsonb;
  v_product_id uuid;
  v_variant_id uuid;
  v_quantity integer;
  v_base_price numeric;
  v_unit_price numeric;
  v_total numeric;
  v_item_count integer;
begin
  if actor_id is null then
    raise exception 'Sign in to create wholesale quotes.'
      using errcode = '28000';
  end if;

  perform public.require_workspace_module(p_business_id, 'wholesale_pricing');

  if not public.has_business_role(p_business_id, array['owner', 'admin', 'manager', 'staff']) then
    raise exception 'You cannot create wholesale quotes.'
      using errcode = '42501';
  end if;

  select * into current_customer
  from public.customers
  where id = p_customer_id
    and business_id = p_business_id;

  if not found then
    raise exception 'Choose a customer from this workspace.'
      using errcode = '22023';
  end if;

  select currency into business_currency
  from public.businesses
  where id = p_business_id;

  if business_currency is null then
    raise exception 'The business could not be found.'
      using errcode = '42501';
  end if;

  if normalized_notes is not null and char_length(normalized_notes) > 2000 then
    raise exception 'Quote notes must be 2000 characters or fewer.'
      using errcode = '22023';
  end if;

  if p_valid_until is not null and p_valid_until <= now() then
    raise exception 'Choose a future expiry time.'
      using errcode = '22023';
  end if;

  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one item to the quote.'
      using errcode = '22023';
  end if;

  insert into public.commerce_wholesale_quote_counters (business_id, last_number)
  values (p_business_id, 1)
  on conflict (business_id) do update
  set last_number = public.commerce_wholesale_quote_counters.last_number + 1,
      updated_at = now()
  returning last_number into new_number;

  new_number := 'QTE-' || lpad(new_number::text, 5, '0');

  insert into public.commerce_wholesale_quotes (
    business_id,
    customer_id,
    quote_number,
    status,
    currency,
    notes,
    valid_until,
    created_by,
    updated_by
  )
  values (
    p_business_id,
    p_customer_id,
    new_number,
    'draft',
    business_currency,
    normalized_notes,
    p_valid_until,
    actor_id,
    actor_id
  )
  returning id into new_quote_id;

  for item in select * from jsonb_array_elements(p_items)
  loop
    if nullif(btrim(item ->> 'unit_price'), '') is not null
       or nullif(btrim(item ->> 'unitPrice'), '') is not null
       or nullif(btrim(item ->> 'line_total'), '') is not null then
      raise exception 'Quote prices are calculated by the server and cannot be supplied by the client.'
        using errcode = '22023';
    end if;

    v_product_id := (item ->> 'product_id')::uuid;
    v_variant_id := nullif(btrim(item ->> 'variant_id'), '')::uuid;
    v_quantity := (item ->> 'quantity')::integer;

    if v_quantity is null or v_quantity < 1 or v_quantity > 100000 then
      raise exception 'Quote item quantity must be between 1 and 100000.'
        using errcode = '22023';
    end if;

    select * into current_product
    from public.products
    where id = v_product_id
      and business_id = p_business_id;

    if not found then
      raise exception 'The selected product could not be found.'
        using errcode = '22023';
    end if;

    if current_product.status <> 'active' then
      raise exception 'Only active products can be added to a quote.'
        using errcode = '22023';
    end if;

    if current_product.currency <> business_currency then
      raise exception 'The product currency does not match this workspace.'
        using errcode = '22023';
    end if;

    v_base_price := current_product.price;

    if v_variant_id is not null then
      select * into current_variant
      from public.product_variants
      where id = v_variant_id
        and business_id = p_business_id
        and product_id = v_product_id;

      if not found then
        raise exception 'The selected variant could not be found.'
          using errcode = '22023';
      end if;

      if current_variant.status <> 'active' then
        raise exception 'Only active variants can be added to a quote.'
          using errcode = '22023';
      end if;

      v_base_price := coalesce(current_variant.price_override, current_product.price);
    else
      if exists (
        select 1
        from public.product_variants pv
        where pv.business_id = p_business_id
          and pv.product_id = v_product_id
      ) then
        raise exception 'Choose a variant for this product.'
          using errcode = '22023';
      end if;
    end if;

    v_unit_price := public.commerce_wholesale_resolve_price(
      p_business_id,
      p_customer_id,
      v_product_id,
      v_quantity,
      v_base_price
    );

    insert into public.commerce_wholesale_quote_items (
      business_id,
      quote_id,
      product_id,
      variant_id,
      product_name_snapshot,
      variant_name_snapshot,
      sku_snapshot,
      unit_price,
      quantity
    )
    values (
      p_business_id,
      new_quote_id,
      v_product_id,
      v_variant_id,
      current_product.name,
      current_variant.name,
      coalesce(current_variant.sku, current_product.sku),
      v_unit_price,
      v_quantity
    );
  end loop;

  select coalesce(sum(line_total), 0), count(*)
  into v_total, v_item_count
  from public.commerce_wholesale_quote_items
  where business_id = p_business_id
    and quote_id = new_quote_id;

  if coalesce(v_item_count, 0) = 0 then
    raise exception 'Add at least one item to the quote.'
      using errcode = '22023';
  end if;

  update public.commerce_wholesale_quotes
  set subtotal = v_total,
      total = v_total
  where id = new_quote_id;

  return new_quote_id;
end;
$$;

create or replace function public.commerce_wholesale_update_quote_status(
  p_quote_id uuid,
  p_status text
)
returns public.commerce_wholesale_quotes
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text := lower(btrim(coalesce(p_status, '')));
  current_quote public.commerce_wholesale_quotes;
  current_item public.commerce_wholesale_quote_items;
  current_product public.products;
  current_variant public.product_variants;
  v_base_price numeric;
  v_current_price numeric;
  v_order public.orders;
  v_items jsonb := '[]'::jsonb;
  v_quote_notes text;
  v_actor_name text;
begin
  if auth.uid() is null then
    raise exception 'Sign in to manage wholesale quotes.'
      using errcode = '28000';
  end if;

  if v_status not in ('presented', 'accepted', 'rejected', 'expired') then
    raise exception 'Choose a valid quote status.'
      using errcode = '22023';
  end if;

  select * into current_quote
  from public.commerce_wholesale_quotes
  where id = p_quote_id
  for update;

  if not found then
    raise exception 'Quote not found in this workspace.'
      using errcode = '22023';
  end if;

  perform public.require_workspace_module(current_quote.business_id, 'wholesale_pricing');

  if not public.has_business_role(current_quote.business_id, array['owner', 'admin', 'manager']) then
    raise exception 'You cannot manage wholesale quotes.'
      using errcode = '42501';
  end if;

  if current_quote.status = 'accepted' then
    raise exception 'An accepted quote cannot be changed.'
      using errcode = '22023';
  end if;

  if v_status = 'accepted' then
    if current_quote.status <> 'presented' then
      raise exception 'Present the quote before accepting it.'
        using errcode = '22023';
    end if;

    if current_quote.valid_until is not null and current_quote.valid_until <= now() then
      update public.commerce_wholesale_quotes
      set status = 'expired',
          updated_by = auth.uid(),
          updated_at = now()
      where id = current_quote.id
      returning * into current_quote;

      raise exception 'This quote has expired. Create a fresh quote.'
        using errcode = '22023';
    end if;

    for current_item in
      select * from public.commerce_wholesale_quote_items
      where quote_id = current_quote.id
      order by created_at, id
    loop
      select * into current_product
      from public.products
      where id = current_item.product_id
        and business_id = current_quote.business_id;

      if not found or current_product.status <> 'active' then
        raise exception 'A quoted product is no longer active. Create a fresh quote.'
          using errcode = '22023';
      end if;

      v_base_price := current_product.price;

      if current_item.variant_id is not null then
        select * into current_variant
        from public.product_variants
        where id = current_item.variant_id
          and business_id = current_quote.business_id
          and product_id = current_item.product_id;

        if not found or current_variant.status <> 'active' then
          raise exception 'A quoted variant is no longer active. Create a fresh quote.'
            using errcode = '22023';
        end if;

        v_base_price := coalesce(current_variant.price_override, current_product.price);
      end if;

      v_current_price := public.commerce_wholesale_resolve_price(
        current_quote.business_id,
        current_quote.customer_id,
        current_item.product_id,
        current_item.quantity,
        v_base_price
      );

      if v_current_price <> current_item.unit_price then
        raise exception 'Quote prices changed before acceptance. Create a fresh quote.'
          using errcode = '22023';
      end if;

      v_items := v_items || jsonb_build_object(
        'product_id', current_item.product_id,
        'variant_id', current_item.variant_id,
        'quantity', current_item.quantity
      );
    end loop;

    v_quote_notes := left(
      concat_ws(E'\n', nullif('Wholesale quote ' || current_quote.quote_number, ''), current_quote.notes),
      2000
    );

    v_order := public.create_order(
      current_quote.business_id,
      current_quote.customer_id,
      null,
      null,
      null,
      v_quote_notes,
      v_items
    );

    update public.order_items oi
    set unit_price = qi.unit_price
    from public.commerce_wholesale_quote_items qi
    where oi.order_id = v_order.id
      and oi.business_id = current_quote.business_id
      and oi.product_id = qi.product_id
      and oi.variant_id is not distinct from qi.variant_id;

    select left(coalesce(raw_user_meta_data ->> 'full_name', 'Team member'), 160)
    into v_actor_name
    from auth.users
    where id = auth.uid();

    insert into public.order_events (
      business_id,
      order_id,
      event_type,
      summary,
      details,
      actor_id,
      actor_name
    )
    values (
      current_quote.business_id,
      v_order.id,
      'updated',
      'Wholesale quote accepted and agreed prices applied.',
      jsonb_build_object(
        'quoteId', current_quote.id,
        'quoteNumber', current_quote.quote_number,
        'orderNumber', v_order.order_number
      ),
      auth.uid(),
      coalesce(v_actor_name, 'Team member')
    );

    update public.commerce_wholesale_quotes
    set status = 'accepted',
        accepted_order_id = v_order.id,
        updated_by = auth.uid(),
        updated_at = now()
    where id = current_quote.id;
  else
    if current_quote.status = 'accepted' then
      raise exception 'An accepted quote cannot be changed.'
        using errcode = '22023';
    end if;

    update public.commerce_wholesale_quotes
    set status = v_status,
        updated_by = auth.uid(),
        updated_at = now()
    where id = current_quote.id;
  end if;

  select * into current_quote
  from public.commerce_wholesale_quotes
  where id = p_quote_id;

  return current_quote;
end;
$$;

create or replace function public.commerce_list_suppliers(p_business_id uuid)
returns table (
  id uuid,
  name text,
  contact_name text,
  email text,
  phone text,
  payment_terms text,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
begin
  perform public.require_workspace_module(p_business_id, 'supplier_orders');

  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role'
     and not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  return query
  select s.id, s.name, s.contact_name, s.email, s.phone, s.payment_terms, s.status, s.created_at
  from public.commerce_suppliers s
  where s.business_id = p_business_id
  order by s.name;
end;
$$;

create or replace function public.commerce_create_supplier(
  p_business_id uuid,
  p_name text,
  p_contact_name text default null,
  p_email text default null,
  p_phone text default null,
  p_payment_terms text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_email text := nullif(btrim(coalesce(p_email, '')), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_supplier_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to manage suppliers.'
      using errcode = '28000';
  end if;

  perform public.require_workspace_module(p_business_id, 'supplier_orders');

  if not public.has_business_role(p_business_id, array['owner', 'admin', 'manager']) then
    raise exception 'You cannot manage suppliers.'
      using errcode = '42501';
  end if;

  if char_length(v_name) not between 1 and 160 then
    raise exception 'Supplier name must be between 1 and 160 characters.'
      using errcode = '22023';
  end if;

  if v_email is not null
     and (char_length(v_email) < 3 or v_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    raise exception 'Enter a valid supplier email address.'
      using errcode = '22023';
  end if;

  if v_phone is not null and char_length(v_phone) not between 7 and 32 then
    raise exception 'Enter a valid supplier phone number.'
      using errcode = '22023';
  end if;

  insert into public.commerce_suppliers (
    business_id,
    name,
    contact_name,
    email,
    phone,
    payment_terms,
    created_by,
    updated_by
  )
  values (
    p_business_id,
    v_name,
    nullif(btrim(coalesce(p_contact_name, '')), ''),
    v_email,
    v_phone,
    nullif(btrim(coalesce(p_payment_terms, '')), ''),
    auth.uid(),
    auth.uid()
  )
  returning id into v_supplier_id;

  return v_supplier_id;
end;
$$;

create or replace function public.commerce_list_purchase_orders(
  p_business_id uuid,
  p_status text default null,
  p_limit integer default 100
)
returns table (
  id uuid,
  po_number text,
  status text,
  supplier_name text,
  currency text,
  total numeric,
  expected_date date,
  item_count bigint,
  quantity_received bigint,
  quantity_ordered bigint,
  created_at timestamptz
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_status text := nullif(lower(btrim(coalesce(p_status, ''))), '');
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 200);
begin
  perform public.require_workspace_module(p_business_id, 'supplier_orders');

  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role'
     and not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  return query
  select
    po.id,
    po.po_number,
    po.status,
    s.name,
    po.currency,
    po.total,
    po.expected_date,
    (select count(*) from public.commerce_purchase_order_items i where i.purchase_order_id = po.id),
    (select coalesce(sum(i.quantity_received), 0) from public.commerce_purchase_order_items i where i.purchase_order_id = po.id),
    (select coalesce(sum(i.quantity_ordered), 0) from public.commerce_purchase_order_items i where i.purchase_order_id = po.id),
    po.created_at
  from public.commerce_purchase_orders po
  join public.commerce_suppliers s on s.business_id = po.business_id and s.id = po.supplier_id
  where po.business_id = p_business_id
    and (v_status is null or po.status = v_status)
  order by po.created_at desc
  limit v_limit;
end;
$$;

create or replace function public.commerce_create_purchase_order(
  p_business_id uuid,
  p_supplier_id uuid,
  p_items jsonb,
  p_expected_date date default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_id uuid := auth.uid();
  current_supplier public.commerce_suppliers;
  current_product public.products;
  current_variant public.product_variants;
  business_currency text;
  normalized_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  new_number text;
  new_po_id uuid;
  item jsonb;
  v_product_id uuid;
  v_variant_id uuid;
  v_quantity integer;
  v_unit_cost numeric;
  v_total numeric;
  v_item_count integer;
begin
  if actor_id is null then
    raise exception 'Sign in to manage purchase orders.'
      using errcode = '28000';
  end if;

  perform public.require_workspace_module(p_business_id, 'supplier_orders');

  if not public.has_business_role(p_business_id, array['owner', 'admin', 'manager']) then
    raise exception 'You cannot manage purchase orders.'
      using errcode = '42501';
  end if;

  select * into current_supplier
  from public.commerce_suppliers
  where id = p_supplier_id
    and business_id = p_business_id
    and status = 'active';

  if not found then
    raise exception 'Choose an active supplier from this workspace.'
      using errcode = '22023';
  end if;

  select currency into business_currency
  from public.businesses
  where id = p_business_id;

  if business_currency is null then
    raise exception 'The business could not be found.'
      using errcode = '42501';
  end if;

  if normalized_notes is not null and char_length(normalized_notes) > 2000 then
    raise exception 'Purchase order notes must be 2000 characters or fewer.'
      using errcode = '22023';
  end if;

  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one item to the purchase order.'
      using errcode = '22023';
  end if;

  insert into public.commerce_purchase_order_counters (business_id, last_number)
  values (p_business_id, 1)
  on conflict (business_id) do update
  set last_number = public.commerce_purchase_order_counters.last_number + 1,
      updated_at = now()
  returning last_number into new_number;

  new_number := 'PO-' || lpad(new_number::text, 5, '0');

  insert into public.commerce_purchase_orders (
    business_id,
    supplier_id,
    po_number,
    status,
    expected_date,
    currency,
    notes,
    created_by,
    updated_by
  )
  values (
    p_business_id,
    p_supplier_id,
    new_number,
    'draft',
    p_expected_date,
    business_currency,
    normalized_notes,
    actor_id,
    actor_id
  )
  returning id into new_po_id;

  for item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (item ->> 'product_id')::uuid;
    v_variant_id := nullif(btrim(item ->> 'variant_id'), '')::uuid;
    v_quantity := (item ->> 'quantity')::integer;
    v_unit_cost := (item ->> 'unit_cost')::numeric;

    if v_quantity is null or v_quantity < 1 or v_quantity > 100000 then
      raise exception 'Purchase order quantity must be between 1 and 100000.'
        using errcode = '22023';
    end if;

    if v_unit_cost is null or v_unit_cost < 0 then
      raise exception 'Enter a valid unit cost.'
        using errcode = '22023';
    end if;

    select * into current_product
    from public.products
    where id = v_product_id
      and business_id = p_business_id;

    if not found then
      raise exception 'The selected product could not be found.'
        using errcode = '22023';
    end if;

    if current_product.status <> 'active' then
      raise exception 'Only active products can be added to a purchase order.'
        using errcode = '22023';
    end if;

    if current_product.currency <> business_currency then
      raise exception 'The product currency does not match this workspace.'
        using errcode = '22023';
    end if;

    if v_variant_id is not null then
      select * into current_variant
      from public.product_variants
      where id = v_variant_id
        and business_id = p_business_id
        and product_id = v_product_id;

      if not found then
        raise exception 'The selected variant could not be found.'
          using errcode = '22023';
      end if;
    else
      if exists (
        select 1
        from public.product_variants pv
        where pv.business_id = p_business_id
          and pv.product_id = v_product_id
      ) then
        raise exception 'Choose a variant for this product.'
          using errcode = '22023';
      end if;
    end if;

    insert into public.commerce_purchase_order_items (
      business_id,
      purchase_order_id,
      product_id,
      variant_id,
      product_name_snapshot,
      variant_name_snapshot,
      sku_snapshot,
      quantity_ordered,
      unit_cost
    )
    values (
      p_business_id,
      new_po_id,
      v_product_id,
      v_variant_id,
      current_product.name,
      current_variant.name,
      coalesce(current_variant.sku, current_product.sku),
      v_quantity,
      v_unit_cost
    );
  end loop;

  select coalesce(sum(line_total), 0), count(*)
  into v_total, v_item_count
  from public.commerce_purchase_order_items
  where business_id = p_business_id
    and purchase_order_id = new_po_id;

  if coalesce(v_item_count, 0) = 0 then
    raise exception 'Add at least one item to the purchase order.'
      using errcode = '22023';
  end if;

  update public.commerce_purchase_orders
  set subtotal = v_total,
      total = v_total
  where id = new_po_id;

  return new_po_id;
end;
$$;

create or replace function public.commerce_update_purchase_order_status(
  p_purchase_order_id uuid,
  p_status text
)
returns public.commerce_purchase_orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text := lower(btrim(coalesce(p_status, '')));
  current_po public.commerce_purchase_orders;
begin
  if auth.uid() is null then
    raise exception 'Sign in to manage purchase orders.'
      using errcode = '28000';
  end if;

  if v_status not in ('sent', 'cancelled') then
    raise exception 'Choose a valid purchase order status.'
      using errcode = '22023';
  end if;

  select * into current_po
  from public.commerce_purchase_orders
  where id = p_purchase_order_id
  for update;

  if not found then
    raise exception 'Purchase order not found in this workspace.'
      using errcode = '22023';
  end if;

  perform public.require_workspace_module(current_po.business_id, 'supplier_orders');

  if not public.has_business_role(current_po.business_id, array['owner', 'admin', 'manager']) then
    raise exception 'You cannot manage purchase orders.'
      using errcode = '42501';
  end if;

  if current_po.status = 'received' then
    raise exception 'A received purchase order cannot be changed.'
      using errcode = '22023';
  end if;

  if v_status = 'sent' and current_po.status <> 'draft' then
    raise exception 'Only draft purchase orders can be sent.'
      using errcode = '22023';
  end if;

  update public.commerce_purchase_orders
  set status = v_status,
      updated_by = auth.uid(),
      updated_at = now()
  where id = current_po.id
  returning * into current_po;

  return current_po;
end;
$$;

create or replace function public.commerce_receive_purchase_order(
  p_purchase_order_id uuid,
  p_items jsonb
)
returns public.commerce_purchase_orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_po public.commerce_purchase_orders;
  current_item public.commerce_purchase_order_items;
  item jsonb;
  v_item_id uuid;
  v_quantity integer;
  v_inventory_item_id uuid;
  v_all_received boolean;
begin
  if auth.uid() is null then
    raise exception 'Sign in to receive purchase orders.'
      using errcode = '28000';
  end if;

  select * into current_po
  from public.commerce_purchase_orders
  where id = p_purchase_order_id
  for update;

  if not found then
    raise exception 'Purchase order not found in this workspace.'
      using errcode = '22023';
  end if;

  perform public.require_workspace_module(current_po.business_id, 'supplier_orders');

  if not public.has_business_role(current_po.business_id, array['owner', 'admin', 'manager']) then
    raise exception 'You cannot receive purchase orders.'
      using errcode = '42501';
  end if;

  if current_po.status not in ('sent', 'partial') then
    raise exception 'Only sent purchase orders can receive stock.'
      using errcode = '22023';
  end if;

  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Choose at least one item to receive.'
      using errcode = '22023';
  end if;

  for item in select * from jsonb_array_elements(p_items)
  loop
    v_item_id := (item ->> 'item_id')::uuid;
    v_quantity := (item ->> 'quantity')::integer;

    if v_quantity is null or v_quantity < 1 then
      raise exception 'Received quantity must be a positive whole number.'
        using errcode = '22023';
    end if;

    select * into current_item
    from public.commerce_purchase_order_items
    where id = v_item_id
      and purchase_order_id = current_po.id
    for update;

    if not found then
      raise exception 'Choose an item from this purchase order.'
        using errcode = '22023';
    end if;

    if current_item.quantity_received + v_quantity > current_item.quantity_ordered then
      raise exception 'Received quantity is greater than the ordered quantity.'
        using errcode = '22023';
    end if;

    select id into v_inventory_item_id
    from public.inventory_items
    where business_id = current_po.business_id
      and product_id = current_item.product_id
      and variant_id is not distinct from current_item.variant_id;

    if v_inventory_item_id is null then
      insert into public.inventory_items (
        business_id,
        product_id,
        variant_id,
        is_tracked
      )
      values (
        current_po.business_id,
        current_item.product_id,
        current_item.variant_id,
        true
      )
      returning id into v_inventory_item_id;
    end if;

    perform public.record_stock_operation(
      v_inventory_item_id,
      'receive',
      v_quantity,
      'Received for purchase order ' || current_po.po_number
    );

    update public.commerce_purchase_order_items
    set quantity_received = quantity_received + v_quantity
    where id = current_item.id;
  end loop;

  select bool_and(quantity_received >= quantity_ordered) into v_all_received
  from public.commerce_purchase_order_items
  where purchase_order_id = current_po.id;

  update public.commerce_purchase_orders
  set status = case when coalesce(v_all_received, false) then 'received' else 'partial' end,
      updated_by = auth.uid(),
      updated_at = now()
  where id = current_po.id
  returning * into current_po;

  return current_po;
end;
$$;

revoke all on function public.commerce_wholesale_resolve_price(uuid, uuid, uuid, integer, numeric) from public, anon;
revoke all on function public.commerce_wholesale_list_price_rules(uuid) from public, anon;
revoke all on function public.commerce_wholesale_upsert_price_rule(uuid, uuid, uuid, integer, numeric, text, text, uuid) from public, anon;
revoke all on function public.commerce_wholesale_list_quotes(uuid, text, integer) from public, anon;
revoke all on function public.commerce_wholesale_create_quote(uuid, uuid, jsonb, text, timestamptz) from public, anon;
revoke all on function public.commerce_wholesale_update_quote_status(uuid, text) from public, anon;
revoke all on function public.commerce_list_suppliers(uuid) from public, anon;
revoke all on function public.commerce_create_supplier(uuid, text, text, text, text, text) from public, anon;
revoke all on function public.commerce_list_purchase_orders(uuid, text, integer) from public, anon;
revoke all on function public.commerce_create_purchase_order(uuid, uuid, jsonb, date, text) from public, anon;
revoke all on function public.commerce_update_purchase_order_status(uuid, text) from public, anon;
revoke all on function public.commerce_receive_purchase_order(uuid, jsonb) from public, anon;

grant execute on function public.commerce_wholesale_resolve_price(uuid, uuid, uuid, integer, numeric) to authenticated, service_role;
grant execute on function public.commerce_wholesale_list_price_rules(uuid) to authenticated, service_role;
grant execute on function public.commerce_wholesale_upsert_price_rule(uuid, uuid, uuid, integer, numeric, text, text, uuid) to authenticated, service_role;
grant execute on function public.commerce_wholesale_list_quotes(uuid, text, integer) to authenticated, service_role;
grant execute on function public.commerce_wholesale_create_quote(uuid, uuid, jsonb, text, timestamptz) to authenticated, service_role;
grant execute on function public.commerce_wholesale_update_quote_status(uuid, text) to authenticated, service_role;
grant execute on function public.commerce_list_suppliers(uuid) to authenticated, service_role;
grant execute on function public.commerce_create_supplier(uuid, text, text, text, text, text) to authenticated, service_role;
grant execute on function public.commerce_list_purchase_orders(uuid, text, integer) to authenticated, service_role;
grant execute on function public.commerce_create_purchase_order(uuid, uuid, jsonb, date, text) to authenticated, service_role;
grant execute on function public.commerce_update_purchase_order_status(uuid, text) to authenticated, service_role;
grant execute on function public.commerce_receive_purchase_order(uuid, jsonb) to authenticated, service_role;
