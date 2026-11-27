do $$
declare
  constraint_row record;
begin
  for constraint_row in
    select conname
    from pg_constraint
    where conrelid = 'public.super_admin_actions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%action%'
  loop
    execute format(
      'alter table public.super_admin_actions drop constraint %I',
      constraint_row.conname
    );
  end loop;
end $$;

alter table public.super_admin_actions
add constraint super_admin_actions_action_check
check (
  action in (
    'grant',
    'revoke',
    'list_businesses',
    'platform_grant',
    'platform_revoke',
    'support_session_start',
    'support_session_end',
    'sensitive_read',
    'business_status_change',
    'business_update',
    'user_status_change',
    'role_change',
    'ai_config_change',
    'integration_config_change',
    'payment_investigation',
    'storefront_status_change',
    'audit_read',
    'onboarding_read',
    'onboarding_update',
    'onboarding_note',
    'onboarding_retry',
    'onboarding_activation'
  )
);

insert into public.platform_permissions (code, label, category, sensitive) values
  ('platform.onboarding.read', 'View merchant onboarding cases', 'support', true),
  ('platform.onboarding.manage', 'Manage merchant onboarding cases', 'support', true)
on conflict (code) do update
set label = excluded.label,
    category = excluded.category,
    sensitive = excluded.sensitive;

insert into public.platform_role_permissions (role_code, permission_code)
select 'super_admin', code
from public.platform_permissions
where code in ('platform.onboarding.read', 'platform.onboarding.manage')
on conflict do nothing;

insert into public.platform_role_permissions (role_code, permission_code) values
  ('platform_operations', 'platform.onboarding.read'),
  ('platform_operations', 'platform.onboarding.manage'),
  ('support_agent', 'platform.onboarding.read'),
  ('support_agent', 'platform.onboarding.manage')
on conflict do nothing;

create table if not exists public.merchant_onboarding_cases (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  stage text not null default 'discovery' check (
    stage in (
      'discovery', 'catalogue', 'storefront', 'whatsapp',
      'verification', 'needs_attention', 'activated', 'blocked'
    )
  ),
  priority text not null default 'normal' check (
    priority in ('low', 'normal', 'high', 'urgent')
  ),
  assigned_to uuid references auth.users(id) on delete set null,
  owner_authorization text not null default 'not_requested' check (
    owner_authorization in ('not_requested', 'requested', 'approved', 'declined')
  ),
  failure_reason text,
  notes text,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint merchant_onboarding_cases_failure_reason_check
    check (failure_reason is null or char_length(failure_reason) <= 1000),
  constraint merchant_onboarding_cases_notes_check
    check (notes is null or char_length(notes) <= 2000)
);

create table if not exists public.merchant_onboarding_notes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  author_user_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists merchant_onboarding_cases_stage_idx
on public.merchant_onboarding_cases (stage, priority);

create index if not exists merchant_onboarding_cases_assigned_idx
on public.merchant_onboarding_cases (assigned_to)
where assigned_to is not null;

create index if not exists merchant_onboarding_notes_business_idx
on public.merchant_onboarding_notes (business_id, created_at desc);

drop trigger if exists merchant_onboarding_cases_set_updated_at
on public.merchant_onboarding_cases;

create trigger merchant_onboarding_cases_set_updated_at
before update on public.merchant_onboarding_cases
for each row execute function public.set_updated_at();

alter table public.merchant_onboarding_cases enable row level security;
alter table public.merchant_onboarding_notes enable row level security;

revoke all on public.merchant_onboarding_cases from anon, authenticated;
revoke all on public.merchant_onboarding_notes from anon, authenticated;

