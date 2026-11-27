alter table public.workspace_onboarding_progress
  add column if not exists type_answers jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'workspace_onboarding_progress_type_answers_object'
      and conrelid = 'public.workspace_onboarding_progress'::regclass
  ) then
    alter table public.workspace_onboarding_progress
      add constraint workspace_onboarding_progress_type_answers_object
      check (jsonb_typeof(type_answers) = 'object');
  end if;
end;
$$;

create or replace function public.workspace_set_onboarding_answers(
  p_business_id uuid,
  p_answers jsonb
)
returns public.workspace_onboarding_progress
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_allowed jsonb := '{
    "primaryGoal": ["grow_sales", "reduce_manual_work", "know_numbers", "serve_more_customers", "control_stock"],
    "mainPainPoint": ["slow_response", "stockouts", "unpaid_orders", "poor_visibility", "manual_notes"],
    "customerVolume": ["under_50", "50_to_200", "200_to_1000", "over_1000"],
    "teamSize": ["solo", "small_team", "growing_team", "multi_branch"],
    "primaryChannel": ["whatsapp", "physical_shop", "social_media", "phone", "online_store"],
    "stockModel": ["fast_moving", "fashion", "mixed"],
    "storefrontPriority": ["yes", "not_yet", "unsure"],
    "pricingModel": ["fixed", "negotiable", "contract"],
    "quoteFrequency": ["daily", "weekly", "monthly"],
    "supplierCount": ["one", "few", "many"],
    "deliveryModel": ["pickup", "own_delivery", "third_party"],
    "serviceCategory": ["clinic", "salon", "repair", "professional", "other"],
    "bookingLoad": ["few_per_day", "many_per_day", "weekly", "seasonal"],
    "noShowConcern": ["yes", "no", "sometimes"]
  }'::jsonb;
  v_key text;
  v_value jsonb;
  v_value_text text;
  v_result public.workspace_onboarding_progress;
begin
  if auth.uid() is null then
    raise exception 'You must sign in to save onboarding answers.'
      using errcode = '28000';
  end if;

  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  if not public.has_business_role(p_business_id, array['owner', 'admin', 'manager']) then
    raise exception 'Only workspace owners, admins and managers can save onboarding answers.'
      using errcode = '42501';
  end if;

  if coalesce(jsonb_typeof(p_answers), '') <> 'object' then
    raise exception 'Onboarding answers must be an object.'
      using errcode = '22023';
  end if;

  if (select count(*) from jsonb_object_keys(p_answers)) > 20 then
    raise exception 'Too many onboarding answers.'
      using errcode = '22023';
  end if;

  for v_key, v_value in select entry.key, entry.value from jsonb_each(p_answers) as entry(key, value) loop
    if not (v_allowed ? v_key) then
      raise exception 'Unknown onboarding question: %.', v_key
        using errcode = '22023';
    end if;

    if jsonb_typeof(v_value) <> 'string' then
      raise exception 'Onboarding answers must be text values.'
        using errcode = '22023';
    end if;

    v_value_text := v_value #>> '{}';
    if length(v_value_text) > 40 or not (v_allowed -> v_key ? v_value_text) then
      raise exception 'Invalid answer for onboarding question: %.', v_key
        using errcode = '22023';
    end if;
  end loop;

  insert into public.workspace_onboarding_progress (business_id, type_answers, updated_at)
  values (p_business_id, p_answers, now())
  on conflict (business_id) do update
    set type_answers = excluded.type_answers,
        updated_at = now()
  returning * into v_result;

  return v_result;
end;
$$;

revoke all on function public.workspace_set_onboarding_answers(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.workspace_set_onboarding_answers(uuid, jsonb) to authenticated, service_role;

create or replace function public.ai_get_assistant_access_v2(p_business_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_access jsonb;
  v_business_type text;
  v_answers jsonb;
begin
  v_access := public.ai_get_assistant_access(p_business_id);

  select b.business_type into v_business_type
  from public.businesses b
  where b.id = p_business_id;

  select coalesce(progress.type_answers, '{}'::jsonb) into v_answers
  from public.workspace_onboarding_progress progress
  where progress.business_id = p_business_id;

  return v_access || jsonb_build_object(
    'businessType', coalesce(v_business_type, 'retail'),
    'onboardingAnswers', coalesce(v_answers, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.ai_get_assistant_access_v2(uuid) from public, anon, authenticated, service_role;
grant execute on function public.ai_get_assistant_access_v2(uuid) to authenticated, service_role;

create or replace function public.whatsapp_commerce_send_context_v2(p_conversation_id uuid)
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
begin
  return query
  select
    context_row.conversation_id,
    context_row.business_id,
    context_row.connection_id,
    context_row.recipient,
    context_row.display_name,
    context_row.customer_name,
    context_row.customer_phone,
    context_row.customer_email,
    context_row.access_token,
    context_row.phone_number_id,
    context_row.service_window_open,
    context_row.opted_out,
    context_row.handoff_active,
    coalesce(context_row.settings, '{}'::jsonb) || jsonb_build_object(
      'business_type', coalesce(business_row.business_type, 'retail'),
      'modules', jsonb_build_object(
        'storefront', public.workspace_module_enabled(context_row.business_id, 'storefront'),
        'image_search', public.workspace_module_enabled(context_row.business_id, 'image_search'),
        'bookings', public.workspace_module_enabled(context_row.business_id, 'bookings'),
        'wholesale_pricing', public.workspace_module_enabled(context_row.business_id, 'wholesale_pricing'),
        'supplier_orders', public.workspace_module_enabled(context_row.business_id, 'supplier_orders')
      )
    )
  from public.whatsapp_commerce_send_context(p_conversation_id) as context_row
  left join public.businesses business_row on business_row.id = context_row.business_id;
end;
$$;

revoke all on function public.whatsapp_commerce_send_context_v2(uuid) from public, anon, authenticated, service_role;
grant execute on function public.whatsapp_commerce_send_context_v2(uuid) to service_role;
