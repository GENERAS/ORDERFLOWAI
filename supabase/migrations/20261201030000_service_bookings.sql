create table if not exists public.commerce_service_offers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  name text not null,
  service_kind text not null check (
    service_kind in ('salon', 'restaurant', 'hotel', 'car_rental', 'venue', 'consulting', 'repair')
  ),
  description text,
  duration_minutes integer not null check (duration_minutes between 15 and 1440),
  buffer_minutes integer not null default 0 check (buffer_minutes between 0 and 240),
  capacity integer not null default 1 check (capacity between 1 and 10000),
  price numeric(14, 2) not null default 0 check (price >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'active' check (status in ('active', 'paused', 'archived')),
  require_resource boolean not null default false,
  working_hours jsonb not null default '[]'::jsonb check (jsonb_typeof(working_hours) = 'array'),
  advance_booking_minutes integer not null default 60 check (advance_booking_minutes between 0 and 10080),
  max_booking_days integer not null default 60 check (max_booking_days between 1 and 365),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commerce_service_offers_product_key unique (product_id)
);

create table if not exists public.commerce_booking_resources (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  offer_id uuid references public.commerce_service_offers(id) on delete cascade,
  name text not null,
  resource_kind text not null check (
    resource_kind in ('chair', 'room', 'table', 'vehicle', 'venue', 'technician', 'other')
  ),
  status text not null default 'available' check (status in ('available', 'maintenance', 'archived')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index commerce_booking_resources_name_key
on public.commerce_booking_resources (business_id, offer_id, upper(btrim(name)));

create table if not exists public.commerce_bookings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  offer_id uuid not null references public.commerce_service_offers(id) on delete restrict,
  order_id uuid references public.orders(id) on delete set null,
  customer_id uuid not null references public.customers(id) on delete restrict,
  resource_id uuid references public.commerce_booking_resources(id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  party_size integer not null default 1 check (party_size between 1 and 10000),
  status text not null default 'confirmed' check (
    status in ('pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show')
  ),
  source text not null default 'dashboard' check (
    source in ('dashboard', 'storefront', 'whatsapp', 'ai_assistant')
  ),
  notes text,
  confirmation_code text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commerce_bookings_customer_fk
    foreign key (business_id, customer_id) references public.customers(business_id, id) on delete restrict,
  constraint commerce_bookings_confirmation_key unique (business_id, confirmation_code),
  constraint commerce_bookings_time_check check (ends_at > starts_at),
  constraint commerce_bookings_notes_check check (notes is null or char_length(notes) <= 2000)
);

create table if not exists public.commerce_booking_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  booking_id uuid not null references public.commerce_bookings(id) on delete cascade,
  event_type text not null,
  summary text not null,
  details jsonb not null default '{}'::jsonb,
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text not null default 'Team member',
  created_at timestamptz not null default now()
);

create index commerce_service_offers_business_idx
on public.commerce_service_offers (business_id, status, service_kind);

create index commerce_booking_resources_offer_idx
on public.commerce_booking_resources (business_id, offer_id, status);

create index commerce_bookings_schedule_idx
on public.commerce_bookings (business_id, starts_at, status);

create index commerce_bookings_order_idx
on public.commerce_bookings (business_id, order_id);

create index commerce_booking_events_booking_idx
on public.commerce_booking_events (business_id, booking_id, created_at);

alter table public.commerce_service_offers enable row level security;
alter table public.commerce_booking_resources enable row level security;
alter table public.commerce_bookings enable row level security;
alter table public.commerce_booking_events enable row level security;

revoke all on public.commerce_service_offers from anon, authenticated;
revoke all on public.commerce_booking_resources from anon, authenticated;
revoke all on public.commerce_bookings from anon, authenticated;
revoke all on public.commerce_booking_events from anon, authenticated;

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
declare
  v_actor uuid := auth.uid();
  v_currency text;
  v_product_id uuid;
  v_offer_id uuid;
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_hours jsonb := coalesce(p_working_hours, '[]'::jsonb);
begin
  if v_actor is null then
    raise exception 'Sign in to manage services.'
      using errcode = '28000';
  end if;

  if not public.has_business_role(
    p_business_id,
    array['owner', 'admin', 'manager']
  ) then
    raise exception 'You cannot manage services for this workspace.'
      using errcode = '42501';
  end if;

  if v_name is null or char_length(v_name) > 200 then
    raise exception 'Enter a service name.'
      using errcode = '22023';
  end if;

  select b.currency into v_currency
  from public.businesses b
  where b.id = p_business_id;

  if v_currency is null then
    raise exception 'The workspace currency is not configured.'
      using errcode = '22023';
  end if;

  if jsonb_typeof(v_hours) <> 'array' then
    raise exception 'Working hours must be a list.'
      using errcode = '22023';
  end if;

  insert into public.products (
    business_id,
    name,
    description,
    status,
    price,
    currency
  )
  values (
    p_business_id,
    v_name,
    nullif(btrim(coalesce(p_description, '')), ''),
    'active',
    greatest(coalesce(p_price, 0), 0),
    v_currency
  )
  returning id into v_product_id;

  insert into public.commerce_service_offers (
    business_id,
    product_id,
    name,
    service_kind,
    description,
    duration_minutes,
    buffer_minutes,
    capacity,
    price,
    currency,
    require_resource,
    working_hours,
    advance_booking_minutes,
    max_booking_days
  )
  values (
    p_business_id,
    v_product_id,
    v_name,
    lower(btrim(p_service_kind)),
    nullif(btrim(coalesce(p_description, '')), ''),
    greatest(coalesce(p_duration_minutes, 60), 15),
    greatest(coalesce(p_buffer_minutes, 0), 0),
    greatest(coalesce(p_capacity, 1), 1),
    greatest(coalesce(p_price, 0), 0),
    v_currency,
    coalesce(p_require_resource, false),
    v_hours,
    greatest(coalesce(p_advance_booking_minutes, 60), 0),
    greatest(coalesce(p_max_booking_days, 60), 1)
  )
  returning id into v_offer_id;

  return v_offer_id;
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
declare
  v_actor uuid := auth.uid();
  v_resource_id uuid;
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
begin
  if v_actor is null then
    raise exception 'Sign in to manage services.'
      using errcode = '28000';
  end if;

  if not public.has_business_role(p_business_id, array['owner', 'admin', 'manager']) then
    raise exception 'You cannot manage service resources.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.commerce_service_offers
    where id = p_offer_id and business_id = p_business_id
  ) then
    raise exception 'Choose a service from this workspace.'
      using errcode = '22023';
  end if;

  if v_name is null or char_length(v_name) > 120 then
    raise exception 'Enter a resource name.'
      using errcode = '22023';
  end if;

  insert into public.commerce_booking_resources (
    business_id,
    offer_id,
    name,
    resource_kind,
    metadata
  )
  values (
    p_business_id,
    p_offer_id,
    v_name,
    lower(btrim(coalesce(p_resource_kind, 'other'))),
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning id into v_resource_id;

  return v_resource_id;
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
  if auth.uid() is null then
    raise exception 'Sign in to view services.'
      using errcode = '28000';
  end if;

  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  return query
  select
    o.id,
    o.name,
    o.service_kind,
    o.description,
    o.duration_minutes,
    o.buffer_minutes,
    o.capacity,
    o.price,
    o.currency,
    o.status,
    o.require_resource,
    o.working_hours,
    o.advance_booking_minutes,
    o.max_booking_days,
    o.product_id
  from public.commerce_service_offers o
  where o.business_id = p_business_id
  order by o.name;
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
  v_offer public.commerce_service_offers;
  v_start_time text;
  v_end_time text;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_duration interval;
  v_slot timestamptz;
  v_slot_end timestamptz;
  v_active_count integer;
  v_capacity integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in to view availability.'
      using errcode = '28000';
  end if;

  select * into v_offer
  from public.commerce_service_offers
  where id = p_offer_id and status = 'active';

  if not found then
    raise exception 'The service is not available.'
      using errcode = '22023';
  end if;

  if not public.is_business_member(v_offer.business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  select wh ->> 'start', wh ->> 'end'
  into v_start_time, v_end_time
  from jsonb_array_elements(v_offer.working_hours) as wh
  where (wh ->> 'day')::integer = extract(dow from p_date)::integer
  limit 1;

  if v_start_time is null or v_end_time is null then
    return;
  end if;

  v_day_start := (p_date::timestamp + v_start_time::time)::timestamptz;
  v_day_end := (p_date::timestamp + v_end_time::time)::timestamptz;
  v_duration := (v_offer.duration_minutes + v_offer.buffer_minutes) * interval '1 minute';

  if v_offer.require_resource then
    select count(*) into v_capacity
    from public.commerce_booking_resources r
    where r.offer_id = v_offer.id and r.status = 'available';
  else
    v_capacity := v_offer.capacity;
  end if;

  for v_slot in
    select generate_series(v_day_start, v_day_end - (v_offer.duration_minutes * interval '1 minute'), interval '30 minutes')
  loop
    v_slot_end := v_slot + (v_offer.duration_minutes * interval '1 minute');
    if v_slot < now() + (v_offer.advance_booking_minutes * interval '1 minute') then
      slot := v_slot;
      available := false;
      return next;
      continue;
    end if;

    select count(*) into v_active_count
    from public.commerce_bookings b
    where b.offer_id = v_offer.id
      and b.status not in ('cancelled', 'no_show')
      and tstzrange(b.starts_at, b.ends_at + (v_offer.buffer_minutes * interval '1 minute'), '[)')
        && tstzrange(v_slot, v_slot_end, '[)');

    slot := v_slot;
    available := v_active_count < v_capacity;
    return next;
  end loop;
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
  v_actor uuid := auth.uid();
  v_offer public.commerce_service_offers;
  v_customer public.customers;
  v_resource_id uuid;
  v_resource_name text;
  v_order public.orders;
  v_booking public.commerce_bookings;
  v_ends_at timestamptz;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_source text := lower(btrim(coalesce(p_source, 'dashboard')));
  v_confirmation text;
  v_active_count integer;
  v_capacity integer;
  v_actor_name text := 'Team member';
  v_settings record;
begin
  if v_actor is null then
    raise exception 'Sign in to manage bookings.'
      using errcode = '28000';
  end if;

  select * into v_offer
  from public.commerce_service_offers
  where id = p_offer_id and status = 'active';

  if not found then
    raise exception 'The service is not available.'
      using errcode = '22023';
  end if;

  if not public.has_business_role(
    v_offer.business_id,
    array['owner', 'admin', 'manager', 'staff']
  ) then
    raise exception 'You cannot create bookings for this workspace.'
      using errcode = '42501';
  end if;

  select * into v_customer
  from public.customers
  where id = p_customer_id and business_id = v_offer.business_id;

  if not found then
    raise exception 'Choose a customer from this workspace.'
      using errcode = '22023';
  end if;

  select coalesce(nullif(btrim(p.full_name), ''), 'Team member')
  into v_actor_name
  from public.profiles p
  where p.id = v_actor;

  if v_source not in ('dashboard', 'storefront', 'whatsapp', 'ai_assistant') then
    raise exception 'The booking source is not supported.'
      using errcode = '22023';
  end if;

  if coalesce(p_party_size, 0) < 1 or p_party_size > v_offer.capacity then
    raise exception 'The party size is not valid for this service.'
      using errcode = '22023';
  end if;

  if p_starts_at is null
    or p_starts_at < now() + (v_offer.advance_booking_minutes * interval '1 minute')
    or p_starts_at > now() + (v_offer.max_booking_days * interval '1 day') then
    raise exception 'Choose a start time within the service booking window.'
      using errcode = '22023';
  end if;

  v_ends_at := p_starts_at + (v_offer.duration_minutes * interval '1 minute');

  perform pg_advisory_xact_lock(
    hashtext(v_offer.business_id::text),
    hashtext(v_offer.id::text)
  );

  if p_resource_id is not null then
    select id, name into v_resource_id, v_resource_name
    from public.commerce_booking_resources
    where id = p_resource_id
      and business_id = v_offer.business_id
      and offer_id = v_offer.id
      and status = 'available';

    if not found then
      raise exception 'Choose an available resource for this service.'
        using errcode = '22023';
    end if;

    if exists (
      select 1
      from public.commerce_bookings b
      where b.resource_id = v_resource_id
        and b.status not in ('cancelled', 'no_show')
        and tstzrange(b.starts_at, b.ends_at + (v_offer.buffer_minutes * interval '1 minute'), '[)')
          && tstzrange(p_starts_at, v_ends_at, '[)')
    ) then
      raise exception 'That resource is already booked for the selected time.'
        using errcode = '23514';
    end if;
  elsif v_offer.require_resource then
    select r.id, r.name into v_resource_id, v_resource_name
    from public.commerce_booking_resources r
    where r.offer_id = v_offer.id
      and r.business_id = v_offer.business_id
      and r.status = 'available'
      and not exists (
        select 1
        from public.commerce_bookings b
        where b.resource_id = r.id
          and b.status not in ('cancelled', 'no_show')
          and tstzrange(b.starts_at, b.ends_at + (v_offer.buffer_minutes * interval '1 minute'), '[)')
            && tstzrange(p_starts_at, v_ends_at, '[)')
      )
    order by r.name
    limit 1;

    if not found then
      raise exception 'No resource is available for the selected time.'
        using errcode = '23514';
    end if;
  else
    if v_offer.require_resource then
      select count(*) into v_capacity
      from public.commerce_booking_resources r
      where r.offer_id = v_offer.id and r.status = 'available';
    else
      v_capacity := v_offer.capacity;
    end if;

    select count(*) into v_active_count
    from public.commerce_bookings b
    where b.offer_id = v_offer.id
      and b.resource_id is null
      and b.status not in ('cancelled', 'no_show')
      and tstzrange(b.starts_at, b.ends_at + (v_offer.buffer_minutes * interval '1 minute'), '[)')
        && tstzrange(p_starts_at, v_ends_at, '[)');

    if v_active_count >= v_capacity then
      raise exception 'The service is fully booked for the selected time.'
        using errcode = '23514';
    end if;
  end if;

  v_order := public.create_order(
    v_offer.business_id,
    p_customer_id,
    null,
    null,
    null,
    coalesce(v_notes, 'Service booking: ' || v_offer.name),
    jsonb_build_array(
      jsonb_build_object('product_id', v_offer.product_id, 'quantity', 1)
    )
  );

  v_confirmation := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  insert into public.commerce_bookings (
    business_id,
    offer_id,
    order_id,
    customer_id,
    resource_id,
    starts_at,
    ends_at,
    party_size,
    status,
    source,
    notes,
    confirmation_code,
    metadata,
    created_by
  )
  values (
    v_offer.business_id,
    v_offer.id,
    v_order.id,
    p_customer_id,
    v_resource_id,
    p_starts_at,
    v_ends_at,
    p_party_size,
    'confirmed',
    v_source,
    v_notes,
    v_confirmation,
    jsonb_build_object(
      'serviceKind', v_offer.service_kind,
      'durationMinutes', v_offer.duration_minutes,
      'resourceName', v_resource_name
    ),
    v_actor
  )
  returning * into v_booking;

  insert into public.commerce_booking_events (
    business_id,
    booking_id,
    event_type,
    summary,
    details,
    actor_id,
    actor_name
  )
  values (
    v_offer.business_id,
    v_booking.id,
    'created',
    'Booking ' || v_confirmation || ' confirmed for ' || v_offer.name || '.',
    jsonb_build_object('orderId', v_order.id, 'startsAt', p_starts_at),
    v_actor,
    coalesce(v_actor_name, 'Team member')
  );

  select * into v_settings
  from public.whatsapp_commerce_get_settings(v_offer.business_id);

  if coalesce(v_settings.notify_on_order, false)
    and nullif(btrim(coalesce(v_settings.notification_email, '')), '') is not null then
    insert into public.whatsapp_commerce_notifications (
      business_id,
      order_id,
      channel,
      event_type,
      recipient,
      subject,
      body,
      idempotency_key,
      metadata
    )
    values (
      v_offer.business_id,
      v_order.id,
      'email',
      'booking_created',
      btrim(v_settings.notification_email),
      'Booking confirmed: ' || v_offer.name,
      'Confirmation ' || v_confirmation || ' for ' || v_customer.full_name || '.',
      'booking-created-email:' || v_booking.id::text,
      jsonb_build_object('bookingId', v_booking.id, 'orderId', v_order.id)
    )
    on conflict (idempotency_key) do nothing;
  end if;

  return v_booking;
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
  v_actor uuid := auth.uid();
  v_booking public.commerce_bookings;
  v_offer_name text;
  v_order_status text;
  v_actor_name text := 'Team member';
  v_status text := lower(btrim(coalesce(p_status, '')));
begin
  if v_actor is null then
    raise exception 'Sign in to manage bookings.'
      using errcode = '28000';
  end if;

  select * into v_booking
  from public.commerce_bookings
  where id = p_booking_id;

  if not found then
    raise exception 'The booking could not be found.'
      using errcode = '22023';
  end if;

  if not public.has_business_role(
    v_booking.business_id,
    array['owner', 'admin', 'manager', 'staff']
  ) then
    raise exception 'You cannot update bookings for this workspace.'
      using errcode = '42501';
  end if;

  if v_status not in ('pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show') then
    raise exception 'The booking status is not supported.'
      using errcode = '22023';
  end if;

  if v_booking.status = v_status then
    return v_booking;
  end if;

  v_order_status := case v_status
    when 'confirmed' then 'confirmed'
    when 'checked_in' then 'processing'
    when 'completed' then 'completed'
    when 'cancelled' then 'cancelled'
    when 'no_show' then 'cancelled'
    else 'awaiting_confirmation'
  end;

  select o.name into v_offer_name
  from public.commerce_service_offers o
  where o.id = v_booking.offer_id;

  select coalesce(nullif(btrim(p.full_name), ''), 'Team member')
  into v_actor_name
  from public.profiles p
  where p.id = v_actor;

  update public.commerce_bookings b
  set status = v_status,
      updated_at = now()
  where b.id = v_booking.id
  returning * into v_booking;

  if v_booking.order_id is not null then
    update public.orders
    set status = v_order_status,
        cancellation_reason = case when v_status in ('cancelled', 'no_show') then nullif(btrim(coalesce(p_reason, 'Booking ' || v_status)), '') else cancellation_reason end,
        completed_at = case when v_status = 'completed' then now() else completed_at end,
        cancelled_at = case when v_status in ('cancelled', 'no_show') then now() else cancelled_at end,
        updated_at = now()
    where id = v_booking.order_id;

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
      v_booking.business_id,
      v_booking.order_id,
      'status_changed',
      'Booking ' || v_booking.confirmation_code || ' changed to ' || v_status || '.',
      jsonb_build_object('bookingId', v_booking.id, 'status', v_status, 'reason', p_reason),
      v_actor,
      coalesce(v_actor_name, 'Team member')
    );
  end if;

  insert into public.commerce_booking_events (
    business_id,
    booking_id,
    event_type,
    summary,
    details,
    actor_id,
    actor_name
  )
  values (
    v_booking.business_id,
    v_booking.id,
    'status_changed',
    'Booking changed to ' || v_status || '.',
    jsonb_build_object('status', v_status, 'reason', p_reason),
    v_actor,
    coalesce(v_actor_name, 'Team member')
  );

  return v_booking;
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
  if auth.uid() is null then
    raise exception 'Sign in to view bookings.'
      using errcode = '28000';
  end if;

  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  return query
  select
    b.id,
    b.confirmation_code,
    b.status,
    b.starts_at,
    b.ends_at,
    b.party_size,
    b.source,
    b.notes,
    b.customer_id,
    c.full_name,
    c.phone,
    b.offer_id,
    o.name,
    o.service_kind,
    b.resource_id,
    r.name,
    b.order_id,
    ord.order_number
  from public.commerce_bookings b
  join public.customers c on c.id = b.customer_id
  join public.commerce_service_offers o on o.id = b.offer_id
  left join public.commerce_booking_resources r on r.id = b.resource_id
  left join public.orders ord on ord.id = b.order_id
  where b.business_id = p_business_id
    and (p_from is null or b.starts_at >= p_from)
    and (p_to is null or b.starts_at < p_to)
  order by b.starts_at
  limit least(greatest(coalesce(p_limit, 100), 1), 250);
end;
$$;

revoke all on function public.commerce_create_service_offer(uuid, text, text, text, integer, integer, integer, numeric, boolean, jsonb, integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.commerce_create_booking_resource(uuid, uuid, text, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.commerce_list_service_offers(uuid) from public, anon, authenticated, service_role;
revoke all on function public.commerce_available_slots(uuid, date) from public, anon, authenticated, service_role;
revoke all on function public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.commerce_update_booking_status(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.commerce_list_bookings(uuid, timestamptz, timestamptz, integer) from public, anon, authenticated, service_role;

grant execute on function public.commerce_create_service_offer(uuid, text, text, text, integer, integer, integer, numeric, boolean, jsonb, integer, integer) to authenticated, service_role;
grant execute on function public.commerce_create_booking_resource(uuid, uuid, text, text, jsonb) to authenticated, service_role;
grant execute on function public.commerce_list_service_offers(uuid) to authenticated, service_role;
grant execute on function public.commerce_available_slots(uuid, date) to authenticated, service_role;
grant execute on function public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text) to authenticated, service_role;
grant execute on function public.commerce_update_booking_status(uuid, text, text) to authenticated, service_role;
grant execute on function public.commerce_list_bookings(uuid, timestamptz, timestamptz, integer) to authenticated, service_role;
