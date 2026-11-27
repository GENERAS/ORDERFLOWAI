alter table public.whatsapp_commerce_sessions
  drop constraint if exists whatsapp_commerce_sessions_state_check;

alter table public.whatsapp_commerce_sessions
  add constraint whatsapp_commerce_sessions_state_check check (
    state in (
      'browsing', 'selecting_variant', 'collecting_name', 'collecting_delivery',
      'reviewing', 'awaiting_payment_method', 'payment_requested', 'handoff',
      'booking_selecting_service', 'booking_selecting_date',
      'booking_selecting_slot', 'booking_reviewing'
    )
  );

alter table public.commerce_bookings
  add column if not exists idempotency_key text;

create unique index if not exists commerce_bookings_idempotency_key_key
  on public.commerce_bookings (business_id, idempotency_key)
  where idempotency_key is not null;

create or replace function public.create_order(
  p_business_id uuid,
  p_customer_id uuid default null,
  p_guest_name text default null,
  p_guest_phone text default null,
  p_guest_email text default null,
  p_notes text default null,
  p_items jsonb default '[]'::jsonb
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_id uuid := auth.uid();
  v_is_service_role boolean := coalesce(auth.jwt() ->> 'role', '') = 'service_role';
  actor_name text;
  current_customer public.customers;
  customer_name text;
  customer_phone text;
  customer_email text;
  business_currency text;
  normalized_notes text := nullif(btrim(p_notes), '');
  created_order public.orders;
  item jsonb;
  item_count integer;
  new_number text;
begin
  if actor_id is null and not v_is_service_role then
    raise exception 'Sign in to manage orders.'
      using errcode = '28000';
  end if;

  if actor_id is not null
     and not public.has_business_role(
       p_business_id,
       array['owner', 'admin', 'manager', 'staff']
     ) then
    raise exception 'You do not have permission to manage orders.'
      using errcode = '42501';
  end if;

  select b.currency into business_currency
  from public.businesses b
  where b.id = p_business_id;

  if business_currency is null then
    raise exception 'The business could not be found.'
      using errcode = '42501';
  end if;

  if p_customer_id is not null then
    select * into current_customer
    from public.customers
    where id = p_customer_id
      and business_id = p_business_id;

    if not found then
      raise exception 'Choose a customer from this workspace.'
        using errcode = '22023';
    end if;

    customer_name := current_customer.full_name;
    customer_phone := current_customer.phone;
    customer_email := current_customer.email;
  else
    customer_name := nullif(btrim(p_guest_name), '');
    customer_phone := nullif(btrim(p_guest_phone), '');
    customer_email := nullif(btrim(p_guest_email), '');

    if customer_name is null
       or char_length(customer_name) not between 1 and 160 then
      raise exception 'Choose a customer or enter the walk-in customer name.'
        using errcode = '22023';
    end if;

    if customer_phone is not null
       and char_length(customer_phone) not between 7 and 32 then
      raise exception 'Enter a valid walk-in customer phone number.'
        using errcode = '22023';
    end if;

    if customer_email is not null
       and (
         char_length(customer_email) not between 3 and 254
         or position('@' in customer_email) <= 1
       ) then
      raise exception 'Enter a valid walk-in customer email address.'
        using errcode = '22023';
    end if;
  end if;

  if normalized_notes is not null and char_length(normalized_notes) > 2000 then
    raise exception 'Order notes must be 2000 characters or fewer.'
      using errcode = '22023';
  end if;

  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one item to the order.'
      using errcode = '22023';
  end if;

  for item in select * from jsonb_array_elements(p_items)
  loop
    if nullif(btrim(item ->> 'unit_price'), '') is not null
       or nullif(btrim(item ->> 'unitPrice'), '') is not null
       or nullif(btrim(item ->> 'line_total'), '') is not null then
      raise exception 'Order prices are calculated by the server and cannot be supplied by the client.'
        using errcode = '22023';
    end if;
  end loop;

  new_number := public.next_order_number(p_business_id);

  insert into public.orders (
    business_id,
    order_number,
    customer_id,
    customer_name_snapshot,
    customer_phone_snapshot,
    customer_email_snapshot,
    currency,
    notes,
    created_by,
    updated_by
  )
  values (
    p_business_id,
    new_number,
    p_customer_id,
    customer_name,
    customer_phone,
    customer_email,
    business_currency,
    normalized_notes,
    actor_id,
    actor_id
  )
  returning * into created_order;

  for item in select * from jsonb_array_elements(p_items)
  loop
    perform public.create_order_item_record(
      p_business_id,
      created_order.id,
      (item ->> 'product_id')::uuid,
      nullif(btrim(item ->> 'variant_id'), '')::uuid,
      (item ->> 'quantity')::integer
    );
  end loop;

  select * into created_order
  from public.orders
  where id = created_order.id;

  select count(*) into item_count
  from public.order_items
  where business_id = p_business_id
    and order_id = created_order.id;

  select coalesce(nullif(btrim(p.full_name), ''), 'Team member')
  into actor_name
  from public.profiles p
  where p.id = actor_id;

  actor_name := coalesce(actor_name, 'System');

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
    p_business_id,
    created_order.id,
    'created',
    'Order created with ' || item_count::text || ' item'
      || case when item_count = 1 then '' else 's' end || '.',
    jsonb_build_object(
      'itemCount', item_count,
      'total', created_order.total,
      'currency', created_order.currency,
      'customerType', case when p_customer_id is null then 'guest' else 'customer' end
    ),
    actor_id,
    actor_name
  );

  return created_order;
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
declare
  v_is_service_role boolean := coalesce(auth.jwt() ->> 'role', '') = 'service_role';
