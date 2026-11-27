create table if not exists public.image_intelligence_assets (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  media_asset_id uuid references public.media_assets(id) on delete cascade,
  product_id uuid references public.products(id) on delete cascade,
  conversation_id uuid references public.communication_conversations(id) on delete set null,
  source text not null check (
    source in ('product_upload', 'external_import', 'storefront', 'whatsapp_customer')
  ),
  storage_bucket text,
  storage_path text,
  content_hash text not null check (content_hash ~ '^[a-f0-9]{64}$'),
  fingerprint jsonb not null check (jsonb_typeof(fingerprint) = 'array'),
  width integer,
  height integer,
  mime_type text,
  file_size bigint,
  description text,
  attributes jsonb not null default '{}'::jsonb,
  ocr_text text,
  embedding jsonb,
  model_version text not null,
  status text not null default 'processed' check (
    status in ('processed', 'failed')
  ),
  error_message text,
  external_action text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists image_intelligence_media_asset_key
on public.image_intelligence_assets (media_asset_id)
where media_asset_id is not null;

create index if not exists image_intelligence_business_hash_idx
on public.image_intelligence_assets (business_id, content_hash);

create unique index if not exists image_intelligence_business_hash_unique
on public.image_intelligence_assets (business_id, content_hash)
where media_asset_id is not null;

create index if not exists image_intelligence_business_product_idx
on public.image_intelligence_assets (business_id, product_id);

create table if not exists public.image_processing_jobs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  media_asset_id uuid references public.media_assets(id) on delete cascade,
  source text not null check (
    source in ('product_upload', 'external_import', 'storefront', 'whatsapp_customer')
  ),
  provider_media_id text,
  connection_id uuid references public.business_channel_connections(id) on delete set null,
  conversation_id uuid references public.communication_conversations(id) on delete set null,
  status text not null default 'pending' check (
    status in ('pending', 'processing', 'processed', 'failed')
  ),
  attempts integer not null default 0 check (attempts >= 0),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint image_processing_jobs_media_source_key
    unique (business_id, media_asset_id, source)
);

create unique index if not exists image_processing_jobs_provider_media_key
on public.image_processing_jobs (business_id, provider_media_id, source)
where provider_media_id is not null;

create index if not exists image_processing_jobs_pending_idx
on public.image_processing_jobs (status, created_at);

alter table public.image_intelligence_assets enable row level security;
alter table public.image_processing_jobs enable row level security;

revoke all on public.image_intelligence_assets from anon, authenticated;
revoke all on public.image_processing_jobs from anon, authenticated;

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

  insert into public.image_processing_jobs (business_id, media_asset_id, source)
  values (v_asset.business_id, v_asset.id, 'product_upload')
  on conflict do nothing
  returning id into v_job_id;

  return v_job_id;
end;
$$;

create or replace function public.image_intelligence_media_ready_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'ready' and (tg_op = 'INSERT' or old.status is distinct from 'ready') then
    perform public.image_intelligence_enqueue_media(new.id);
  end if;
  return null;
end;
$$;

drop trigger if exists media_assets_image_intelligence_enqueue on public.media_assets;

create trigger media_assets_image_intelligence_enqueue
after insert or update of status on public.media_assets
for each row
execute function public.image_intelligence_media_ready_trigger();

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

