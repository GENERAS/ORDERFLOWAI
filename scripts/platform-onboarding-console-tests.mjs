import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';
import { Client } from 'pg';
import { databaseClientConfig } from './db-client-config.mjs';

const projectRoot = path.resolve(import.meta.dirname, '..');
const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim();
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY?.trim();
const databasePassword = process.env.SUPABASE_DB_PASSWORD;

if (!supabaseUrl || !supabaseKey || !databasePassword) {
  console.error(
    'Missing configuration. Load the database password and pass .env.local to Node:\n' +
      '  . .\\scripts\\load-supabase-db-password.ps1\n' +
      '  node --env-file=.env.local scripts/platform-onboarding-console-tests.mjs',
  );
  process.exit(1);
}

async function resolveProjectRef() {
  if (process.env.SUPABASE_PROJECT_REF) return process.env.SUPABASE_PROJECT_REF.trim();
  return (
    await readFile(path.join(projectRoot, 'supabase', '.temp', 'project-ref'), 'utf8')
  ).trim();
}

const projectRef = await resolveProjectRef();
const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const emailPrefix = `onboarding-console-${runId}`;
const password = 'OnboardingTest!Pass123';

const results = { checks: 0, failures: [] };
let ownerId;
let readerId;
let managerId;
let outsiderId;
let businessA;
let businessB;

function check(name, condition, details = '') {
  results.checks += 1;
  if (condition) {
    console.log(`PASS  ${name}`);
    return;
  }
  const message = details ? `${name} - ${details}` : name;
  results.failures.push(message);
  console.error(`FAIL  ${message}`);
}

function checkEqual(name, actual, expected) {
  check(
    name,
    actual === expected,
    `expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`,
  );
}

function checkRpcError(name, result, code = null) {
  check(name, Boolean(result.error), result.error?.message ?? 'expected an error');
  if (code && result.error?.code !== code) {
    console.error(
      `DETAIL  ${name}: code=${result.error?.code ?? 'none'} message=${result.error?.message ?? 'none'}`,
    );
  }
  if (code) checkEqual(`${name} error code`, result.error?.code, code);
}