begin
  if auth.uid() is null and not v_is_service_role then
    raise exception 'Sign in to view services.'
      using errcode = '28000';
  end if;

  if auth.uid() is not null and not public.is_business_member(p_business_id) then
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
  v_is_service_role boolean := coalesce(auth.jwt() ->> 'role', '') = 'service_role';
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
  if auth.uid() is null and not v_is_service_role then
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

  if auth.uid() is not null and not public.is_business_member(v_offer.business_id) then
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
  p_source text default 'dashboard',
  p_idempotency_key text default null
)
returns public.commerce_bookings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_is_service_role boolean := coalesce(auth.jwt() ->> 'role', '') = 'service_role';
  v_offer public.commerce_service_offers;
  v_customer public.customers;
  v_resource_id uuid;
  v_resource_name text;
  v_order public.orders;
  v_booking public.commerce_bookings;
  v_ends_at timestamptz;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_source text := lower(btrim(coalesce(p_source, 'dashboard')));
  v_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_confirmation text;
  v_active_count integer;
  v_capacity integer;
  v_actor_name text := 'System';
  v_settings record;
begin
  if v_actor is null and not v_is_service_role then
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

  if v_actor is not null
     and not public.has_business_role(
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

  if v_source not in ('dashboard', 'storefront', 'whatsapp', 'ai_assistant') then
    raise exception 'The booking source is not supported.'
      using errcode = '22023';
  end if;

  if v_key is not null and char_length(v_key) > 128 then
    raise exception 'The booking request could not be completed.'
      using errcode = '22023';
  end if;

  if v_key is not null then
    perform pg_advisory_xact_lock(
      hashtextextended(v_offer.business_id::text || ':self-service-booking:' || v_key, 0)
    );

    select b.* into v_booking
    from public.commerce_bookings b
    where b.business_id = v_offer.business_id
      and b.idempotency_key = v_key;

    if found then
      return v_booking;
    end if;
  end if;

  if v_actor is not null then
    select coalesce(nullif(btrim(p.full_name), ''), 'Team member')
    into v_actor_name
    from public.profiles p
    where p.id = v_actor;
  else
    v_actor_name := case v_source
      when 'whatsapp' then 'WhatsApp assistant'
      when 'ai_assistant' then 'AI assistant'
      else 'System'
    end;
  end if;

  v_actor_name := coalesce(v_actor_name, 'Team member');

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
    v_capacity := v_offer.capacity;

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
    idempotency_key,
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
    v_key,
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
    v_actor_name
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

create or replace function public.self_service_booking_can_access(p_business_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') = 'service_role' then
    return true;
  end if;

  return auth.uid() is not null
    and public.has_business_role(
      p_business_id,
      array['owner', 'admin', 'manager', 'staff']
    );
end;
$$;

create or replace function public.self_service_booking_is_confirmation(p_text text)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_text text := lower(
    regexp_replace(coalesce(p_text, ''), '[^a-z0-9 ]', ' ', 'g')
  );
begin
  v_text := btrim(regexp_replace(v_text, '\s+', ' ', 'g'));

  if v_text = '' or char_length(v_text) > 500 then
    return false;
  end if;

  if v_text ~ '(^| )(no|not|dont|don t|never|cancel|stop|hold|wait|maybe|perhaps|probably|possibly|might|unsure|unclear|deliberate|thinking|later|ask me again|tell me more|more info|more information|interested|considering)( |$)' then
    return false;
  end if;

  if v_text ~ '(^| )(confirm|confirmed|place|submit|proceed|order it|buy it|go ahead|yes|yeah|yep|sure|ok|okay|do it|approved|yego|ndiyo|sawa|emeza|thibitisha|oui|d accord)( |$)' then
    return true;
  end if;

  return false;
end;
$$;

create or replace function public.self_service_resolve_booking_customer(
  p_business_id uuid,
  p_conversation_id uuid default null,
  p_customer_id uuid default null,
  p_phone text default null
)
returns jsonb
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_customer public.customers;
  v_conversation public.communication_conversations;
  v_business public.businesses;
  v_phone_digits text;
  v_customer_ref uuid;
begin
  if not public.self_service_booking_can_access(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  perform public.require_workspace_module(p_business_id, 'bookings');

  select * into v_business from public.businesses where id = p_business_id;
  if not found then
    raise exception 'The business could not be found.'
      using errcode = '42501';
  end if;

  if p_customer_id is not null then
    select * into v_customer
    from public.customers
    where id = p_customer_id and business_id = p_business_id;
  elsif p_conversation_id is not null then
    select * into v_conversation
    from public.communication_conversations
    where id = p_conversation_id and business_id = p_business_id;

    if found then
      v_customer_ref := v_conversation.customer_id;

      if v_customer_ref is not null then
        select * into v_customer
        from public.customers
        where id = v_customer_ref and business_id = p_business_id;
      else
        v_phone_digits := public.normalize_customer_phone_digits(
          v_conversation.external_customer_id,
          v_business.country
        );

        if v_phone_digits is not null then
          select * into v_customer
          from public.customers
          where business_id = p_business_id
            and phone_normalized = v_phone_digits
          order by created_at
          limit 1;
        end if;
      end if;
    end if;
  else
    v_phone_digits := public.normalize_customer_phone_digits(p_phone, v_business.country);

    if v_phone_digits is not null then
      select * into v_customer
      from public.customers
      where business_id = p_business_id
        and phone_normalized = v_phone_digits
      order by created_at
      limit 1;
    end if;
  end if;

  if not found then
    raise exception 'No existing customer was found for this booking.'
      using errcode = '22023';
  end if;

  return jsonb_build_object(
    'found', true,
    'customerId', v_customer.id,
    'name', v_customer.full_name,
    'phone', v_customer.phone,
    'email', v_customer.email
  );
end;
$$;

create or replace function public.self_service_list_booking_services(p_business_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_services jsonb;
begin
  if not public.self_service_booking_can_access(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  perform public.require_workspace_module(p_business_id, 'bookings');

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'name', s.name,
        'description', s.description,
        'serviceKind', s.service_kind,
        'durationMinutes', s.duration_minutes,
        'price', s.price,
        'currency', s.currency
      )
      order by s.name
    ),
    '[]'::jsonb
  )
  into v_services
  from public.commerce_list_service_offers(p_business_id) s
  where s.status = 'active';

  return jsonb_build_object('found', true, 'services', v_services);
end;
$$;

create or replace function public.self_service_check_booking_availability(
  p_business_id uuid,
  p_offer_id uuid,
  p_date date
)
returns jsonb
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_offer public.commerce_service_offers;
  v_slots jsonb;
begin
  if not public.self_service_booking_can_access(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  perform public.require_workspace_module(p_business_id, 'bookings');

  select * into v_offer
  from public.commerce_service_offers
  where id = p_offer_id
    and business_id = p_business_id
    and status = 'active';

  if not found then
    raise exception 'The service is not available.'
      using errcode = '22023';
  end if;

  if p_date is null
     or p_date < current_date
     or p_date > current_date + v_offer.max_booking_days then
    raise exception 'Choose a date within the service booking window.'
      using errcode = '22023';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'startsAt', to_char(a.slot at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'available', a.available
      )
      order by a.slot
    ) filter (where a.slot is not null),
    '[]'::jsonb
  )
  into v_slots
  from public.commerce_available_slots(p_offer_id, p_date) a;

  return jsonb_build_object(
    'found', true,
    'offerId', p_offer_id,
    'date', p_date,
    'slots', v_slots
  );
end;
$$;

create or replace function public.self_service_create_booking(
  p_business_id uuid,
  p_offer_id uuid,
  p_customer_id uuid,
  p_starts_at timestamptz,
  p_confirmation_text text,
  p_party_size integer default 1,
  p_notes text default null,
  p_source text default 'ai_assistant',
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_source text := lower(btrim(coalesce(p_source, 'ai_assistant')));
  v_customer public.customers;
  v_booking public.commerce_bookings;
  v_order public.orders;
begin
  if not public.self_service_booking_can_access(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  perform public.require_workspace_module(p_business_id, 'bookings');

  if v_source not in ('whatsapp', 'ai_assistant') then
    raise exception 'The booking source is not supported.'
      using errcode = '22023';
  end if;

  if not public.self_service_booking_is_confirmation(p_confirmation_text) then
    raise exception 'An explicit confirmation is required before booking.'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.commerce_service_offers o
    where o.id = p_offer_id
      and o.business_id = p_business_id
      and o.status = 'active'
  ) then
    raise exception 'The service is not available.'
      using errcode = '22023';
  end if;

  select * into v_customer
  from public.customers
  where id = p_customer_id and business_id = p_business_id;

  if not found then
    raise exception 'Choose an existing customer from this workspace.'
      using errcode = '22023';
  end if;

  v_booking := public.commerce_create_service_booking(
    p_offer_id,
    p_customer_id,
    p_starts_at,
    p_party_size,
    null,
    p_notes,
    v_source,
    p_idempotency_key
  );

  select * into v_order
  from public.orders
  where id = v_booking.order_id;

  return jsonb_build_object(
    'accepted', true,
    'booking', jsonb_build_object(
      'id', v_booking.id,
      'offerId', v_booking.offer_id,
      'confirmationCode', v_booking.confirmation_code,
      'startsAt', v_booking.starts_at,
      'endsAt', v_booking.ends_at,
      'status', v_booking.status,
      'source', v_booking.source
    ),
    'order', jsonb_build_object(
      'id', v_order.id,
      'orderNumber', v_order.order_number,
      'total', v_order.total,
      'currency', v_order.currency,
      'status', v_order.status
    )
  );
end;
$$;

drop function if exists public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text);
revoke all on function public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text, text) from public;
revoke all on function public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text, text) from anon, authenticated;
grant execute on function public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text, text) to authenticated, service_role;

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

  return public.commerce_create_service_booking(
    p_offer_id,
    p_customer_id,
    p_starts_at,
    p_party_size,
    p_resource_id,
    p_notes,
    p_source,
    null
  );
