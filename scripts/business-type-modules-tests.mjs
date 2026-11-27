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
      '  node --env-file=.env.local scripts/business-type-modules-tests.mjs',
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
const emailPrefix = `business-types-${runId}`;
const password = 'BusinessTypes!Pass123';

const results = { checks: 0, failures: [] };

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
  if (code && String(code) !== String(result.error?.code)) {
    console.error(
      `DETAIL  ${name}: code=${result.error?.code ?? 'none'} message=${result.error?.message ?? 'none'}`,
    );
  }
  if (code) checkEqual(`${name} error code`, String(result.error?.code), String(code));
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
    applicationName: 'orderflow-ai-business-type-modules-tests',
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
  return client;
}

async function insertBusiness({ id, name, slug, businessType, industry }) {
  await db.query(
    `insert into public.businesses (id, name, slug, industry, business_type, currency, country, timezone)
     values ($1, $2, $3, $4, $5, 'RWF', 'RW', 'Africa/Kigali')`,
    [id, name, slug, industry ?? null, businessType],
  );
}

async function addMember(businessId, userId, role) {
  await db.query(
    `insert into public.business_members (business_id, user_id, role, status)
     values ($1, $2, $3, 'active')`,
    [businessId, userId, role],
  );
}

async function getStoreSlug(businessId) {
  const { rows } = await db.query(
    'select slug from public.stores where business_id = $1 limit 1',
    [businessId],
  );
  return rows[0]?.slug ?? null;
}

function moduleMap(rows) {
  return new Map((rows ?? []).map((row) => [row.module_code, row]));
}

async function getModules(client, businessId) {
  const result = await client.rpc('workspace_get_modules', { p_business_id: businessId });
  if (result.error) throw new Error(result.error.message);
  return moduleMap(result.data);
}