create or replace function public.platform_list_onboarding_progress(
  p_search text default null,
  p_stage text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  business_id uuid,
  business_name text,
  business_slug text,
  owner_email_masked text,
  stage text,
  priority text,
  assigned_to uuid,
  assigned_to_name text,
  whatsapp_path text,
  whatsapp_status text,
  owner_approved_migration boolean,
  owner_authorization text,
  core_activated boolean,
  activated_at timestamptz,
  store_status text,
  visible_product_count bigint,
  product_image_count bigint,
  whatsapp_connection_status text,
  ai_enabled boolean,
  failure_reason text,
  notes text,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_search text := nullif(lower(btrim(coalesce(p_search, ''))), '');
  v_stage text := nullif(lower(btrim(coalesce(p_stage, ''))), '');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not public.has_platform_permission('platform.onboarding.read') then
    raise exception 'You do not have permission to view merchant onboarding cases.'
      using errcode = '42501';
  end if;

  if v_stage is not null and v_stage not in (
    'discovery', 'catalogue', 'storefront', 'whatsapp',
    'verification', 'needs_attention', 'activated', 'blocked'
  ) then
    raise exception 'Choose a supported onboarding stage.'
      using errcode = '22023';
  end if;

  perform public.log_platform_action(
    'sensitive_read',
    'platform.onboarding.read',
    null,
    null,
    'merchant_onboarding_cases',
    null,
    jsonb_build_object('scope', 'directory', 'filtered', v_search is not null),
    null,
    null
  );

  return query
  select
    b.id,
    b.name,
    b.slug,
    case
      when owner.email is null then null
      when strpos(owner.email, '@') > 0
        then left(split_part(owner.email, '@', 1), 2)
          || '***@' || split_part(owner.email, '@', 2)
      else '***'
    end,
    coalesce(c.stage, 'discovery'),
    coalesce(c.priority, 'normal'),
    c.assigned_to,
    assignee.full_name,
    pr.whatsapp_path,
    pr.whatsapp_status,
    coalesce(pr.owner_approved_migration, false),
    c.owner_authorization,
    coalesce(pr.core_activated, true),
    c.activated_at,
    coalesce(s.status, 'missing'),
    (
      select count(*)
      from public.products prod
      where prod.business_id = b.id
        and prod.status = 'active'
        and prod.storefront_visible
    )::bigint,
    (
      select count(*)
      from public.product_images pi
      where pi.business_id = b.id
        and exists (
          select 1
          from public.media_assets ma
          where ma.business_id = pi.business_id
            and ma.status = 'ready'
            and ma.provider_file_id = pi.storage_path
        )
    )::bigint,
    coalesce((
      select conn.status
      from public.business_channel_connections conn
      where conn.business_id = b.id
        and conn.channel = 'whatsapp'
      order by conn.updated_at desc
      limit 1
    ), 'missing'),
    coalesce(ai.enabled, false),
    c.failure_reason,
    c.notes,
    coalesce(c.updated_at, pr.updated_at, b.updated_at)
  from public.businesses b
  left join public.merchant_onboarding_cases c on c.business_id = b.id
  left join public.workspace_onboarding_progress pr on pr.business_id = b.id
  left join public.stores s on s.business_id = b.id
  left join public.ai_assistant_settings ai on ai.business_id = b.id
  left join public.profiles assignee on assignee.id = c.assigned_to
  left join lateral (
    select u.email
    from public.business_members bm
    join auth.users u on u.id = bm.user_id
    where bm.business_id = b.id
      and bm.role = 'owner'
    order by bm.created_at asc
    limit 1
  ) owner on true
  where (
    v_search is null
    or lower(b.name) like '%' || v_search || '%'
    or lower(b.slug) like '%' || v_search || '%'
    or b.id::text like '%' || v_search || '%'
    or lower(coalesce(owner.email, '')) like '%' || v_search || '%'
  )
  and (v_stage is null or coalesce(c.stage, 'discovery') = v_stage)
  order by coalesce(c.updated_at, pr.updated_at, b.updated_at) desc
  limit v_limit
  offset v_offset;
end;
$$;

create or replace function public.platform_get_onboarding_progress(p_business_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_business public.businesses;
  v_case public.merchant_onboarding_cases;
  v_progress public.workspace_onboarding_progress;
  v_notes jsonb;
  v_audit jsonb;
  v_owner_email text;
begin
  if not public.has_platform_permission('platform.onboarding.read') then
    raise exception 'You do not have permission to view merchant onboarding cases.'
      using errcode = '42501';
  end if;

  select * into v_business
  from public.businesses
  where id = p_business_id;

  if not found then
    raise exception 'Business not found.'
      using errcode = '22023';
  end if;

  insert into public.workspace_onboarding_progress (business_id)
  values (p_business_id)
  on conflict (business_id) do nothing;

  insert into public.merchant_onboarding_cases (business_id)
  values (p_business_id)
  on conflict (business_id) do nothing;

  select * into v_case
  from public.merchant_onboarding_cases
  where business_id = p_business_id;

  select * into v_progress
  from public.workspace_onboarding_progress
  where business_id = p_business_id;

  select u.email into v_owner_email
  from public.business_members bm
  join auth.users u on u.id = bm.user_id
  where bm.business_id = p_business_id
    and bm.role = 'owner'
  order by bm.created_at asc
  limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', note.id,
    'author', coalesce(profile.full_name, split_part(account.email, '@', 1), 'Platform staff'),
    'body', note.body,
    'created_at', note.created_at
  ) order by note.created_at desc), '[]'::jsonb)
  into v_notes
  from public.merchant_onboarding_notes note
  left join public.profiles profile on profile.id = note.author_user_id
  left join auth.users account on account.id = note.author_user_id
  where note.business_id = p_business_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'action', action.action,
    'justification', action.justification,
    'created_at', action.created_at
  ) order by action.created_at desc), '[]'::jsonb)
  into v_audit
  from (
    select sa.action, sa.justification, sa.created_at
    from public.super_admin_actions sa
    where sa.target_business_id = p_business_id
      and sa.action like 'onboarding_%'
    order by sa.created_at desc
    limit 20
  ) action;

  perform public.log_platform_action(
    'sensitive_read',
    'platform.onboarding.read',
    null,
    p_business_id,
    'merchant_onboarding_cases',
    p_business_id,
    jsonb_build_object('scope', 'detail'),
    null,
    null
  );

  return jsonb_build_object(
    'business', jsonb_build_object(
      'id', v_business.id,
      'name', v_business.name,
      'slug', v_business.slug,
      'country', v_business.country,
      'currency', v_business.currency,
      'owner_email_masked', case
        when v_owner_email is null then null
        when strpos(v_owner_email, '@') > 0
          then left(split_part(v_owner_email, '@', 1), 2)
            || '***@' || split_part(v_owner_email, '@', 2)
        else '***'
      end
    ),
    'case', to_jsonb(v_case),
    'progress', to_jsonb(v_progress),
    'diagnostics', jsonb_build_object(
      'store_status', coalesce((
        select s.status from public.stores s where s.business_id = p_business_id
      ), 'missing'),
      'visible_product_count', (
        select count(*) from public.products prod
        where prod.business_id = p_business_id
          and prod.status = 'active'
          and prod.storefront_visible
      ),
      'product_count', (
        select count(*) from public.products prod
        where prod.business_id = p_business_id
      ),
      'product_image_count', (
        select count(*) from public.product_images pi
        where pi.business_id = p_business_id
          and exists (
            select 1 from public.media_assets ma
            where ma.business_id = pi.business_id
              and ma.status = 'ready'
              and ma.provider_file_id = pi.storage_path
          )
      ),
      'whatsapp_connection_status', coalesce((
        select conn.status from public.business_channel_connections conn
        where conn.business_id = p_business_id
          and conn.channel = 'whatsapp'
        order by conn.updated_at desc
        limit 1
      ), 'missing'),
      'ai_enabled', coalesce((
        select ai.enabled from public.ai_assistant_settings ai
        where ai.business_id = p_business_id
      ), false),
      'image_jobs_pending', (
        select count(*) from public.image_processing_jobs job
        where job.business_id = p_business_id
          and job.status in ('pending', 'processing')
      )
    ),
    'notes', v_notes,
    'audit', v_audit
  );
