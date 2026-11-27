create or replace function public.public_booking_business_for_slug(p_store_slug text)
returns uuid
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_business_id uuid := public.storefront_business_for_slug(p_store_slug);
  v_business_type text;
begin
  if v_business_id is null then
    raise exception 'This booking page is not available.'
      using errcode = '22023';
  end if;

  if not public.workspace_module_enabled(v_business_id, 'bookings') then
    raise exception 'This module is not available for this business type.'
      using errcode = '42501';
  end if;

  select b.business_type into v_business_type
  from public.businesses b
  where b.id = v_business_id;

  if coalesce(v_business_type, '') <> 'service' then
    raise exception 'Bookings are not available for this business.'
      using errcode = '42501';
  end if;

  return v_business_id;
end;
$$;

create or replace function public.public_booking_offer_for_slug(
  p_store_slug text,
  p_offer_id uuid
)
returns public.commerce_service_offers
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_business_id uuid := public.public_booking_business_for_slug(p_store_slug);
  v_offer public.commerce_service_offers;
begin
  select o.* into v_offer
  from public.commerce_service_offers o
  where o.id = p_offer_id
    and o.business_id = v_business_id
    and o.status = 'active';

  if not found then
    raise exception 'The service is not available.'
      using errcode = '22023';
  end if;

  return v_offer;
end;
$$;

create or replace function public.public_booking_slot_available(
  p_offer_id uuid,
  p_starts_at timestamptz,
  p_party_size integer default 1
)
returns boolean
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
  v_ends_at timestamptz;
  v_active_count integer;
  v_capacity integer;
begin
  select o.* into v_offer
  from public.commerce_service_offers o
  where o.id = p_offer_id and o.status = 'active';

  if not found then
    return false;
  end if;

  if coalesce(p_party_size, 0) < 1 or p_party_size > v_offer.capacity then
    return false;
  end if;

  if p_starts_at is null
     or p_starts_at < now() + (v_offer.advance_booking_minutes * interval '1 minute')
     or p_starts_at > now() + (v_offer.max_booking_days * interval '1 day') then
    return false;
  end if;

  select wh ->> 'start', wh ->> 'end'
  into v_start_time, v_end_time
  from jsonb_array_elements(v_offer.working_hours) as wh
  where (wh ->> 'day')::integer = extract(dow from p_starts_at)::integer
  limit 1;

  if v_start_time is null or v_end_time is null then
    return false;
  end if;

  v_day_start := (p_starts_at::date::timestamp + v_start_time::time)::timestamptz;
  v_day_end := (p_starts_at::date::timestamp + v_end_time::time)::timestamptz;
  v_ends_at := p_starts_at + (v_offer.duration_minutes * interval '1 minute');

  if p_starts_at < v_day_start
     or p_starts_at > v_day_end - (v_offer.duration_minutes * interval '1 minute')
     or mod(extract(epoch from p_starts_at - v_day_start)::bigint, 1800) <> 0 then
    return false;
  end if;

  if v_offer.require_resource then
    select count(*) into v_capacity
    from public.commerce_booking_resources r
    where r.offer_id = v_offer.id and r.status = 'available';

    if v_capacity = 0 then
      return false;
    end if;

    return not exists (
      select 1
      from public.commerce_bookings b
      where b.offer_id = v_offer.id
        and b.status not in ('cancelled', 'no_show')
        and tstzrange(b.starts_at, b.ends_at + (v_offer.buffer_minutes * interval '1 minute'), '[)')
          && tstzrange(p_starts_at, v_ends_at, '[)')
    );
  end if;

  select count(*) into v_active_count
  from public.commerce_bookings b
  where b.offer_id = v_offer.id
    and b.status not in ('cancelled', 'no_show')
    and tstzrange(b.starts_at, b.ends_at + (v_offer.buffer_minutes * interval '1 minute'), '[)')
      && tstzrange(p_starts_at, v_ends_at, '[)');

  return v_active_count < v_offer.capacity;
end;
$$;

create or replace function public.storefront_get_booking_store(p_store_slug text)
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
  v_business_id uuid := public.public_booking_business_for_slug(p_store_slug);