end;
$$;

revoke all on function public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text) from public;
revoke all on function public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text) from anon;
grant execute on function public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text) to authenticated, service_role;

revoke all on function public.self_service_booking_can_access(uuid) from public;
revoke all on function public.self_service_booking_is_confirmation(text) from public;
revoke all on function public.self_service_resolve_booking_customer(uuid, uuid, uuid, text) from public;
revoke all on function public.self_service_list_booking_services(uuid) from public;
revoke all on function public.self_service_check_booking_availability(uuid, uuid, date) from public;
revoke all on function public.self_service_create_booking(uuid, uuid, uuid, timestamptz, text, integer, text, text, text) from public;

revoke all on function public.self_service_booking_can_access(uuid) from anon;
revoke all on function public.self_service_booking_is_confirmation(text) from anon;
revoke all on function public.self_service_resolve_booking_customer(uuid, uuid, uuid, text) from anon;
revoke all on function public.self_service_list_booking_services(uuid) from anon;
revoke all on function public.self_service_check_booking_availability(uuid, uuid, date) from anon;
revoke all on function public.self_service_create_booking(uuid, uuid, uuid, timestamptz, text, integer, text, text, text) from anon;

grant execute on function public.self_service_booking_can_access(uuid) to authenticated, service_role;
grant execute on function public.self_service_booking_is_confirmation(text) to authenticated, service_role;
grant execute on function public.self_service_resolve_booking_customer(uuid, uuid, uuid, text) to authenticated, service_role;
grant execute on function public.self_service_list_booking_services(uuid) to authenticated, service_role;
grant execute on function public.self_service_check_booking_availability(uuid, uuid, date) to authenticated, service_role;
grant execute on function public.self_service_create_booking(uuid, uuid, uuid, timestamptz, text, integer, text, text, text) to authenticated, service_role;