end;
$$;

create or replace function public.platform_upsert_onboarding_case(
  p_business_id uuid,
  p_stage text default null,
  p_priority text default null,
  p_assigned_to uuid default null,
  p_clear_assigned_to boolean default false,
  p_owner_authorization text default null,
  p_failure_reason text default null,
  p_notes text default null,
  p_justification text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_stage text := lower(btrim(coalesce(p_stage, '')));
  v_priority text := lower(btrim(coalesce(p_priority, '')));
  v_authorization text := lower(btrim(coalesce(p_owner_authorization, '')));
  v_case public.merchant_onboarding_cases;
begin
  if not public.has_platform_permission('platform.onboarding.manage', p_business_id) then
    raise exception 'You do not have permission to manage merchant onboarding cases.'
      using errcode = '42501';
  end if;

  if not exists (select 1 from public.businesses where id = p_business_id) then
    raise exception 'Business not found.'
      using errcode = '22023';
  end if;

  if p_stage is not null and v_stage not in (
    'discovery', 'catalogue', 'storefront', 'whatsapp',
    'verification', 'needs_attention', 'activated', 'blocked'
  ) then
    raise exception 'Choose a supported onboarding stage.'
      using errcode = '22023';
  end if;

  if p_priority is not null and v_priority not in ('low', 'normal', 'high', 'urgent') then
    raise exception 'Choose a supported onboarding priority.'
      using errcode = '22023';
  end if;

  if p_owner_authorization is not null and v_authorization not in (
    'not_requested', 'requested', 'approved', 'declined'
  ) then
    raise exception 'Choose a supported owner authorization status.'
      using errcode = '22023';
  end if;

  if p_assigned_to is not null
     and not exists (select 1 from auth.users where id = p_assigned_to) then
    raise exception 'Assigned agent not found.'
      using errcode = '22023';
  end if;

  insert into public.merchant_onboarding_cases (business_id)
  values (p_business_id)
  on conflict (business_id) do nothing;

  update public.merchant_onboarding_cases
  set stage = coalesce(nullif(v_stage, ''), stage),
      priority = coalesce(nullif(v_priority, ''), priority),
      assigned_to = case
        when p_clear_assigned_to then null
        when p_assigned_to is not null then p_assigned_to
        else assigned_to
      end,
      owner_authorization = coalesce(nullif(v_authorization, ''), owner_authorization),
      failure_reason = case
        when p_failure_reason is not null
          then nullif(left(btrim(p_failure_reason), 1000), '')
        else failure_reason
      end,
      notes = case
        when p_notes is not null
          then nullif(left(btrim(p_notes), 2000), '')
        else notes
      end,
      updated_at = now()
  where business_id = p_business_id
  returning * into v_case;

  perform public.log_platform_action(
    'onboarding_update',
    'platform.onboarding.manage',
    null,
    p_business_id,
    'merchant_onboarding_cases',
    p_business_id,
    jsonb_build_object(
      'stage', v_case.stage,
      'priority', v_case.priority,
      'owner_authorization', v_case.owner_authorization
    ),
    p_justification,
    null
  );

  return to_jsonb(v_case);
end;
$$;

create or replace function public.platform_set_onboarding_status(
  p_business_id uuid,
  p_whatsapp_path text default null,
  p_whatsapp_status text default null,
  p_owner_approved_migration boolean default null,
  p_justification text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_path text := lower(btrim(coalesce(p_whatsapp_path, '')));
  v_status text := lower(btrim(coalesce(p_whatsapp_status, '')));
  v_progress public.workspace_onboarding_progress;
begin
  if not public.has_platform_permission('platform.onboarding.manage', p_business_id) then
    raise exception 'You do not have permission to manage merchant onboarding cases.'
      using errcode = '42501';
  end if;

  if not exists (select 1 from public.businesses where id = p_business_id) then
    raise exception 'Business not found.'
      using errcode = '22023';
  end if;

  if p_whatsapp_path is not null and v_path not in (
    'not_selected', 'business_app', 'regular_messenger', 'new_number', 'skip'
  ) then
    raise exception 'Choose a supported WhatsApp setup path.'
      using errcode = '22023';
  end if;

  if p_whatsapp_status is not null and v_status not in (
    'not_connected', 'waiting_owner_authorization', 'checking_eligibility',
    'connecting', 'connected', 'needs_attention', 'reconnection_required', 'failed'
  ) then
    raise exception 'Choose a supported connection status.'
      using errcode = '22023';
  end if;

  insert into public.workspace_onboarding_progress (business_id)
  values (p_business_id)
  on conflict (business_id) do nothing;

  update public.workspace_onboarding_progress
  set whatsapp_path = coalesce(nullif(v_path, ''), whatsapp_path),
      whatsapp_status = coalesce(nullif(v_status, ''), whatsapp_status),
      owner_approved_migration = coalesce(p_owner_approved_migration, owner_approved_migration),
      updated_at = now()
  where business_id = p_business_id
  returning * into v_progress;

  perform public.log_platform_action(
    'onboarding_update',
    'platform.onboarding.manage',
    null,
    p_business_id,
    'workspace_onboarding_progress',
    p_business_id,
    jsonb_build_object(
      'whatsapp_path', v_progress.whatsapp_path,
      'whatsapp_status', v_progress.whatsapp_status,
      'owner_approved_migration', v_progress.owner_approved_migration
    ),
    p_justification,
    null
  );

  return to_jsonb(v_progress);
end;
$$;

create or replace function public.platform_add_onboarding_note(
  p_business_id uuid,
  p_body text,
  p_justification text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_note_id uuid;
begin
  if not public.has_platform_permission('platform.onboarding.manage', p_business_id) then
    raise exception 'You do not have permission to manage merchant onboarding cases.'
      using errcode = '42501';
  end if;

  if char_length(v_body) not between 1 and 2000 then
    raise exception 'Enter a note between 1 and 2000 characters.'
      using errcode = '22023';
  end if;

  insert into public.merchant_onboarding_notes (business_id, author_user_id, body)
  values (p_business_id, auth.uid(), v_body)
  returning id into v_note_id;

  perform public.log_platform_action(
    'onboarding_note',
    'platform.onboarding.manage',
    null,
    p_business_id,
    'merchant_onboarding_notes',
    v_note_id,
    jsonb_build_object('length', char_length(v_body)),
    p_justification,
    null
  );

  return v_note_id;
end;
$$;

create or replace function public.platform_retry_onboarding_step(
  p_business_id uuid,
  p_step text,
  p_justification text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_step text := lower(btrim(coalesce(p_step, '')));
  v_case public.merchant_onboarding_cases;
  v_enqueued integer := 0;
  v_media record;
begin
  if not public.has_platform_permission('platform.onboarding.manage', p_business_id) then
    raise exception 'You do not have permission to manage merchant onboarding cases.'
      using errcode = '42501';
  end if;

  if v_step not in ('whatsapp', 'storefront', 'catalogue', 'images', 'payments', 'ai') then
    raise exception 'Choose a supported onboarding step to retry.'
      using errcode = '22023';
  end if;

  insert into public.merchant_onboarding_cases (business_id)
  values (p_business_id)
  on conflict (business_id) do nothing;

  update public.merchant_onboarding_cases
  set stage = case
        when stage = 'needs_attention' then 'verification'
        else stage
      end,
      failure_reason = null,
      updated_at = now()
  where business_id = p_business_id
  returning * into v_case;

  if v_step = 'whatsapp' then
    insert into public.workspace_onboarding_progress (business_id)
    values (p_business_id)
    on conflict (business_id) do nothing;

    update public.workspace_onboarding_progress
    set whatsapp_status = 'checking_eligibility',
        updated_at = now()
    where business_id = p_business_id;
  elsif v_step = 'images' then
    for v_media in
      select id
      from public.media_assets
      where business_id = p_business_id
        and status = 'ready'
    loop
      if public.image_intelligence_enqueue_media(v_media.id) is not null then
        v_enqueued := v_enqueued + 1;
      end if;
    end loop;
  end if;

  insert into public.merchant_onboarding_notes (business_id, author_user_id, body)
  values (
    p_business_id,
    auth.uid(),
    left(btrim(format('Retried %s step. %s', v_step, coalesce(p_justification, ''))), 2000)
  );

  perform public.log_platform_action(
    'onboarding_retry',
    'platform.onboarding.manage',
    null,
    p_business_id,
    'merchant_onboarding_cases',
    p_business_id,
    jsonb_build_object('step', v_step, 'image_jobs_enqueued', v_enqueued),
    p_justification,
    null
  );

  return jsonb_build_object(
    'case', to_jsonb(v_case),
    'image_jobs_enqueued', v_enqueued
  );
end;
$$;

create or replace function public.platform_activate_onboarding(
  p_business_id uuid,
  p_justification text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_case public.merchant_onboarding_cases;
  v_authorized boolean;
begin
  if not public.has_platform_permission('platform.onboarding.manage', p_business_id) then
    raise exception 'You do not have permission to manage merchant onboarding cases.'
      using errcode = '42501';
  end if;

  if not exists (select 1 from public.businesses where id = p_business_id) then
    raise exception 'Business not found.'
      using errcode = '22023';
  end if;

  insert into public.merchant_onboarding_cases (business_id)
  values (p_business_id)
  on conflict (business_id) do nothing;

  insert into public.workspace_onboarding_progress (business_id)
  values (p_business_id)
  on conflict (business_id) do nothing;

  select * into v_case
  from public.merchant_onboarding_cases
  where business_id = p_business_id;

  select v_case.owner_authorization = 'approved'
         or coalesce(pr.owner_approved_migration, false)
  into v_authorized
  from public.workspace_onboarding_progress pr
  where pr.business_id = p_business_id;

  if not coalesce(v_authorized, false) then
    raise exception 'Confirm owner authorization before activation.'
      using errcode = '23514';
  end if;

  update public.merchant_onboarding_cases
  set stage = 'activated',
      activated_at = coalesce(activated_at, now()),
      updated_at = now()
  where business_id = p_business_id
  returning * into v_case;

  update public.workspace_onboarding_progress
  set core_activated = true,
      updated_at = now()
  where business_id = p_business_id;

  update public.stores
  set status = 'active',
      updated_at = now()
  where business_id = p_business_id;

  insert into public.merchant_onboarding_notes (business_id, author_user_id, body)
  values (
    p_business_id,
    auth.uid(),
    left(btrim(format('Activated merchant onboarding. %s', coalesce(p_justification, ''))), 2000)
  );

  perform public.log_platform_action(
    'onboarding_activation',
    'platform.onboarding.manage',
    null,
    p_business_id,
    'merchant_onboarding_cases',
    p_business_id,
    jsonb_build_object('stage', v_case.stage),
    p_justification,
    null
  );

  return public.platform_get_onboarding_progress(p_business_id);
end;
$$;

revoke all on function public.platform_list_onboarding_progress(text, text, integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.platform_get_onboarding_progress(uuid) from public, anon, authenticated, service_role;
revoke all on function public.platform_upsert_onboarding_case(uuid, text, text, uuid, boolean, text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.platform_set_onboarding_status(uuid, text, text, boolean, text) from public, anon, authenticated, service_role;
revoke all on function public.platform_add_onboarding_note(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.platform_retry_onboarding_step(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.platform_activate_onboarding(uuid, text) from public, anon, authenticated, service_role;

grant execute on function public.platform_list_onboarding_progress(text, text, integer, integer) to authenticated, service_role;
grant execute on function public.platform_get_onboarding_progress(uuid) to authenticated, service_role;
grant execute on function public.platform_upsert_onboarding_case(uuid, text, text, uuid, boolean, text, text, text, text) to authenticated, service_role;
grant execute on function public.platform_set_onboarding_status(uuid, text, text, boolean, text) to authenticated, service_role;
grant execute on function public.platform_add_onboarding_note(uuid, text, text) to authenticated, service_role;
grant execute on function public.platform_retry_onboarding_step(uuid, text, text) to authenticated, service_role;
grant execute on function public.platform_activate_onboarding(uuid, text) to authenticated, service_role;
