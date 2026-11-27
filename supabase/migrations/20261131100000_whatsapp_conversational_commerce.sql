create table if not exists public.whatsapp_commerce_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  enabled boolean not null default false,
  greeting text not null default 'Hi! I can help you browse products, answer questions and place an order.',
  payment_methods jsonb not null default '["pay_at_shop"]'::jsonb,
  delivery_fee numeric(12, 2) not null default 0 check (delivery_fee >= 0),
  currency text not null default 'RWF' check (currency ~ '^[A-Z]{3}$'),
  auto_reply boolean not null default true,
  handoff_enabled boolean not null default true,
  notification_email text,
  notify_on_order boolean not null default true,
  notify_on_payment boolean not null default true,
  notify_on_status boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_commerce_settings_greeting_check check (
    char_length(btrim(greeting)) between 1 and 1000
  ),
  constraint whatsapp_commerce_settings_payment_methods_check check (
    jsonb_typeof(payment_methods) = 'array'
    and jsonb_array_length(payment_methods) between 1 and 10
  ),
  constraint whatsapp_commerce_settings_notification_email_check check (
    notification_email is null
    or (
      char_length(btrim(notification_email)) between 3 and 254
      and btrim(notification_email) ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    )
  )
);

create table if not exists public.whatsapp_commerce_sessions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  conversation_id uuid not null
    references public.communication_conversations(id) on delete cascade,
  connection_id uuid
    references public.business_channel_connections(id) on delete set null,
  state text not null default 'browsing' check (
    state in (
      'browsing', 'selecting_variant', 'collecting_name', 'collecting_delivery',
      'reviewing', 'awaiting_payment_method', 'payment_requested', 'handoff'
    )
  ),
  language text not null default 'en' check (language in ('en', 'rw', 'sw', 'fr')),
  candidates jsonb not null default '[]'::jsonb,
  selected_product_id uuid references public.products(id) on delete set null,
  selected_variant_id uuid references public.product_variants(id) on delete set null,
  quantity integer not null default 1 check (quantity between 1 and 100),
  unit_price numeric(14, 2),
  customer_name text,
  delivery_method text check (delivery_method in ('pickup', 'delivery')),
  delivery_address text,
  city text,
  instructions text,
  checkout_reference text,
  order_id uuid references public.orders(id) on delete set null,
  order_number text,
  payment_method text,
  payment_request_id uuid,
  last_inbound_message_id text,
  last_reply_text text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_commerce_sessions_business_conversation_key
    unique (business_id, conversation_id),
  constraint whatsapp_commerce_sessions_candidates_check check (
    jsonb_typeof(candidates) = 'array'
  )
);

create index if not exists whatsapp_commerce_sessions_business_state_idx
on public.whatsapp_commerce_sessions (business_id, state, updated_at desc);

create table if not exists public.whatsapp_commerce_payment_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  session_id uuid not null
    references public.whatsapp_commerce_sessions(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  order_number text not null,
  method text not null check (
    method in ('mtn_momo', 'airtel_money', 'bank_transfer', 'pay_at_shop')
  ),
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  provider_reference text,
  status text not null default 'pending' check (
    status in ('pending', 'verification_requested', 'verified', 'cancelled')
  ),
  notes text,
  requested_by_message_id text,
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_commerce_payment_requests_notes_check check (
    notes is null or char_length(notes) <= 1000
  )
);

create index if not exists whatsapp_commerce_payment_requests_order_idx
on public.whatsapp_commerce_payment_requests (business_id, order_id, created_at desc);

