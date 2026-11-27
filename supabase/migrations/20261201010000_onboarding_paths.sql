create table if not exists public.workspace_onboarding_progress (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  core_activated boolean not null default true,
  whatsapp_path text not null default 'not_selected' check (
    whatsapp_path in ('not_selected', 'business_app', 'regular_messenger', 'new_number', 'skip')
  ),
  whatsapp_status text not null default 'not_connected' check (
    whatsapp_status in (
      'not_connected', 'waiting_owner_authorization', 'checking_eligibility',
      'connecting', 'connected', 'needs_attention', 'reconnection_required', 'failed'
    )
  ),
  owner_approved_migration boolean not null default false,
  notes text,
  external_action text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workspace_onboarding_progress_notes_check
    check (notes is null or char_length(notes) <= 1000),
  constraint workspace_onboarding_progress_external_action_check
    check (external_action is null or char_length(external_action) <= 1000)
);

alter table public.workspace_onboarding_progress enable row level security;

revoke all on public.workspace_onboarding_progress from anon, authenticated;

create or replace function public.workspace_get_onboarding_progress(p_business_id uuid)
returns public.workspace_onboarding_progress
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_progress public.workspace_onboarding_progress;
begin
  if auth.uid() is null then
    raise exception 'Sign in to view onboarding progress.'
      using errcode = '28000';
  end if;

  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  select * into v_progress
  from public.workspace_onboarding_progress
  where business_id = p_business_id;

  if not found then
    insert into public.workspace_onboarding_progress (business_id)
    values (p_business_id)
    returning * into v_progress;
  end if;

  return v_progress;
end;
$$;

create or replace function public.workspace_set_onboarding_progress(
  p_business_id uuid,
  p_whatsapp_path text default null,
  p_whatsapp_status text default null,
  p_owner_approved_migration boolean default null,
  p_notes text default null,
  p_external_action text default null
)
returns public.workspace_onboarding_progress
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_path text := lower(btrim(coalesce(p_whatsapp_path, '')));
  v_status text := lower(btrim(coalesce(p_whatsapp_status, '')));
begin
  if auth.uid() is null then
    raise exception 'Sign in to update onboarding progress.'
      using errcode = '28000';
  end if;

  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  if not public.has_business_role(
    p_business_id,
    array['owner', 'admin', 'manager']
  ) then
    raise exception 'You cannot update onboarding progress.'
      using errcode = '42501';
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

  insert into public.workspace_onboarding_progress (
    business_id,
    whatsapp_path,
    whatsapp_status,
    owner_approved_migration,
    notes,
    external_action,
    updated_at
  )
  values (
    p_business_id,
    nullif(v_path, '')::text,
    nullif(v_status, '')::text,
    coalesce(p_owner_approved_migration, false),
    nullif(left(btrim(coalesce(p_notes, '')), 1000), ''),
    nullif(left(btrim(coalesce(p_external_action, '')), 1000), ''),
    now()
  )
  on conflict (business_id) do update
  set whatsapp_path = coalesce(nullif(v_path, '')::text, public.workspace_onboarding_progress.whatsapp_path),
      whatsapp_status = coalesce(nullif(v_status, '')::text, public.workspace_onboarding_progress.whatsapp_status),
      owner_approved_migration = coalesce(
        p_owner_approved_migration,
        public.workspace_onboarding_progress.owner_approved_migration
      ),
      notes = coalesce(
        nullif(left(btrim(coalesce(p_notes, '')), 1000), ''),
        public.workspace_onboarding_progress.notes
      ),
      external_action = coalesce(
        nullif(left(btrim(coalesce(p_external_action, '')), 1000), ''),
        public.workspace_onboarding_progress.external_action
      ),
      updated_at = now();

  return (
    select p from public.workspace_onboarding_progress p
    where p.business_id = p_business_id
  );
end;
$$;

revoke all on function public.workspace_get_onboarding_progress(uuid) from public, anon, authenticated, service_role;
revoke all on function public.workspace_set_onboarding_progress(uuid, text, text, boolean, text, text) from public, anon, authenticated, service_role;

grant execute on function public.workspace_get_onboarding_progress(uuid) to authenticated, service_role;
grant execute on function public.workspace_set_onboarding_progress(uuid, text, text, boolean, text, text) to authenticated, service_role;