begin
  return query
  select * from public.get_public_store_internal(p_store_slug);
end;
$$;

create or replace function public.storefront_list_service_offers(p_store_slug text)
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
  require_resource boolean,
  working_hours jsonb,
  advance_booking_minutes integer,
  max_booking_days integer
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_business_id uuid := public.public_booking_business_for_slug(p_store_slug);
begin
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
    o.require_resource,
    o.working_hours,
    o.advance_booking_minutes,
    o.max_booking_days
  from public.commerce_service_offers o
  where o.business_id = v_business_id and o.status = 'active'
  order by o.name;
end;
$$;

create or replace function public.storefront_get_service_offer(
  p_store_slug text,
  p_offer_id uuid
)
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
  require_resource boolean,
  working_hours jsonb,
  advance_booking_minutes integer,
  max_booking_days integer
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_offer public.commerce_service_offers := public.public_booking_offer_for_slug(
    p_store_slug,
    p_offer_id
  );
begin
  return query
  select
    v_offer.id,
    v_offer.name,
    v_offer.service_kind,
    v_offer.description,
    v_offer.duration_minutes,
    v_offer.buffer_minutes,
    v_offer.capacity,
    v_offer.price,
    v_offer.currency,
    v_offer.require_resource,
    v_offer.working_hours,
    v_offer.advance_booking_minutes,
    v_offer.max_booking_days;
end;
$$;