create table if not exists public.whatsapp_commerce_notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  conversation_id uuid
    references public.communication_conversations(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  channel text not null check (channel in ('email', 'whatsapp', 'inbox')),
  event_type text not null check (
    event_type in ('order_created', 'payment_requested', 'payment_claimed', 'handoff_requested', 'order_status')
  ),
  recipient text,
  subject text,
  body text not null,
  status text not null default 'pending' check (
    status in ('pending', 'sent', 'failed', 'skipped')
  ),
  attempts integer not null default 0 check (attempts >= 0),
  idempotency_key text not null unique,
  provider_message_id text,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists whatsapp_commerce_notifications_pending_idx
on public.whatsapp_commerce_notifications (status, channel, created_at);

alter table public.whatsapp_commerce_settings enable row level security;
alter table public.whatsapp_commerce_sessions enable row level security;
alter table public.whatsapp_commerce_payment_requests enable row level security;
alter table public.whatsapp_commerce_notifications enable row level security;

revoke all on public.whatsapp_commerce_settings from anon, authenticated;
revoke all on public.whatsapp_commerce_sessions from anon, authenticated;
revoke all on public.whatsapp_commerce_payment_requests from anon, authenticated;
revoke all on public.whatsapp_commerce_notifications from anon, authenticated;

create or replace function public.whatsapp_commerce_get_settings(p_business_id uuid)
returns table (
  enabled boolean,
  greeting text,
  payment_methods jsonb,
  delivery_fee numeric,
  currency text,
  auto_reply boolean,
  handoff_enabled boolean,
  notification_email text,
  notify_on_order boolean,
  notify_on_payment boolean,
  notify_on_status boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null and coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Sign in to view WhatsApp commerce settings.'
      using errcode = '28000';
  end if;

  if auth.uid() is not null
     and not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  return query
  select
    coalesce(s.enabled, false),
    coalesce(s.greeting, 'Hi! I can help you browse products, answer questions and place an order.'),
    coalesce(s.payment_methods, '["pay_at_shop"]'::jsonb),
    coalesce(s.delivery_fee, 0),
    coalesce(s.currency, 'RWF'),
    coalesce(s.auto_reply, true),
    coalesce(s.handoff_enabled, true),
    s.notification_email,
    coalesce(s.notify_on_order, true),
    coalesce(s.notify_on_payment, true),
    coalesce(s.notify_on_status, true)
  from (select p_business_id as business_id) as requested
  left join public.whatsapp_commerce_settings s
    on s.business_id = requested.business_id;
end;
$$;

create or replace function public.whatsapp_commerce_upsert_settings(
  p_business_id uuid,
  p_enabled boolean,
  p_greeting text,
  p_payment_methods jsonb,
  p_delivery_fee numeric,
  p_currency text,
  p_auto_reply boolean,
  p_handoff_enabled boolean,
  p_notification_email text,
  p_notify_on_order boolean,
  p_notify_on_payment boolean,
  p_notify_on_status boolean
)
returns table (
  enabled boolean,
  greeting text,
  payment_methods jsonb,
  delivery_fee numeric,
  currency text,
  auto_reply boolean,
  handoff_enabled boolean,
  notification_email text,
  notify_on_order boolean,
  notify_on_payment boolean,
  notify_on_status boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_greeting text := btrim(coalesce(p_greeting, ''));
  v_methods jsonb := coalesce(p_payment_methods, '["pay_at_shop"]'::jsonb);
  v_currency text := upper(btrim(coalesce(p_currency, 'RWF')));
  v_email text := nullif(btrim(coalesce(p_notification_email, '')), '');
begin
  if auth.uid() is null and coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Sign in to update WhatsApp commerce settings.'
      using errcode = '28000';
  end if;

  if auth.uid() is not null
     and not public.has_business_role(
       p_business_id, array['owner', 'admin', 'manager']
     ) then
    raise exception 'You do not have permission to update WhatsApp commerce settings.'
      using errcode = '42501';
  end if;

  if char_length(v_greeting) < 1 or char_length(v_greeting) > 1000 then
    raise exception 'The greeting must be between 1 and 1000 characters.'
      using errcode = '22023';
  end if;

  if jsonb_typeof(v_methods) <> 'array'
     or jsonb_array_length(v_methods) < 1
     or jsonb_array_length(v_methods) > 10
     or exists (
       select 1
       from jsonb_array_elements_text(v_methods) as method(value)
       where value not in ('mtn_momo', 'airtel_money', 'bank_transfer', 'pay_at_shop')
     ) then
    raise exception 'Choose at least one supported payment method.'
      using errcode = '22023';
  end if;

  if coalesce(p_delivery_fee, -1) < 0 then
    raise exception 'The delivery fee cannot be negative.'
      using errcode = '22023';
  end if;

  if v_currency !~ '^[A-Z]{3}$' then
    raise exception 'Choose a valid three-letter currency.'
      using errcode = '22023';
  end if;

  if v_email is not null and v_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid notification email address.'
      using errcode = '22023';
  end if;

  insert into public.whatsapp_commerce_settings (
    business_id,
    enabled,
    greeting,
    payment_methods,
    delivery_fee,
    currency,
    auto_reply,
    handoff_enabled,
    notification_email,
    notify_on_order,
    notify_on_payment,
    notify_on_status,
    updated_at
  )
  values (
    p_business_id,
    coalesce(p_enabled, false),
    v_greeting,
    v_methods,
    round(coalesce(p_delivery_fee, 0), 2),
    v_currency,
    coalesce(p_auto_reply, true),
    coalesce(p_handoff_enabled, true),
    v_email,
    coalesce(p_notify_on_order, true),
    coalesce(p_notify_on_payment, true),
    coalesce(p_notify_on_status, true),
    now()
  )
  on conflict (business_id) do update
  set
    enabled = excluded.enabled,
    greeting = excluded.greeting,
    payment_methods = excluded.payment_methods,
    delivery_fee = excluded.delivery_fee,
    currency = excluded.currency,
    auto_reply = excluded.auto_reply,
    handoff_enabled = excluded.handoff_enabled,
    notification_email = excluded.notification_email,
    notify_on_order = excluded.notify_on_order,
    notify_on_payment = excluded.notify_on_payment,
    notify_on_status = excluded.notify_on_status,
    updated_at = now();

  return query
  select *
  from public.whatsapp_commerce_get_settings(p_business_id);
end;
$$;

create or replace function public.whatsapp_commerce_send_context(p_conversation_id uuid)
returns table (
  conversation_id uuid,
  business_id uuid,
  connection_id uuid,
  recipient text,
  display_name text,
  customer_name text,
  customer_phone text,
  customer_email text,
  access_token text,
  phone_number_id text,
  service_window_open boolean,
  opted_out boolean,
  handoff_active boolean,
  settings jsonb
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_conversation public.communication_conversations;
  v_connection_status text;
  v_opted_out boolean := false;
  v_window_open boolean;
  v_token record;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This WhatsApp commerce function is server-only.'
      using errcode = '42501';
  end if;

  select c.* into v_conversation
  from public.communication_conversations c
  where c.id = p_conversation_id;

  if not found then
    raise exception 'Conversation not found.'
      using errcode = '22023';
  end if;

  select bcc.status into v_connection_status
  from public.business_channel_connections bcc
  where bcc.id = v_conversation.connection_id;

  if coalesce(v_connection_status, '') <> 'connected' then
    raise exception 'The WhatsApp channel is not connected.'
      using errcode = '22023';
  end if;

  select coalesce(o.opted_out, false) into v_opted_out
  from public.communication_opt_outs o
  where o.business_id = v_conversation.business_id
    and o.channel = v_conversation.channel
    and o.external_customer_id = v_conversation.external_customer_id
  order by o.created_at desc, o.id desc
  limit 1;

  v_window_open := v_conversation.last_incoming_at is not null
    and v_conversation.last_incoming_at > now() - interval '24 hours';

  select * into v_token
  from public.communication_get_channel_token(v_conversation.connection_id)
  limit 1;

  if not found or coalesce(v_token.access_token, '') = '' then
    raise exception 'WhatsApp access token is unavailable.'
      using errcode = '503';
  end if;

  return query
  select
    v_conversation.id,
    v_conversation.business_id,
    v_conversation.connection_id,
    v_conversation.external_customer_id,
    v_conversation.display_name,
    customer.full_name,
    customer.phone,
    customer.email,
    v_token.access_token,
    v_token.phone_number_id,
    v_window_open,
    coalesce(v_opted_out, false),
    v_conversation.assigned_to is not null or v_conversation.status = 'assigned',
    to_jsonb(settings_row)
  from public.whatsapp_commerce_get_settings(v_conversation.business_id) as settings_row
  left join public.customers customer
    on customer.id = v_conversation.customer_id
   and customer.business_id = v_conversation.business_id;
end;
$$;

create or replace function public.whatsapp_commerce_queue_outbound(
  p_conversation_id uuid,
  p_text_content text,
  p_client_request_id uuid,
  p_metadata jsonb default '{}'::jsonb
)
returns table (
  message_id uuid,
  recipient text,
  duplicate boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_conversation public.communication_conversations;
  v_connection public.business_channel_connections;
  v_existing public.communication_messages;
  v_message public.communication_messages;
  v_text text := nullif(btrim(coalesce(p_text_content, '')), '');
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This WhatsApp commerce function is server-only.'
      using errcode = '42501';
  end if;

  if v_text is null or p_client_request_id is null then
    raise exception 'A message and client request id are required.'
      using errcode = '22023';
  end if;

  select c.* into v_conversation
  from public.communication_conversations c
  where c.id = p_conversation_id
  for update;

  if not found then
    raise exception 'Conversation not found.'
      using errcode = '22023';
  end if;

  select m.* into v_existing
  from public.communication_messages m
  where m.business_id = v_conversation.business_id
    and m.direction = 'outbound'
    and m.client_request_id = p_client_request_id;

  if found then
    return query
    select v_existing.id, v_conversation.external_customer_id, true;
    return;
  end if;

  select bcc.* into v_connection
  from public.business_channel_connections bcc
  where bcc.id = v_conversation.connection_id
    and bcc.business_id = v_conversation.business_id
    and bcc.channel = 'whatsapp'
    and bcc.status = 'connected';

  if not found then
    raise exception 'The WhatsApp channel is not connected.'
      using errcode = '22023';
  end if;

  insert into public.communication_messages (
    business_id,
    conversation_id,
    connection_id,
    direction,
    message_type,
    text_content,
    status,
    client_request_id,
    occurred_at,
    metadata,
    created_at,
    updated_at
  )
  values (
    v_conversation.business_id,
    v_conversation.id,
    v_connection.id,
    'outbound',
    'text',
    v_text,
    'queued',
    p_client_request_id,
    now(),
    coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object('source', 'whatsapp_commerce'),
    now(),
    now()
  )
  returning * into v_message;

  update public.communication_conversations c
  set last_outgoing_at = now(),
      last_message_at = now(),
      updated_at = now()
  where c.id = p_conversation_id;

  return query
  select v_message.id, v_conversation.external_customer_id, false;
end;
$$;

create or replace function public.whatsapp_commerce_finalize_outbound(
  p_message_id uuid,
  p_provider_message_id text,
  p_status text default 'sent',
  p_metadata jsonb default '{}'::jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_message public.communication_messages;
  v_provider_id text := nullif(btrim(coalesce(p_provider_message_id, '')), '');
  v_status_name text := lower(btrim(coalesce(p_status, 'sent')));
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This WhatsApp commerce function is server-only.'
      using errcode = '42501';
  end if;

  if v_provider_id is null or v_status_name not in ('sent', 'delivered', 'read') then
    raise exception 'A provider message id and valid status are required.'
      using errcode = '22023';
  end if;

  select m.* into v_message
  from public.communication_messages m
  where m.id = p_message_id
  for update;

  if not found
     or v_message.direction <> 'outbound'
     or v_message.status <> 'queued' then
    return false;
  end if;

  update public.communication_messages m
  set status = v_status_name,
      provider_message_id = v_provider_id,
      provider_status = v_status_name,
      sent_at = now(),
      delivered_at = case when v_status_name in ('delivered', 'read') then now() else m.delivered_at end,
      read_at = case when v_status_name = 'read' then now() else m.read_at end,
      metadata = m.metadata || coalesce(p_metadata, '{}'::jsonb),
      updated_at = now()
  where m.id = p_message_id;

  return true;
end;
$$;

create or replace function public.whatsapp_commerce_fail_outbound(
  p_message_id uuid,
  p_error_code text,
  p_error_message text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This WhatsApp commerce function is server-only.'
      using errcode = '42501';
  end if;

  update public.communication_messages m
  set status = 'failed',
      error_code = left(btrim(coalesce(p_error_code, 'META_API_ERROR')), 120),
      error_message = left(btrim(coalesce(p_error_message, 'The message could not be sent.')), 1000),
      failed_at = now(),
      updated_at = now()
  where m.id = p_message_id
    and m.direction = 'outbound'
    and m.status = 'queued';

  return found;
end;
$$;

create or replace function public.whatsapp_commerce_handoff(
  p_conversation_id uuid,
  p_reason text default 'Customer requested a person'
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This WhatsApp commerce function is server-only.'
      using errcode = '42501';
  end if;

  update public.communication_conversations c
  set status = 'assigned',
      metadata = c.metadata || jsonb_build_object(
        'handoffRequested', true,
        'handoffReason', left(btrim(coalesce(p_reason, 'Customer requested a person')), 500),
        'handoffAt', now()
      ),
      updated_at = now()
  where c.id = p_conversation_id;

  return found;
end;
$$;

create or replace function public.whatsapp_commerce_create_payment_request(
  p_business_id uuid,
  p_session_id uuid,
  p_order_id uuid,
  p_order_number text,
  p_method text,
  p_amount numeric,
  p_currency text,
  p_provider_reference text,
  p_requested_by_message_id text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_method text := lower(btrim(coalesce(p_method, '')));
  v_request_id uuid;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This WhatsApp commerce function is server-only.'
      using errcode = '42501';
  end if;

  if v_method not in ('mtn_momo', 'airtel_money', 'bank_transfer', 'pay_at_shop') then
    raise exception 'Choose a supported payment method.'
      using errcode = '22023';
  end if;

  if coalesce(p_amount, 0) <= 0 then
    raise exception 'The payment amount must be greater than zero.'
      using errcode = '22023';
  end if;

  insert into public.whatsapp_commerce_payment_requests (
    business_id,
    session_id,
    order_id,
    order_number,
    method,
    amount,
    currency,
    provider_reference,
    requested_by_message_id,
    notes
  )
  values (
    p_business_id,
    p_session_id,
    p_order_id,
    p_order_number,
    v_method,
    round(p_amount, 2),
    upper(btrim(coalesce(p_currency, 'RWF'))),
    nullif(btrim(coalesce(p_provider_reference, '')), ''),
    nullif(btrim(coalesce(p_requested_by_message_id, '')), ''),
    case when v_method = 'pay_at_shop'
      then 'Payment will be verified by the business when the customer pays at the shop.'
      else 'Payment is awaiting provider or staff verification.'
    end
  )
  returning id into v_request_id;

  return v_request_id;
end;
$$;

create or replace function public.whatsapp_commerce_enqueue_notification(
  p_business_id uuid,
  p_conversation_id uuid,
  p_order_id uuid,
  p_channel text,
  p_event_type text,
  p_recipient text,
  p_subject text,
  p_body text,
  p_idempotency_key text,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This WhatsApp commerce function is server-only.'
      using errcode = '42501';
  end if;

  if nullif(btrim(coalesce(p_body, '')), '') is null
     or nullif(btrim(coalesce(p_idempotency_key, '')), '') is null then
    raise exception 'A notification body and idempotency key are required.'
      using errcode = '22023';
  end if;

  insert into public.whatsapp_commerce_notifications (
    business_id,
    conversation_id,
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
    p_business_id,
    p_conversation_id,
    p_order_id,
    lower(btrim(coalesce(p_channel, 'inbox'))),
    lower(btrim(coalesce(p_event_type, 'order_created'))),
    nullif(btrim(coalesce(p_recipient, '')), ''),
    nullif(btrim(coalesce(p_subject, '')), ''),
    btrim(p_body),
    btrim(p_idempotency_key),
    coalesce(p_metadata, '{}'::jsonb)
  )
  on conflict (idempotency_key) do nothing
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.whatsapp_commerce_mark_notification(
  p_idempotency_key text,
  p_status text,
  p_provider_message_id text default null,
  p_error_message text default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text := lower(btrim(coalesce(p_status, 'sent')));
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This WhatsApp commerce function is server-only.'
      using errcode = '42501';
  end if;

  if v_status not in ('pending', 'sent', 'failed', 'skipped') then
    raise exception 'Choose a valid notification status.'
      using errcode = '22023';
  end if;

  update public.whatsapp_commerce_notifications n
  set status = v_status,
      provider_message_id = coalesce(nullif(btrim(coalesce(p_provider_message_id, '')), ''), n.provider_message_id),
      error_message = nullif(btrim(coalesce(p_error_message, '')), ''),
      attempts = case when v_status = 'pending' then n.attempts else n.attempts + 1 end,
      sent_at = case when v_status = 'sent' then now() else n.sent_at end,
      updated_at = now()
  where n.idempotency_key = btrim(p_idempotency_key);

  return found;
end;
$$;

create or replace function public.ai_search_products(
  p_business_id uuid,
  p_query text default '',
  p_limit integer default 8
)
returns jsonb
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_query text := lower(btrim(coalesce(p_query, '')));
  v_limit integer := least(greatest(coalesce(p_limit, 8), 1), 20);
  v_price_text text;
  v_max_price numeric;
  v_terms text[];
  v_result jsonb;
begin
  if auth.uid() is null and coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'You do not have access to this workspace.'
      using errcode = '28000';
  end if;

  if auth.uid() is not null and not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  v_price_text := (
    regexp_match(
      v_query,
      '(?:under|below|less than|cheaper than|at most|max)[^0-9]{0,12}([0-9][0-9,]*(?:\.[0-9]+)?)'
    )
  )[1];

  if v_price_text is not null then
    v_max_price := replace(v_price_text, ',', '')::numeric;
  end if;

  v_terms := array(
    select distinct token
    from regexp_split_to_table(v_query, '[^[:alnum:]]+') as token
    where length(token) > 2
      and token <> all(array[
        'the', 'and', 'for', 'with', 'under', 'below', 'less', 'than', 'show',
        'me', 'do', 'you', 'have', 'what', 'is', 'are', 'my', 'any', 'please',
        'can', 'get', 'about', 'much', 'cost', 'price', 'prices'
      ])
  );

  with units as (
    select
      p.id as product_id,
      p.price as unit_price,
      null::uuid as variant_id,
      coalesce(i.is_tracked, false) as is_tracked,
      coalesce(i.available_quantity, 0) as available_quantity
    from public.products p
    left join public.inventory_items i
      on i.business_id = p.business_id
     and i.product_id = p.id
     and i.variant_id is null
    where p.business_id = p_business_id
      and p.status = 'active'
      and p.storefront_visible
      and (v_max_price is null or p.price <= v_max_price)

    union all

    select
      p.id as product_id,
      coalesce(v.price_override, p.price) as unit_price,
      v.id as variant_id,
      coalesce(i.is_tracked, false) as is_tracked,
      coalesce(i.available_quantity, 0) as available_quantity
    from public.products p
    join public.product_variants v
      on v.business_id = p.business_id
     and v.product_id = p.id
     and v.status = 'active'
    left join public.inventory_items i
      on i.business_id = p.business_id
     and i.product_id = p.id
     and i.variant_id = v.id
    where p.business_id = p_business_id
      and p.status = 'active'
      and p.storefront_visible
      and (v_max_price is null or coalesce(v.price_override, p.price) <= v_max_price)
  ),
  product_units as (
    select
      u.product_id,
      min(u.unit_price) as price,
      max(u.unit_price) as max_price,
      bool_or(u.variant_id is not null) as has_variants,
      bool_or(case when not u.is_tracked then true else u.available_quantity > 0 end) as is_available,
      bool_or(u.is_tracked) as has_tracked
    from units u
    group by u.product_id
  ),
  scored as (
    select
      p.id,
      p.name,
      p.description,
      p.sku,
      pu.price as effective_price,
      pu.max_price,
      pu.has_variants,
      pu.is_available,
      pu.has_tracked,
      p.currency,
      c.name as category_name,
      br.name as brand_name,
      (
        case when v_query = '' then 1 else 0 end
        + case when p.id::text = v_query then 30 else 0 end
        + case when p.name ilike '%' || v_query || '%' then 10 else 0 end
        + case when coalesce(p.sku, '') ilike '%' || v_query || '%' then 5 else 0 end
        + (
          select count(*) * 3
          from unnest(v_terms) as term
          where p.name ilike '%' || term || '%'
             or coalesce(p.description, '') ilike '%' || term || '%'
             or coalesce(p.sku, '') ilike '%' || term || '%'
             or coalesce(c.name, '') ilike '%' || term || '%'
             or coalesce(br.name, '') ilike '%' || term || '%'
             or exists (
               select 1
               from public.product_variants vv
               where vv.business_id = p.business_id
                 and vv.product_id = p.id
                 and vv.status = 'active'
                 and (vv.name ilike '%' || term || '%' or coalesce(vv.sku, '') ilike '%' || term || '%')
             )
             or exists (
               select 1
               from public.product_attribute_values pav
               where pav.business_id = p.business_id
                 and pav.product_id = p.id
                 and coalesce(pav.value_text, '') ilike '%' || term || '%'
             )
        )
      ) as score
    from product_units pu
    join public.products p
      on p.id = pu.product_id
     and p.business_id = p_business_id
    left join public.categories c
      on c.id = p.category_id
     and c.business_id = p.business_id
    left join public.brands br
      on br.id = p.brand_id
     and br.business_id = p.business_id
    where v_query = ''
       or v_query = p.id::text
       or p.name ilike '%' || v_query || '%'
       or coalesce(p.description, '') ilike '%' || v_query || '%'
       or coalesce(p.sku, '') ilike '%' || v_query || '%'
       or coalesce(c.name, '') ilike '%' || v_query || '%'
       or coalesce(br.name, '') ilike '%' || v_query || '%'
       or exists (
         select 1
         from unnest(v_terms) as term
         where p.name ilike '%' || term || '%'
            or coalesce(p.description, '') ilike '%' || term || '%'
            or coalesce(p.sku, '') ilike '%' || term || '%'
            or coalesce(c.name, '') ilike '%' || term || '%'
            or coalesce(br.name, '') ilike '%' || term || '%'
            or exists (
              select 1
              from public.product_variants vv
              where vv.business_id = p.business_id
                and vv.product_id = p.id
                and vv.status = 'active'
                and (vv.name ilike '%' || term || '%' or coalesce(vv.sku, '') ilike '%' || term || '%')
            )
            or exists (
              select 1
              from public.product_attribute_values pav
              where pav.business_id = p.business_id
                and pav.product_id = p.id
                and coalesce(pav.value_text, '') ilike '%' || term || '%'
            )
       )
  ),
  ranked as (
    select *
    from scored
    order by score desc, name asc, id asc
    limit v_limit
  )
  select jsonb_build_object(
    'products', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'name', r.name,
            'description', r.description,
            'sku', r.sku,
            'price', r.effective_price,
            'maxPrice', r.max_price,
            'priceFrom', r.max_price > r.effective_price,
            'currency', r.currency,
            'category', r.category_name,
            'brand', r.brand_name,
            'availability', case
              when not r.has_tracked then 'untracked'
              when r.is_available then 'in_stock'
              else 'out_of_stock'
            end,
            'variants', coalesce(
              (
                select jsonb_agg(
                  jsonb_build_object(
                    'id', v.id,
                    'name', v.name,
                    'sku', v.sku,
                    'price', coalesce(v.price_override, r.effective_price),
                    'availability', case
                      when not coalesce(i.is_tracked, false) then 'untracked'
                      when i.available_quantity > 0 then 'in_stock'
                      else 'out_of_stock'
                    end,
                    'availableQuantity', case when coalesce(i.is_tracked, false) then i.available_quantity else null end
                  )
                  order by v.sort_order, v.name, v.id
                )
                from public.product_variants v
                left join public.inventory_items i
                  on i.business_id = v.business_id
                 and i.product_id = v.product_id
                 and i.variant_id = v.id
                where v.business_id = p_business_id
                  and v.product_id = r.id
                  and v.status = 'active'
              ),
              '[]'::jsonb
            ),
            'images', coalesce(
              (
                select jsonb_agg(
                  jsonb_build_object(
                    'path', pi.storage_path,
                    'alt', pi.alt_text,
                    'isPrimary', pi.is_primary,
                    'sortOrder', pi.sort_order
                  )
                  order by pi.is_primary desc, pi.sort_order asc, pi.created_at asc
                )
                from public.product_images pi
                where pi.business_id = p_business_id
                  and pi.product_id = r.id
              ),
              '[]'::jsonb
            ),
            'attributes', coalesce(
              (
                select jsonb_object_agg(
                  pa.name,
                  coalesce(pav.value_text, pav.value_number::text, pav.value_boolean::text)
                )
                from public.product_attribute_values pav
                join public.product_attributes pa
                  on pa.id = pav.attribute_id
                 and pa.business_id = pav.business_id
                where pav.business_id = p_business_id
                  and pav.product_id = r.id
                  and pav.variant_id is null
              ),
              '{}'::jsonb
            ),
            'score', r.score
          )
          order by r.score desc, r.name asc, r.id asc
        )
        from ranked r
      ),
      '[]'::jsonb
    ),
    'totalCount', (select count(*) from scored),
    'query', v_query,
    'businessId', p_business_id,
    'maxPriceFilter', v_max_price
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.whatsapp_commerce_get_settings(uuid) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_upsert_settings(uuid, boolean, text, jsonb, numeric, text, boolean, boolean, text, boolean, boolean, boolean) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_send_context(uuid) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_queue_outbound(uuid, text, uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_finalize_outbound(uuid, text, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_fail_outbound(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_handoff(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_create_payment_request(uuid, uuid, uuid, text, text, numeric, text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_enqueue_notification(uuid, uuid, uuid, text, text, text, text, text, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.whatsapp_commerce_mark_notification(text, text, text, text) from public, anon, authenticated, service_role;

grant execute on function public.whatsapp_commerce_get_settings(uuid) to authenticated, service_role;
grant execute on function public.whatsapp_commerce_upsert_settings(uuid, boolean, text, jsonb, numeric, text, boolean, boolean, text, boolean, boolean, boolean) to authenticated, service_role;
grant execute on function public.whatsapp_commerce_send_context(uuid) to service_role;
grant execute on function public.whatsapp_commerce_queue_outbound(uuid, text, uuid, jsonb) to service_role;
grant execute on function public.whatsapp_commerce_finalize_outbound(uuid, text, text, jsonb) to service_role;
grant execute on function public.whatsapp_commerce_fail_outbound(uuid, text, text) to service_role;
grant execute on function public.whatsapp_commerce_handoff(uuid, text) to service_role;
grant execute on function public.whatsapp_commerce_create_payment_request(uuid, uuid, uuid, text, text, numeric, text, text, text) to service_role;
grant execute on function public.whatsapp_commerce_enqueue_notification(uuid, uuid, uuid, text, text, text, text, text, text, jsonb) to service_role;
grant execute on function public.whatsapp_commerce_mark_notification(text, text, text, text) to service_role;