function createTestClient() {
  return createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

const db = new Client(
  databaseClientConfig({
    applicationName: 'orderflow-ai-platform-onboarding-console-tests',
    projectRef,
    password: databasePassword,
  }),
);

const anon = createTestClient();

async function createAuthUser(email, fullName) {
  const id = randomUUID();
  await db.query(
    `insert into auth.users (
      id, instance_id, email, encrypted_password, email_confirmed_at, aud, role,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      email_change_token_current, phone_change, phone_change_token,
      reauthentication_token, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    )
    values (
      $1, '00000000-0000-0000-0000-000000000000', $2,
      extensions.crypt($3, extensions.gen_salt('bf')), now(), 'authenticated', 'authenticated',
      '', '', '', '', '', '', '', '',
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', $4::text), now(), now()
    )`,
    [id, email, password, fullName],
  );
  return id;
}

async function signIn(email) {
  const client = createTestClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Sign-in failed for ${email}: ${error.message}`);
  return { client, user: data.user };
}

async function insertBusiness({ id, name, slug }) {
  await db.query(
    `insert into public.businesses (id, name, slug, currency, country, timezone)
     values ($1, $2, $3, 'RWF', 'RW', 'Africa/Kigali')`,
    [id, name, slug],
  );
}

async function addMember(businessId, userId, role) {
  await db.query(
    `insert into public.business_members (business_id, user_id, role, status)
     values ($1, $2, $3, 'active')`,
    [businessId, userId, role],
  );
}

async function addGrant(userId, permissionCode) {
  await db.query(
    `insert into public.platform_grants (user_id, permission_code, reason)
     values ($1, $2, $3)`,
    [userId, permissionCode, 'Onboarding console test'],
  );
}

async function setStoreInactive(businessId) {
  await db.query(
    `update public.stores
     set status = 'inactive', updated_at = now()
     where business_id = $1`,
    [businessId],
  );
}

async function insertWhatsAppConnection(businessId) {
  await db.query(
    `insert into public.business_channel_connections (
      business_id, channel, provider, external_account_id, external_phone_number_id,
      display_phone_number, verified_name, business_portfolio_id, status, scopes,
      last_health_check_at, metadata, connected_by, connected_at, created_at, updated_at
    )
    values (
      $1, 'whatsapp', 'meta', $2, $3, '+15550000000', 'Onboarding Test',
      $4, 'connected', ARRAY['whatsapp_business_messaging']::text[],
      now(), '{"source":"onboarding-console-test"}'::jsonb, $5, now(), now(), now()
    )`,
    [
      businessId,
      `waba-${runId}`,
      `phone-${runId}`,
      `portfolio-${runId}`,
      ownerId,
    ],
  );
}

try {
  await db.connect();

  const ownerEmail = `${emailPrefix}-owner@example.test`;
  const readerEmail = `${emailPrefix}-reader@example.test`;
  const managerEmail = `${emailPrefix}-manager@example.test`;
  const outsiderEmail = `${emailPrefix}-outsider@example.test`;

  ownerId = await createAuthUser(ownerEmail, 'Onboarding Owner');
  readerId = await createAuthUser(readerEmail, 'Onboarding Reader');
  managerId = await createAuthUser(managerEmail, 'Onboarding Manager');
  outsiderId = await createAuthUser(outsiderEmail, 'Onboarding Outsider');

  businessA = randomUUID();
  businessB = randomUUID();
  await insertBusiness({
    id: businessA,
    name: `Onboarding Alpha ${runId}`,
    slug: `onboarding-alpha-${runId}`,
  });
  await insertBusiness({
    id: businessB,
    name: `Onboarding Beta ${runId}`,
    slug: `onboarding-beta-${runId}`,
  });

  await addMember(businessA, ownerId, 'owner');
  await addMember(businessB, ownerId, 'owner');
  await addGrant(readerId, 'platform.onboarding.read');
  await addGrant(managerId, 'platform.onboarding.read');
  await addGrant(managerId, 'platform.onboarding.manage');
  await setStoreInactive(businessA);
  await insertWhatsAppConnection(businessA);

  const reader = await signIn(readerEmail);
  const manager = await signIn(managerEmail);
  const outsider = await signIn(outsiderEmail);

  const anonList = await anon.rpc('platform_list_onboarding_progress', {});
  checkRpcError('anonymous users cannot list onboarding cases', anonList, '42501');

  const outsiderList = await outsider.client.rpc('platform_list_onboarding_progress', {});
  checkRpcError('authenticated outsiders cannot list onboarding cases', outsiderList, '42501');

  const readerList = await reader.client.rpc('platform_list_onboarding_progress', {
    p_search: `onboarding-alpha-${runId}`,
  });
  check('readers can search onboarding cases', !readerList.error, readerList.error?.message);
  checkEqual('search returns the matching business', readerList.data?.length, 1);
  checkEqual('search returns business A', readerList.data?.[0]?.business_id, businessA);
  check(
    'owner email is masked in the case list',
    Boolean(readerList.data?.[0]?.owner_email_masked?.includes('***@')),
    readerList.data?.[0]?.owner_email_masked,
  );
  checkEqual(
    'case list reports the connected WhatsApp channel',
    readerList.data?.[0]?.whatsapp_connection_status,
    'connected',
  );

  const directRead = await reader.client
    .from('merchant_onboarding_cases')
    .select('business_id')
    .eq('business_id', businessA);
  checkRpcError('team cannot read onboarding cases directly', directRead, '42501');

  const managerList = await manager.client.rpc('platform_list_onboarding_progress', {});
  check('managers can list onboarding cases', !managerList.error, managerList.error?.message);
  check(
    'list includes both seeded businesses',
    managerList.data?.some((row) => row.business_id === businessA) &&
      managerList.data?.some((row) => row.business_id === businessB),
  );

  const readerDetail = await reader.client.rpc('platform_get_onboarding_progress', {
    p_business_id: businessA,
  });
  check('readers can open onboarding case details', !readerDetail.error, readerDetail.error?.message);
  checkEqual(
    'detail returns business A',
    readerDetail.data?.business?.id,
    businessA,
  );
  check(
    'detail hides the full owner email',
    !String(readerDetail.data?.business?.owner_email_masked ?? '').includes(ownerEmail),
  );
  check('detail includes diagnostics', Boolean(readerDetail.data?.diagnostics));

  const readerUpdate = await reader.client.rpc('platform_upsert_onboarding_case', {
    p_business_id: businessA,
    p_stage: 'blocked',
    p_justification: 'Reader should not edit',
  });
  checkRpcError('readers cannot update onboarding cases', readerUpdate, '42501');

  const anonNote = await anon.rpc('platform_add_onboarding_note', {
    p_business_id: businessA,
    p_body: 'Anonymous note',
  });
  checkRpcError('anonymous users cannot add onboarding notes', anonNote, '42501');

  const upsert = await manager.client.rpc('platform_upsert_onboarding_case', {
    p_business_id: businessA,
    p_stage: 'needs_attention',
    p_priority: 'high',
    p_assigned_to: readerId,
    p_owner_authorization: 'approved',
    p_failure_reason: 'Meta app not approved',
    p_notes: 'Waiting on owner approval',
    p_justification: 'Onboarding console test case setup',
  });
  check('managers can update onboarding cases', !upsert.error, upsert.error?.message);
  checkEqual('case stage is stored', upsert.data?.stage, 'needs_attention');
  checkEqual('case priority is stored', upsert.data?.priority, 'high');
  checkEqual('case assignee is stored', upsert.data?.assigned_to, readerId);
  checkEqual('owner authorization is stored', upsert.data?.owner_authorization, 'approved');

  const invalidStage = await manager.client.rpc('platform_upsert_onboarding_case', {
    p_business_id: businessA,
    p_stage: 'not_a_stage',
  });
  checkRpcError('invalid onboarding stages are rejected', invalidStage, '22023');

  const statusUpdate = await manager.client.rpc('platform_set_onboarding_status', {
    p_business_id: businessA,
    p_whatsapp_path: 'business_app',
    p_whatsapp_status: 'failed',
    p_owner_approved_migration: false,
    p_justification: 'Connection attempt failed in test',
  });
  check('managers can update onboarding progress', !statusUpdate.error, statusUpdate.error?.message);
  checkEqual('whatsapp path is stored', statusUpdate.data?.whatsapp_path, 'business_app');
  checkEqual('whatsapp status is stored', statusUpdate.data?.whatsapp_status, 'failed');

  const addNote = await manager.client.rpc('platform_add_onboarding_note', {
    p_business_id: businessA,
    p_body: 'Asked the owner to approve the Meta app.',
    p_justification: 'Support follow-up',
  });
  check('managers can add onboarding notes', !addNote.error, addNote.error?.message);
  check('note id is returned', Boolean(addNote.data), 'expected a uuid');

  const detailBeforeRetry = await manager.client.rpc('platform_get_onboarding_progress', {
    p_business_id: businessA,
  });
  checkEqual('detail includes the support note', detailBeforeRetry.data?.notes?.length, 1);

  const retry = await manager.client.rpc('platform_retry_onboarding_step', {
    p_business_id: businessA,
    p_step: 'whatsapp',
    p_justification: 'Owner approved a retry',
  });
  check('managers can retry onboarding steps', !retry.error, retry.error?.message);

  const detailAfterRetry = await manager.client.rpc('platform_get_onboarding_progress', {
    p_business_id: businessA,
  });
  checkEqual(
    'retry clears the failed step reason',
    detailAfterRetry.data?.case?.failure_reason,
    null,
  );
  checkEqual(
    'whatsapp retry moves status to eligibility check',
    detailAfterRetry.data?.progress?.whatsapp_status,
    'checking_eligibility',
  );
  checkEqual(
    'retry records an automatic note',
    detailAfterRetry.data?.notes?.length,
    2,
  );

  const invalidRetry = await manager.client.rpc('platform_retry_onboarding_step', {
    p_business_id: businessA,
    p_step: 'unknown_step',
  });
  checkRpcError('unsupported retry steps are rejected', invalidRetry, '22023');

  const activate = await manager.client.rpc('platform_activate_onboarding', {
    p_business_id: businessA,
    p_justification: 'Owner authorization confirmed',
  });
  check('managers can activate onboarding', !activate.error, activate.error?.message);
  checkEqual(
    'activation returns the activated stage',
    activate.data?.case?.stage,
    'activated',
  );
  checkEqual(
    'activation sets core activation',
    activate.data?.progress?.core_activated,
    true,
  );
  checkEqual(
    'activation sets the storefront active',
    activate.data?.diagnostics?.store_status,
    'active',
  );

  const filteredList = await reader.client.rpc('platform_list_onboarding_progress', {
    p_stage: 'activated',
  });
  check('stage filters onboarding cases', !filteredList.error, filteredList.error?.message);
  check(
    'activated filter contains business A',
    filteredList.data?.some((row) => row.business_id === businessA),
  );
  check(
    'activated filter excludes business B',
    !filteredList.data?.some((row) => row.business_id === businessB),
  );

  const { rows: auditRows } = await db.query(
    `select action, count(*)::int as count
     from public.super_admin_actions
     where target_business_id = $1
       and action like 'onboarding_%'
     group by action`,
    [businessA],
  );
  const auditActions = Object.fromEntries(auditRows.map((row) => [row.action, row.count]));
  check('onboarding updates are audited', (auditActions.onboarding_update ?? 0) >= 2);
  check('onboarding notes are audited', (auditActions.onboarding_note ?? 0) >= 1);
  check('onboarding retries are audited', (auditActions.onboarding_retry ?? 0) >= 1);
  check('onboarding activation is audited', (auditActions.onboarding_activation ?? 0) >= 1);
} catch (error) {
  results.failures.push(`Unexpected error: ${error.stack ?? error.message}`);
  console.error(`FAIL  Unexpected error: ${error.message}`);
} finally {
  try {
    if (businessA || businessB) {
      await db.query(
        'delete from public.super_admin_actions where target_business_id = any($1::uuid[])',
        [[businessA, businessB].filter(Boolean)],
      );
    }
    const userIds = [ownerId, readerId, managerId, outsiderId].filter(Boolean);
    if (userIds.length) {
      await db.query('delete from auth.users where id = any($1::uuid[])', [userIds]);
    }
  } catch (error) {
    results.failures.push(`Cleanup failed: ${error.message}`);
    console.error(`FAIL  Cleanup failed: ${error.message}`);
  }
  await db.end();
}

if (results.failures.length) {
  console.error(`\n${results.failures.length} of ${results.checks} checks failed.`);
  process.exitCode = 1;
} else {
  console.log(`\nAll ${results.checks} platform onboarding console checks passed.`);
}