create or replace function public.storefront_available_slots(
  p_store_slug text,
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
  v_business_id uuid := public.public_booking_business_for_slug(p_store_slug);
  v_offer public.commerce_service_offers;
  v_start_time text;
  v_end_time text;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_slot timestamptz;
begin
  select o.* into v_offer
  from public.commerce_service_offers o
  where o.id = p_offer_id
    and o.business_id = v_business_id
    and o.status = 'active';

  if not found then
    raise exception 'The service is not available.'
      using errcode = '22023';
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

  for v_slot in
    select generate_series(
      v_day_start,
      v_day_end - (v_offer.duration_minutes * interval '1 minute'),
      interval '30 minutes'
    )
  loop
    slot := v_slot;
    available := public.public_booking_slot_available(p_offer_id, v_slot, 1);
    return next;
  end loop;
end;
$$;

create unique index if not exists commerce_bookings_storefront_idempotency_key
on public.commerce_bookings (business_id, (metadata ->> 'idempotencyKey'))
where metadata ? 'idempotencyKey';

create or replace function public.storefront_create_service_booking(
  p_store_slug text,
  p_offer_id uuid,
  p_starts_at timestamptz,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text default null,
  p_party_size integer default 1,
  p_notes text default null,
  p_idempotency_key text default null
)
returns table (
  booking_id uuid,
  confirmation_code text,
  status text,
  starts_at timestamptz,
  ends_at timestamptz,
  service_name text,
  order_number text,
  total numeric,
  currency text,
  message text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_business_id uuid := public.public_booking_business_for_slug(p_store_slug);
  v_business public.businesses;
  v_offer public.commerce_service_offers := public.public_booking_offer_for_slug(
    p_store_slug,
    p_offer_id
  );
  v_customer public.customers;
  v_order public.orders;
  v_booking public.commerce_bookings;
  v_name text := nullif(btrim(coalesce(p_customer_name, '')), '');
  v_phone text := nullif(btrim(coalesce(p_customer_phone, '')), '');
  v_email text := lower(nullif(btrim(coalesce(p_customer_email, '')), ''));
  v_phone_digits text;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_ends_at timestamptz;
  v_confirmation text;
  v_settings record;
begin
  select * into v_business from public.businesses where id = v_business_id;

  if v_name is null or char_length(v_name) not between 1 and 160 then
    raise exception 'Enter your name to complete the booking.'
      using errcode = '22023';
  end if;

  if v_phone is null or char_length(v_phone) not between 7 and 32 then
    raise exception 'Enter a valid phone number to complete the booking.'
      using errcode = '22023';
  end if;

  if v_email is not null
     and (char_length(v_email) not between 3 and 254
          or v_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    raise exception 'Enter a valid email address.'
      using errcode = '22023';
  end if;

  if v_notes is not null and char_length(v_notes) > 2000 then
    raise exception 'Notes must be 2000 characters or fewer.'
      using errcode = '22023';
  end if;

  if v_key is not null and char_length(v_key) > 128 then
    raise exception 'The booking request could not be completed.'
      using errcode = '22023';
  end if;

  v_phone_digits := public.normalize_customer_phone_digits(v_phone, v_business.country);

  if v_phone_digits is null or char_length(v_phone_digits) not between 7 and 15 then
    raise exception 'Enter a valid phone number to complete the booking.'
      using errcode = '22023';
  end if;

  v_ends_at := p_starts_at + (v_offer.duration_minutes * interval '1 minute');

  if v_key is not null then
    perform pg_advisory_xact_lock(
      hashtextextended(v_business_id::text || ':storefront-booking:' || v_key, 0)
    );

    select b.* into v_booking
    from public.commerce_bookings b
    where b.business_id = v_business_id
      and b.metadata ->> 'idempotencyKey' = v_key
    limit 1;

    if found then
      return query
      select
        v_booking.id,
        v_booking.confirmation_code,
        v_booking.status,
        v_booking.starts_at,
        v_booking.ends_at,
        v_offer.name,
        coalesce(o.order_number, ''),
        coalesce(o.total, 0),
        coalesce(o.currency, v_offer.currency),
        'Your booking is already confirmed. Save this confirmation code.'
      from public.orders o
      where o.id = v_booking.order_id;
      return;
    end if;
  end if;

  perform pg_advisory_xact_lock(
    hashtext(v_business_id::text),
    hashtext(v_offer.id::text)
  );

  if not public.public_booking_slot_available(
    p_offer_id,
    p_starts_at,
    p_party_size
  ) then
    raise exception 'That time is no longer available. Choose another slot.'
      using errcode = '23514';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      v_business_id::text || ':storefront-customer:' || v_phone_digits || ':' || coalesce(v_email, ''),
      0
    )
  );

  select c.* into v_customer
  from public.customers c
  where c.business_id = v_business_id
    and (
      c.phone_normalized = v_phone_digits
      or (v_email is not null and lower(btrim(c.email)) = v_email)
    )
  order by case when c.phone_normalized = v_phone_digits then 0 else 1 end
  limit 1;

  if not found then
    insert into public.customers (
      business_id,
      full_name,
      email,
      phone,
      phone_normalized,
      status
    )
    values (
      v_business_id,
      v_name,
      v_email,
      v_phone,
      v_phone_digits,
      'active'
    )
    returning * into v_customer;
  end if;

  insert into public.orders (
    business_id,
    order_number,
    customer_id,
    customer_name_snapshot,
    customer_phone_snapshot,
    customer_email_snapshot,
    currency,
    notes
  )
  values (
    v_business_id,
    public.next_order_number(v_business_id),
    v_customer.id,
    v_customer.full_name,
    v_customer.phone,
    v_customer.email,
    v_business.currency,
    coalesce(v_notes, 'Service booking: ' || v_offer.name)
  )
  returning * into v_order;

  perform public.create_order_item_record(
    v_business_id,
    v_order.id,
    v_offer.product_id,
    null,
    1
  );

  select * into v_order
  from public.orders
  where id = v_order.id;

  insert into public.order_events (
    business_id,
    order_id,
    event_type,
    summary,
    details,
    actor_name
  )
  values (
    v_business_id,
    v_order.id,
    'created',
    'Service booking order created with 1 item.',
    jsonb_build_object(
      'itemCount', 1,
      'total', v_order.total,
      'currency', v_order.currency,
      'customerType', 'customer'
    ),
    'Customer'
  );

  v_confirmation := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  insert into public.commerce_bookings (
    business_id,
    offer_id,
    order_id,
    customer_id,
    starts_at,
    ends_at,
    party_size,
    status,
    source,
    notes,
    confirmation_code,
    metadata
  )
  values (
    v_business_id,
    v_offer.id,
    v_order.id,
    v_customer.id,
    p_starts_at,
    v_ends_at,
    p_party_size,
    'confirmed',
    'storefront',
    v_notes,
    v_confirmation,
    jsonb_build_object(
      'idempotencyKey', v_key,
      'serviceKind', v_offer.service_kind,
      'durationMinutes', v_offer.duration_minutes
    )
  )
  returning * into v_booking;

  insert into public.commerce_booking_events (
    business_id,
    booking_id,
    event_type,
    summary,
    details,
    actor_name
  )
  values (
    v_business_id,
    v_booking.id,
    'created',
    'Booking ' || v_confirmation || ' confirmed for ' || v_offer.name || '.',
    jsonb_build_object('orderId', v_order.id, 'startsAt', p_starts_at),
    'Customer'
  );

  select
    s.enabled,
    s.notification_email,
    coalesce(s.notify_on_order, true) as notify_on_order
  into v_settings
  from public.whatsapp_commerce_settings s
  where s.business_id = v_business_id;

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
      v_business_id,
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

  return query
  select
    v_booking.id,
    v_booking.confirmation_code,
    v_booking.status,
    v_booking.starts_at,
    v_booking.ends_at,
    v_offer.name,
    v_order.order_number,
    v_order.total,
    v_order.currency,
    'Your booking is confirmed. Save this confirmation code.';
end;
$$;

create or replace function public.storefront_get_service_booking(
  p_store_slug text,
  p_confirmation_code text,
  p_customer_phone text
)
returns table (
  booking_id uuid,
  confirmation_code text,
  status text,
  starts_at timestamptz,
  ends_at timestamptz,
  service_name text,
  order_number text,
  total numeric,
  currency text
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_business_id uuid := public.public_booking_business_for_slug(p_store_slug);
  v_phone_digits text := public.normalize_customer_phone_digits(p_customer_phone);
begin
  return query
  select
    b.id,
    b.confirmation_code,
    b.status,
    b.starts_at,
    b.ends_at,
    o.name,
    coalesce(ord.order_number, ''),
    coalesce(ord.total, 0),
    coalesce(ord.currency, o.currency)
  from public.commerce_bookings b
  join public.commerce_service_offers o on o.id = b.offer_id
  join public.customers c on c.id = b.customer_id
  left join public.orders ord on ord.id = b.order_id
  where b.business_id = v_business_id
    and upper(b.confirmation_code) = upper(btrim(coalesce(p_confirmation_code, '')))
    and c.phone_normalized = v_phone_digits
  limit 1;
end;
$$;

revoke all on function public.public_booking_business_for_slug(text) from public, anon, authenticated;
revoke all on function public.public_booking_offer_for_slug(text, uuid) from public, anon, authenticated;
revoke all on function public.public_booking_slot_available(uuid, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.storefront_get_booking_store(text) from public, anon, authenticated;
revoke all on function public.storefront_list_service_offers(text) from public, anon, authenticated;
revoke all on function public.storefront_get_service_offer(text, uuid) from public, anon, authenticated;
revoke all on function public.storefront_available_slots(text, uuid, date) from public, anon, authenticated;
revoke all on function public.storefront_create_service_booking(text, uuid, timestamptz, text, text, text, integer, text, text) from public, anon, authenticated;
revoke all on function public.storefront_get_service_booking(text, text, text) from public, anon, authenticated;

grant execute on function public.public_booking_business_for_slug(text) to service_role;
grant execute on function public.public_booking_offer_for_slug(text, uuid) to service_role;
grant execute on function public.public_booking_slot_available(uuid, timestamptz, integer) to service_role;

grant execute on function public.storefront_get_booking_store(text) to anon, authenticated, service_role;
grant execute on function public.storefront_list_service_offers(text) to anon, authenticated, service_role;
grant execute on function public.storefront_get_service_offer(text, uuid) to anon, authenticated, service_role;
grant execute on function public.storefront_available_slots(text, uuid, date) to anon, authenticated, service_role;
grant execute on function public.storefront_create_service_booking(text, uuid, timestamptz, text, text, text, integer, text, text) to anon, authenticated, service_role;
grant execute on function public.storefront_get_service_booking(text, text, text) to anon, authenticated, service_role;