try {
  await db.connect();

  const retailOwnerId = await createAuthUser(
    `${emailPrefix}-retail@example.test`,
    'Retail Owner',
  );
  const wholesaleOwnerId = await createAuthUser(
    `${emailPrefix}-wholesale@example.test`,
    'Wholesale Owner',
  );
  const distributionOwnerId = await createAuthUser(
    `${emailPrefix}-distribution@example.test`,
    'Distribution Owner',
  );
  const serviceOwnerId = await createAuthUser(
    `${emailPrefix}-service@example.test`,
    'Service Owner',
  );
  const outsiderId = await createAuthUser(
    `${emailPrefix}-outsider@example.test`,
    'Outsider',
  );
  const staffId = await createAuthUser(`${emailPrefix}-staff@example.test`, 'Staff');

  const retailId = randomUUID();
  const wholesaleId = randomUUID();
  const distributionId = randomUUID();
  const serviceId = randomUUID();

  await insertBusiness({
    id: retailId,
    name: `Retail ${runId}`,
    slug: `retail-${runId}`,
    businessType: 'retail',
    industry: 'fashion',
  });
  await insertBusiness({
    id: wholesaleId,
    name: `Wholesale ${runId}`,
    slug: `wholesale-${runId}`,
    businessType: 'wholesale',
    industry: 'wholesale',
  });
  await insertBusiness({
    id: distributionId,
    name: `Distribution ${runId}`,
    slug: `distribution-${runId}`,
    businessType: 'distribution',
    industry: 'logistics',
  });
  await insertBusiness({
    id: serviceId,
    name: `Service ${runId}`,
    slug: `service-${runId}`,
    businessType: 'service',
    industry: 'services',
  });

  await addMember(retailId, retailOwnerId, 'owner');
  await addMember(retailId, staffId, 'staff');
  await addMember(wholesaleId, wholesaleOwnerId, 'owner');
  await addMember(distributionId, distributionOwnerId, 'owner');
  await addMember(serviceId, serviceOwnerId, 'owner');

  const retail = await signIn(`${emailPrefix}-retail@example.test`);
  const wholesale = await signIn(`${emailPrefix}-wholesale@example.test`);
  const distribution = await signIn(`${emailPrefix}-distribution@example.test`);
  const service = await signIn(`${emailPrefix}-service@example.test`);
  const outsider = await signIn(`${emailPrefix}-outsider@example.test`);
  const staff = await signIn(`${emailPrefix}-staff@example.test`);

  const retailModules = await getModules(retail, retailId);
  const wholesaleModules = await getModules(wholesale, wholesaleId);
  const distributionModules = await getModules(distribution, distributionId);
  const serviceModules = await getModules(service, serviceId);

  checkEqual('retail storefront enabled', retailModules.get('storefront')?.enabled, true);
  checkEqual('retail image search enabled', retailModules.get('image_search')?.enabled, true);
  checkEqual('retail bookings hidden', retailModules.get('bookings')?.enabled, false);
  checkEqual('retail orders enabled', retailModules.get('orders')?.enabled, true);
  checkEqual(
    'retail wholesale pricing hidden',
    retailModules.get('wholesale_pricing')?.enabled,
    false,
  );
  checkEqual(
    'retail supplier orders hidden',
    retailModules.get('supplier_orders')?.enabled,
    false,
  );

  checkEqual(
    'wholesale storefront hidden',
    wholesaleModules.get('storefront')?.enabled,
    false,
  );
  checkEqual(
    'wholesale image search hidden',
    wholesaleModules.get('image_search')?.enabled,
    false,
  );
  checkEqual('wholesale bookings hidden', wholesaleModules.get('bookings')?.enabled, false);
  checkEqual('wholesale orders enabled', wholesaleModules.get('orders')?.enabled, true);
  checkEqual(
    'wholesale pricing enabled',
    wholesaleModules.get('wholesale_pricing')?.enabled,
    true,
  );
  checkEqual(
    'wholesale supplier orders hidden',
    wholesaleModules.get('supplier_orders')?.enabled,
    false,
  );

  checkEqual(
    'distribution storefront hidden',
    distributionModules.get('storefront')?.enabled,
    false,
  );
  checkEqual(
    'distribution image search hidden',
    distributionModules.get('image_search')?.enabled,
    false,
  );
  checkEqual(
    'distribution bookings hidden',
    distributionModules.get('bookings')?.enabled,
    false,
  );
  checkEqual('distribution inventory enabled', distributionModules.get('inventory')?.enabled, true);
  checkEqual(
    'distribution supplier orders enabled',
    distributionModules.get('supplier_orders')?.enabled,
    true,
  );
  checkEqual(
    'distribution wholesale pricing hidden',
    distributionModules.get('wholesale_pricing')?.enabled,
    false,
  );

  checkEqual('service bookings enabled', serviceModules.get('bookings')?.enabled, true);
  checkEqual(
    'service storefront hidden',
    serviceModules.get('storefront')?.enabled,
    false,
  );
  checkEqual(
    'service image search hidden',
    serviceModules.get('image_search')?.enabled,
    false,
  );
  checkEqual('service customers enabled', serviceModules.get('customers')?.enabled, true);

  checkRpcError(
    'anonymous cannot load modules',
    await anon.rpc('workspace_get_modules', { p_business_id: retailId }),
    42501,
  );
  checkRpcError(
    'outsider cannot load modules',
    await outsider.rpc('workspace_get_modules', { p_business_id: retailId }),
    42501,
  );
  checkRpcError(
    'staff cannot change business type',
    await staff.rpc('workspace_set_business_type', {
      p_business_id: retailId,
      p_business_type: 'service',
    }),
    42501,
  );
  checkRpcError(
    'staff cannot change modules',
    await staff.rpc('workspace_set_module', {
      p_business_id: retailId,
      p_module_code: 'bookings',
      p_enabled: true,
    }),
    42501,
  );

  const overrideResult = await retail.rpc('workspace_set_module', {
    p_business_id: retailId,
    p_module_code: 'storefront',
    p_enabled: false,
  });
  check('owner can disable storefront override', !overrideResult.error);
  const afterOverride = await getModules(retail, retailId);
  checkEqual('storefront override applied', afterOverride.get('storefront')?.enabled, false);
  checkEqual('override source recorded', afterOverride.get('storefront')?.source, 'override');

  const restoreResult = await retail.rpc('workspace_set_module', {
    p_business_id: retailId,
    p_module_code: 'storefront',
    p_enabled: true,
  });
  check('owner can restore storefront override', !restoreResult.error);

  const retailSlug = await getStoreSlug(retailId);
  const wholesaleSlug = await getStoreSlug(wholesaleId);
  const retailStoreResult = await anon.rpc('get_public_store', {
    p_store_slug: retailSlug,
  });
  check(
    'retail public store available',
    !retailStoreResult.error && (retailStoreResult.data?.length ?? 0) > 0,
    retailStoreResult.error?.message ?? 'no rows returned',
  );
  checkRpcError(
    'wholesale public store blocked',
    await anon.rpc('get_public_store', { p_store_slug: wholesaleSlug }),
  );

  const retailBookingResult = await retail.rpc('commerce_create_service_offer', {
    p_business_id: retailId,
    p_name: `Retail Service ${runId}`,
    p_service_kind: 'salon',
  });
  checkRpcError('retail booking offer blocked', retailBookingResult);

  const serviceBookingResult = await service.rpc('commerce_create_service_offer', {
    p_business_id: serviceId,
    p_name: `Salon Service ${runId}`,
    p_service_kind: 'salon',
  });
  check(
    'service booking offer allowed',
    !serviceBookingResult.error && Boolean(serviceBookingResult.data),
    serviceBookingResult.error?.message ?? 'no offer id returned',
  );

  const wholesaleImageResult = await wholesale.rpc('image_intelligence_list_jobs', {
    p_business_id: wholesaleId,
  });
  checkRpcError('wholesale image search jobs blocked', wholesaleImageResult);

  const typeChangeResult = await retail.rpc('workspace_set_business_type', {
    p_business_id: retailId,
    p_business_type: 'service',
  });
  check('owner can change business type', !typeChangeResult.error);
  const afterTypeChange = await getModules(retail, retailId);
  checkEqual(
    'type change enables bookings',
    afterTypeChange.get('bookings')?.enabled,
    true,
  );
  checkEqual(
    'type change disables storefront',
    afterTypeChange.get('storefront')?.enabled,
    false,
  );
  checkEqual(
    'type change resets overrides',
    afterTypeChange.get('storefront')?.source,
    'default',
  );
  checkRpcError(
    'invalid business type rejected',
    await retail.rpc('workspace_set_business_type', {
      p_business_id: retailId,
      p_business_type: 'unknown',
    }),
    22023,
  );
  checkRpcError(
    'overview cannot be disabled',
    await retail.rpc('workspace_set_module', {
      p_business_id: retailId,
      p_module_code: 'overview',
      p_enabled: false,
    }),
    22023,
  );

  console.log(`\n${results.checks} checks, ${results.failures.length} failures`);
  if (results.failures.length) process.exitCode = 1;
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await db.end();
}
