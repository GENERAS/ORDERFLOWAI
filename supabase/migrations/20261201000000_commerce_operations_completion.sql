create or replace function public.whatsapp_commerce_return_to_ai(
  p_conversation_id uuid,
  p_reason text default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_business_id uuid;
  v_previous_status text;
  v_previous_assignee uuid;
  v_reason text := nullif(left(btrim(coalesce(p_reason, '')), 500), '');
begin
  if auth.uid() is null then
    raise exception 'Sign in to return this conversation to the assistant.'
      using errcode = '28000';
  end if;

  select c.business_id, c.status, c.assigned_to
  into v_business_id, v_previous_status, v_previous_assignee
  from public.communication_conversations c
  where c.id = p_conversation_id
  for update;

  if not found then
    raise exception 'The conversation could not be found.'
      using errcode = '22023';
  end if;

  if not public.is_business_member(v_business_id) then
    raise exception 'You do not have access to this conversation.'
      using errcode = '42501';
  end if;

  if not public.has_business_role(
    v_business_id,
    array['owner', 'admin', 'manager', 'staff']
  ) then
    raise exception 'You cannot change this conversation.'
      using errcode = '42501';
  end if;

  update public.communication_conversations c
  set status = 'open',
      assigned_to = null,
      assigned_at = null,
      metadata = coalesce(c.metadata, '{}'::jsonb)
        - 'handoffRequested'
        - 'handoffReason'
        - 'handoffAt'
        || jsonb_build_object(
          'aiResumedAt', now(),
          'aiResumeReason', coalesce(v_reason, 'Returned from shared inbox')
        ),
      updated_at = now()
  where c.id = p_conversation_id;

  update public.whatsapp_commerce_sessions s
  set state = 'browsing',
      metadata = coalesce(s.metadata, '{}'::jsonb)
        - 'handoffRequested'
        - 'handoffReason'
        - 'handoffAt'
        || jsonb_build_object(
          'aiResumedAt', now(),
          'aiResumeReason', coalesce(v_reason, 'Returned from shared inbox')
        ),
      updated_at = now()
  where s.conversation_id = p_conversation_id;

  perform public.communication_log_audit(
    v_business_id,
    'conversation_returned_to_ai',
    'conversation',
    p_conversation_id::text,
    jsonb_build_object(
      'previousStatus', v_previous_status,
      'previousAssignee', v_previous_assignee,
      'reason', coalesce(v_reason, 'Returned from shared inbox')
    )
  );

  return true;
end;
$$;

alter table public.whatsapp_commerce_notifications
  drop constraint if exists whatsapp_commerce_notifications_event_type_check;

alter table public.whatsapp_commerce_notifications
  add constraint whatsapp_commerce_notifications_event_type_check
  check (event_type = any (array[
    'order_created', 'payment_requested', 'payment_claimed', 'payment_verified',
    'handoff_requested', 'order_status', 'booking_created', 'booking_status'
  ]));

alter table public.whatsapp_commerce_payment_requests
  drop constraint if exists whatsapp_commerce_payment_requests_status_check;

alter table public.whatsapp_commerce_payment_requests
  add constraint whatsapp_commerce_payment_requests_status_check
  check (status = any (array[
    'pending', 'verification_requested', 'verified', 'failed', 'cancelled', 'refunded'
  ]));

create or replace function public.whatsapp_commerce_retry_notifications(
  p_business_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This WhatsApp commerce function is server-only.'
      using errcode = '42501';
  end if;

  with eligible as (
    select n.id
    from public.whatsapp_commerce_notifications n
    where n.status = 'failed'
      and n.attempts < 5
      and (p_business_id is null or n.business_id = p_business_id)
      and n.updated_at <= now() - (least(greatest(n.attempts, 1), 4) * interval '1 minute')
    for update skip locked
  )
  update public.whatsapp_commerce_notifications n
  set status = 'pending',
      error_message = null,
      updated_at = now()
  from eligible
  where n.id = eligible.id;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.whatsapp_commerce_list_payment_requests(
  p_business_id uuid,
  p_status text default null,
  p_search text default null,
  p_limit integer default 50
)
returns table (
  id uuid,
  business_id uuid,
  order_id uuid,
  order_number text,
  session_id uuid,
  conversation_id uuid,
  customer_name text,
  method text,
  amount numeric,
  currency text,
  provider_reference text,
  status text,
  notes text,
  verified_at timestamptz,
  verified_by_name text,
  created_at timestamptz,
  updated_at timestamptz,
  total_count bigint
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_status text := nullif(lower(btrim(coalesce(p_status, ''))), '');
  v_search text := nullif(lower(btrim(coalesce(p_search, ''))), '');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  if auth.uid() is null then
    raise exception 'Sign in to view payment requests.'
      using errcode = '28000';
  end if;

  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  if not public.has_business_role(
    p_business_id,
    array['owner', 'admin', 'manager', 'staff']
  ) then
    raise exception 'You cannot view payment requests.'
      using errcode = '42501';
  end if;

  return query
  select
    r.id,
    r.business_id,
    r.order_id,
    r.order_number,
    r.session_id,
    s.conversation_id,
    s.customer_name,
    r.method,
    r.amount,
    r.currency,
    r.provider_reference,
    r.status,
    r.notes,
    r.verified_at,
    p.full_name,
    r.created_at,
    r.updated_at,
    count(*) over () as total_count
  from public.whatsapp_commerce_payment_requests r
  join public.whatsapp_commerce_sessions s on s.id = r.session_id
  left join public.profiles p on p.id = r.verified_by
  where r.business_id = p_business_id
    and (v_status is null or r.status = v_status)
    and (
      v_search is null
      or lower(r.order_number) like '%' || v_search || '%'
      or lower(coalesce(s.customer_name, '')) like '%' || v_search || '%'
      or lower(coalesce(r.provider_reference, '')) like '%' || v_search || '%'
    )
  order by r.created_at desc, r.id desc
  limit v_limit;
end;
$$;

create or replace function public.whatsapp_commerce_resolve_payment_request(
  p_request_id uuid,
  p_action text,
  p_provider_reference text default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.whatsapp_commerce_payment_requests;
  v_session public.whatsapp_commerce_sessions;
  v_settings public.whatsapp_commerce_settings;
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_reference text := nullif(btrim(coalesce(p_provider_reference, '')), '');
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  v_method_code text;
  v_method_label text;
  v_payment public.payments;
  v_message text;
begin
  if auth.uid() is null then
    raise exception 'Sign in to review payment requests.'
      using errcode = '28000';
  end if;

  select * into v_request
  from public.whatsapp_commerce_payment_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'The payment request could not be found.'
      using errcode = '22023';
  end if;

  if not public.is_business_member(v_request.business_id) then
    raise exception 'You do not have access to this payment request.'
      using errcode = '42501';
  end if;

  if not public.has_business_role(
    v_request.business_id,
    array['owner', 'admin', 'manager']
  ) then
    raise exception 'Only owners, admins and managers can resolve payment requests.'
      using errcode = '42501';
  end if;

  if v_request.status in ('verified', 'refunded') then
    raise exception 'This payment request has already been resolved.'
      using errcode = '22023';
  end if;

  select * into v_session
  from public.whatsapp_commerce_sessions
  where id = v_request.session_id;

  select * into v_settings
  from public.whatsapp_commerce_settings
  where business_id = v_request.business_id;

  if v_action = 'verify' then
    v_method_code := case v_request.method
      when 'mtn_momo' then 'mobile_money'
      when 'airtel_money' then 'mobile_money'
      when 'bank_transfer' then 'bank_transfer'
      when 'pay_at_shop' then 'cash'
    end;
    v_method_label := case v_request.method
      when 'mtn_momo' then 'MTN Mobile Money'
      when 'airtel_money' then 'Airtel Money'
      when 'bank_transfer' then 'Bank transfer'
      when 'pay_at_shop' then 'Pay at shop'
    end;

    if v_method_code is null then
      raise exception 'This payment method cannot be verified here.'
        using errcode = '22023';
    end if;

    if coalesce(v_reference, v_request.provider_reference) is null then
      raise exception 'Enter the provider reference before confirming this payment.'
        using errcode = '22023';
    end if;

    if v_request.method = 'pay_at_shop' and v_note is null then
      raise exception 'Add a short note explaining how this payment was verified.'
        using errcode = '22023';
    end if;

    v_reference := coalesce(v_reference, v_request.provider_reference);

    insert into public.payment_methods (business_id, code, label, sort_order, is_active)
    values (v_request.business_id, v_method_code, v_method_label, 60, true)
    on conflict (business_id, code) do update set is_active = true;

    v_payment := public.record_payment(
      p_order_id => v_request.order_id,
      p_amount => v_request.amount,
      p_method_code => v_method_code,
      p_transaction_reference => v_reference,
      p_notes => coalesce(v_note, 'Verified from WhatsApp payment request ' || v_request.id::text),
      p_provider_key => case
        when v_request.method = 'mtn_momo' then 'mtn_momo'
        when v_request.method = 'airtel_money' then 'airtel_money'
        else v_request.method
      end,
      p_provider_transaction_id => v_reference,
      p_idempotency_key => 'whatsapp-payment-request:' || v_request.id::text
    );

    v_payment := public.verify_payment(
      v_payment.id,
      coalesce(v_note, 'Payment verified by the business team.')
    );

    update public.whatsapp_commerce_payment_requests r
    set status = 'verified',
        provider_reference = v_reference,
        notes = coalesce(v_note, r.notes),
        verified_at = now(),
        verified_by = auth.uid(),
        updated_at = now()
    where r.id = p_request_id;

    v_message := 'Payment for order ' || v_request.order_number
      || ' has been verified. Thank you.';
  elsif v_action = 'cancel' or v_action = 'fail' then
    if v_note is null then
      raise exception 'Add a short reason before updating this payment request.'
        using errcode = '22023';
    end if;

    update public.whatsapp_commerce_payment_requests r
    set status = case when v_action = 'fail' then 'failed' else 'cancelled' end,
        provider_reference = coalesce(v_reference, r.provider_reference),
        notes = v_note,
        updated_at = now()
    where r.id = p_request_id;

    v_message := case v_action
      when 'fail' then 'Payment for order ' || v_request.order_number || ' could not be verified. Please contact us.'
      else 'The payment request for order ' || v_request.order_number || ' was cancelled.'
    end;
  else
    raise exception 'Choose verify, fail or cancel.'
      using errcode = '22023';
  end if;

  if v_session.conversation_id is not null then
    insert into public.whatsapp_commerce_notifications (
      business_id,
      conversation_id,
      order_id,
      channel,
      event_type,
      body,
      status,
      idempotency_key,
      metadata
    )
    values (
      v_request.business_id,
      v_session.conversation_id,
      v_request.order_id,
      'whatsapp',
      case when v_action = 'verify' then 'payment_verified' else 'payment_claimed' end,
      v_message,
      'pending',
      'whatsapp-payment-resolution:' || v_request.id::text || ':' || v_action,
      jsonb_build_object('paymentRequestId', v_request.id, 'action', v_action)
    )
    on conflict (idempotency_key) do nothing;
  end if;

  perform public.communication_log_audit(
    v_request.business_id,
    'payment_request_resolved',
    'payment_request',
    p_request_id::text,
    jsonb_build_object(
      'action', v_action,
      'orderId', v_request.order_id,
      'providerReference', v_reference
    )
  );

  return case when v_action = 'verify' then v_payment.id else p_request_id end;
end;
$$;

create or replace function public.queue_whatsapp_commerce_order_status_notification(
  p_order_id uuid,
  p_status text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders;
  v_settings public.whatsapp_commerce_settings;
  v_event_key text := lower(btrim(coalesce(p_status, '')));
  v_title text;
  v_body text;
  v_session record;
begin
  select o.* into v_order
  from public.orders o
  where o.id = p_order_id;

  if not found then
    return false;
  end if;

  if v_event_key not in ('confirmed', 'processing', 'ready', 'completed', 'cancelled') then
    return false;
  end if;

  select s.* into v_settings
  from public.whatsapp_commerce_settings s
  where s.business_id = v_order.business_id;

  if not found or not coalesce(v_settings.notify_on_status, false) then
    return false;
  end if;

  v_title := case v_event_key
    when 'confirmed' then 'Order confirmed'
    when 'processing' then 'Order is being prepared'
    when 'ready' then 'Order is ready'
    when 'completed' then 'Order completed'
    when 'cancelled' then 'Order cancelled'
  end;

  v_body := case v_event_key
    when 'confirmed' then 'Your order ' || v_order.order_number || ' has been confirmed.'
    when 'processing' then 'Your order ' || v_order.order_number || ' is being prepared.'
    when 'ready' then 'Your order ' || v_order.order_number || ' is ready for collection or delivery.'
    when 'completed' then 'Your order ' || v_order.order_number || ' is complete. Thank you.'
    when 'cancelled' then 'Your order ' || v_order.order_number || ' was cancelled.'
  end;

  if nullif(btrim(coalesce(v_settings.notification_email, '')), '') is not null then
    insert into public.whatsapp_commerce_notifications (
      business_id,
      order_id,
      channel,
      event_type,
      recipient,
      subject,
      body,
      status,
      idempotency_key,
      metadata
    )
    values (
      v_order.business_id,
      v_order.id,
      'email',
      'order_status',
      btrim(v_settings.notification_email),
      v_title,
      v_body,
      'pending',
      'order-status-email:' || v_order.id::text || ':' || v_event_key,
      jsonb_build_object('status', v_event_key, 'orderNumber', v_order.order_number)
    )
    on conflict (idempotency_key) do nothing;
  end if;

  for v_session in
    select s.id, s.conversation_id
    from public.whatsapp_commerce_sessions s
    where s.order_id = v_order.id
      and s.conversation_id is not null
  loop
    insert into public.whatsapp_commerce_notifications (
      business_id,
      conversation_id,
      order_id,
      channel,
      event_type,
      body,
      status,
      idempotency_key,
      metadata
    )
    values (
      v_order.business_id,
      v_session.conversation_id,
      v_order.id,
      'whatsapp',
      'order_status',
      v_body,
      'pending',
      'order-status-whatsapp:' || v_order.id::text || ':' || v_event_key || ':' || v_session.conversation_id::text,
      jsonb_build_object('status', v_event_key, 'orderNumber', v_order.order_number)
    )
    on conflict (idempotency_key) do nothing;
  end loop;

  return true;
end;
$$;

create or replace function public.whatsapp_commerce_order_status_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status is distinct from old.status then
    perform public.queue_whatsapp_commerce_order_status_notification(new.id, new.status);
  end if;
  return null;
end;
$$;

drop trigger if exists whatsapp_commerce_order_status_trigger on public.orders;

create trigger whatsapp_commerce_order_status_trigger
after update of status on public.orders
for each row
execute function public.whatsapp_commerce_order_status_trigger();

create table if not exists public.whatsapp_webhook_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete set null,
  event_key text not null unique,
  payload jsonb not null,
  ingest_status text not null default 'pending' check (
    ingest_status in ('pending', 'processed', 'failed')
  ),
  commerce_status text not null default 'pending' check (
    commerce_status in ('pending', 'processed', 'failed', 'skipped')
  ),
  attempts integer not null default 0 check (attempts >= 0),
  error_message text,
  received_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists whatsapp_webhook_events_status_idx
on public.whatsapp_webhook_events (commerce_status, ingest_status, received_at);

alter table public.whatsapp_webhook_events enable row level security;

revoke all on public.whatsapp_webhook_events from anon, authenticated;

create or replace function public.whatsapp_commerce_record_webhook_event(
  p_event_key text,
  p_payload jsonb,
  p_business_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event_key text := nullif(left(btrim(coalesce(p_event_key, '')), 128), '');
  v_event public.whatsapp_webhook_events;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This WhatsApp commerce function is server-only.'
      using errcode = '42501';
  end if;

  if v_event_key is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'A valid webhook event is required.'
      using errcode = '22023';
  end if;

  insert into public.whatsapp_webhook_events (event_key, payload, business_id)
  values (v_event_key, p_payload, p_business_id)
  on conflict (event_key) do update set updated_at = public.whatsapp_webhook_events.updated_at
  returning * into v_event;

  return jsonb_build_object(
    'id', v_event.id,
    'eventKey', v_event.event_key,
    'duplicate', v_event.attempts > 0,
    'commerceStatus', v_event.commerce_status
  );
end;
$$;

create or replace function public.whatsapp_commerce_complete_webhook_event(
  p_event_key text,
  p_ingest_status text default 'processed',
  p_commerce_status text default 'processed',
  p_business_id uuid default null,
  p_error_message text default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ingest text := lower(btrim(coalesce(p_ingest_status, 'processed')));
  v_commerce text := lower(btrim(coalesce(p_commerce_status, 'processed')));
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This WhatsApp commerce function is server-only.'
      using errcode = '42501';
  end if;

  if v_ingest not in ('pending', 'processed', 'failed')
     or v_commerce not in ('pending', 'processed', 'failed', 'skipped') then
    raise exception 'Invalid webhook event status.'
      using errcode = '22023';
  end if;

  update public.whatsapp_webhook_events e
  set business_id = coalesce(p_business_id, e.business_id),
      ingest_status = v_ingest,
      commerce_status = v_commerce,
      error_message = nullif(left(btrim(coalesce(p_error_message, '')), 1000), ''),
      attempts = e.attempts + 1,
      updated_at = now()
  where e.event_key = btrim(coalesce(p_event_key, ''));

  return found;
end;
$$;

create or replace function public.whatsapp_commerce_list_webhook_events(
  p_status text default null,
  p_limit integer default 50
)
returns table (
  id uuid,
  business_id uuid,
  event_key text,
  ingest_status text,
  commerce_status text,
  attempts integer,
  error_message text,
  received_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_status text := nullif(lower(btrim(coalesce(p_status, ''))), '');
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This WhatsApp commerce function is server-only.'
      using errcode = '42501';
  end if;

  return query
  select
    e.id,
    e.business_id,
    e.event_key,
    e.ingest_status,
    e.commerce_status,
    e.attempts,
    e.error_message,
    e.received_at,
    e.updated_at
  from public.whatsapp_webhook_events e
  where v_status is null
     or e.commerce_status = v_status
     or e.ingest_status = v_status
  order by e.received_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

revoke all on function public.whatsapp_commerce_return_to_ai(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_retry_notifications(uuid) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_list_payment_requests(uuid, text, text, integer) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_resolve_payment_request(uuid, text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.queue_whatsapp_commerce_order_status_notification(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_order_status_trigger() from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_record_webhook_event(text, jsonb, uuid) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_complete_webhook_event(text, text, text, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_list_webhook_events(text, integer) from public, anon, authenticated, service_role;

grant execute on function public.whatsapp_commerce_return_to_ai(uuid, text) to authenticated, service_role;
grant execute on function public.whatsapp_commerce_list_payment_requests(uuid, text, text, integer) to authenticated, service_role;
grant execute on function public.whatsapp_commerce_resolve_payment_request(uuid, text, text, text) to authenticated, service_role;
grant execute on function public.whatsapp_commerce_retry_notifications(uuid) to service_role;
grant execute on function public.queue_whatsapp_commerce_order_status_notification(uuid, text) to service_role;
grant execute on function public.whatsapp_commerce_order_status_trigger() to service_role;
grant execute on function public.whatsapp_commerce_record_webhook_event(text, jsonb, uuid) to service_role;
grant execute on function public.whatsapp_commerce_complete_webhook_event(text, text, text, uuid, text) to service_role;
grant execute on function public.whatsapp_commerce_list_webhook_events(text, integer) to service_role;