create or replace function public.image_intelligence_claim_job(p_job_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_claim public.image_processing_jobs;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This image intelligence function is server-only.'
      using errcode = '42501';
  end if;

  update public.image_processing_jobs j
  set status = 'processing',
      attempts = j.attempts + 1,
      updated_at = now()
  where j.id = p_job_id
    and j.status in ('pending', 'failed')
  returning * into v_claim;

  return found;
end;
$$;

create or replace function public.image_intelligence_fail_job(
  p_job_id uuid,
  p_error_message text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This image intelligence function is server-only.'
      using errcode = '42501';
  end if;

  update public.image_processing_jobs
  set status = 'failed',
      error_message = nullif(left(btrim(coalesce(p_error_message, '')), 1000), ''),
      updated_at = now()
  where id = p_job_id;

  return found;
end;
$$;

create or replace function public.image_intelligence_complete_job(
  p_job_id uuid,
  p_content_hash text,
  p_fingerprint jsonb,
  p_width integer default null,
  p_height integer default null,
  p_mime_type text default null,
  p_file_size bigint default null,
  p_description text default null,
  p_attributes jsonb default '{}'::jsonb,
  p_ocr_text text default null,
  p_embedding jsonb default null,
  p_model_version text default 'local-byte-fingerprint-v1',
  p_external_action text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.image_processing_jobs;
  v_asset public.media_assets;
  v_product_id uuid;
  v_asset_id uuid;
  v_hash text := lower(btrim(coalesce(p_content_hash, '')));
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'This image intelligence function is server-only.'
      using errcode = '42501';
  end if;

  if v_hash !~ '^[a-f0-9]{64}$' or jsonb_typeof(p_fingerprint) <> 'array' then
    raise exception 'A valid image fingerprint is required.'
      using errcode = '22023';
  end if;

  select * into v_job
  from public.image_processing_jobs
  where id = p_job_id;

  if not found then
    raise exception 'The image processing job could not be found.'
      using errcode = '22023';
  end if;

  if v_job.media_asset_id is not null then
    select * into v_asset
    from public.media_assets
    where id = v_job.media_asset_id;

    if found then
      select pi.product_id into v_product_id
      from public.product_images pi
      where pi.media_asset_id = v_asset.id
      limit 1;
    end if;
  end if;

  insert into public.image_intelligence_assets (
    business_id,
    media_asset_id,
    product_id,
    conversation_id,
    source,
    storage_bucket,
    storage_path,
    content_hash,
    fingerprint,
    width,
    height,
    mime_type,
    file_size,
    description,
    attributes,
    ocr_text,
    embedding,
    model_version,
    status,
    external_action
  )
  values (
    v_job.business_id,
    v_job.media_asset_id,
    v_product_id,
    v_job.conversation_id,
    v_job.source,
    v_asset.bucket,
    v_asset.provider_file_id,
    v_hash,
    p_fingerprint,
    p_width,
    p_height,
    nullif(btrim(coalesce(p_mime_type, v_asset.mime_type, '')), ''),
    coalesce(p_file_size, v_asset.file_size),
    nullif(btrim(coalesce(p_description, '')), ''),
    coalesce(p_attributes, '{}'::jsonb),
    nullif(btrim(coalesce(p_ocr_text, '')), ''),
    p_embedding,
    coalesce(nullif(btrim(coalesce(p_model_version, '')), ''), 'local-byte-fingerprint-v1'),
    'processed',
    nullif(btrim(coalesce(p_external_action, '')), '')
  )
  on conflict (business_id, content_hash) where media_asset_id is not null
  do update
  set product_id = coalesce(excluded.product_id, public.image_intelligence_assets.product_id),
      description = coalesce(excluded.description, public.image_intelligence_assets.description),
      attributes = coalesce(excluded.attributes, public.image_intelligence_assets.attributes),
      ocr_text = coalesce(excluded.ocr_text, public.image_intelligence_assets.ocr_text),
      embedding = coalesce(excluded.embedding, public.image_intelligence_assets.embedding),
      model_version = excluded.model_version,
      status = 'processed',
      external_action = excluded.external_action,
      updated_at = now()
  returning id into v_asset_id;

  update public.image_processing_jobs
  set status = 'processed',
      error_message = null,
      updated_at = now()
  where id = p_job_id;

  return v_asset_id;
end;
$$;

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
declare
  v_limit integer := least(greatest(coalesce(p_limit, 8), 1), 20);
begin
  if auth.uid() is null then
    raise exception 'Sign in to search product images.'
      using errcode = '28000';
  end if;

  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  if jsonb_typeof(p_fingerprint) <> 'array' or jsonb_array_length(p_fingerprint) <> 64 then
    raise exception 'A valid image fingerprint is required.'
      using errcode = '22023';
  end if;

  return query
  with distances as (
    select
      a.id as asset_id,
      avg(abs(a.value::numeric - q.value::numeric)) as distance
    from public.image_intelligence_assets i
    cross join jsonb_array_elements_text(i.fingerprint) with ordinality as a(value, ordinal)
    cross join jsonb_array_elements_text(p_fingerprint) with ordinality as q(value, ordinal)
    where i.business_id = p_business_id
      and i.status = 'processed'
      and a.ordinal = q.ordinal
    group by a.id
  )
  select
    p.id,
    p.name,
    p.description,
    p.price,
    p.currency,
    p.status,
    i.content_hash,
    i.media_asset_id,
    d.distance,
    i.description,
    i.attributes
  from distances d
  join public.image_intelligence_assets i on i.id = d.asset_id
  join public.products p on p.id = i.product_id
  where p.business_id = p_business_id
    and p.status = 'active'
    and d.distance <= 48
  order by d.distance, p.name
  limit v_limit;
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
  if auth.uid() is null then
    raise exception 'Sign in to view image processing jobs.'
      using errcode = '28000';
  end if;

  if not public.is_business_member(p_business_id) then
    raise exception 'You do not have access to this workspace.'
      using errcode = '42501';
  end if;

  return query
  select
    j.id,
    j.media_asset_id,
    j.source,
    j.status,
    j.attempts,
    j.error_message,
    j.created_at,
    j.updated_at
  from public.image_processing_jobs j
  where j.business_id = p_business_id
  order by j.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
end;
$$;

revoke all on function public.image_intelligence_enqueue_media(uuid) from public, anon, authenticated, service_role;
revoke all on function public.image_intelligence_media_ready_trigger() from public, anon, authenticated, service_role;
revoke all on function public.image_intelligence_enqueue_whatsapp_image(uuid, uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.image_intelligence_claim_job(uuid) from public, anon, authenticated, service_role;
revoke all on function public.image_intelligence_fail_job(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.image_intelligence_complete_job(uuid, text, jsonb, integer, integer, text, bigint, text, jsonb, text, jsonb, text, text) from public, anon, authenticated, service_role;
revoke all on function public.image_intelligence_search(uuid, jsonb, integer) from public, anon, authenticated, service_role;
revoke all on function public.image_intelligence_list_jobs(uuid, integer) from public, anon, authenticated, service_role;

grant execute on function public.image_intelligence_enqueue_media(uuid) to service_role;
grant execute on function public.image_intelligence_media_ready_trigger() to service_role;
grant execute on function public.image_intelligence_enqueue_whatsapp_image(uuid, uuid, uuid, text) to service_role;
grant execute on function public.image_intelligence_claim_job(uuid) to service_role;
grant execute on function public.image_intelligence_fail_job(uuid, text) to service_role;
grant execute on function public.image_intelligence_complete_job(uuid, text, jsonb, integer, integer, text, bigint, text, jsonb, text, jsonb, text, text) to service_role;
grant execute on function public.image_intelligence_search(uuid, jsonb, integer) to authenticated, service_role;
grant execute on function public.image_intelligence_list_jobs(uuid, integer) to authenticated, service_role;
