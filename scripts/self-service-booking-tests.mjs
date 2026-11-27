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
      '  node --env-file=.env.local scripts/self-service-booking-tests.mjs',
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
const emailPrefix = `self-service-bookings-${runId}`;
const password = 'SelfService!Pass123';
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

function unwrap(data) {
  return Array.isArray(data) ? data[0] ?? null : data ?? null;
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
    applicationName: 'orderflow-ai-self-service-booking-tests',
    projectRef,
    password: databasePassword,
  }),
);

const anon = createTestClient();
let businessId = null;
let ownerId = null;
let outsiderId = null;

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

async function cleanup() {
  try {
    if (businessId) {
      await db.query('delete from public.businesses where id = $1', [businessId]);
    }
    const ids = [ownerId, outsiderId].filter(Boolean);
    if (ids.length) {
      await db.query('delete from auth.users where id = any($1::uuid[])', [ids]);
    }
  } catch (error) {
    console.error(`Cleanup failed: ${error.message}`);
  }
}

try {
  await db.connect();
  await cleanup();

  const ownerEmail = `${emailPrefix}-owner@example.test`;
  const outsiderEmail = `${emailPrefix}-outsider@example.test`;
  ownerId = await createAuthUser(ownerEmail, 'Self Service Owner');
  outsiderId = await createAuthUser(outsiderEmail, 'Self Service Outsider');

  businessId = randomUUID();
  await db.query(
    `insert into public.businesses (id, name, slug, industry, business_type, currency, country, timezone)
     values ($1, $2, $3, 'services', 'service', 'RWF', 'RW', 'Africa/Kigali')`,
    [businessId, `Self Service ${runId}`, `self-service-${runId}`],
  );
  await db.query(
    `insert into public.business_members (business_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [businessId, ownerId],
  );

  const customerId = randomUUID();
  await db.query(
    `insert into public.customers (id, business_id, full_name, phone, phone_normalized, status)
     values ($1, $2, 'Existing Customer', '+250788123456', '250788123456', 'active')`,
    [customerId, businessId],
  );

  const owner = await signIn(ownerEmail);
  const outsider = await signIn(outsiderEmail);

  const workingHours = Array.from({ length: 7 }, (_, day) => ({
    day,
    start: '00:00',
    end: '23:59',
  }));
  const offerResult = await owner.rpc('commerce_create_service_offer', {
    p_business_id: businessId,
    p_name: `Consultation ${runId}`,
    p_service_kind: 'consulting',
    p_description: 'A verified consultation.',
    p_duration_minutes: 60,
    p_buffer_minutes: 0,
    p_capacity: 1,
    p_price: 25,
    p_require_resource: false,
    p_working_hours: workingHours,
    p_advance_booking_minutes: 0,
    p_max_booking_days: 60,
  });
  check('owner can create a bookable service', !offerResult.error, offerResult.error?.message);
  const offerId = unwrap(offerResult.data);
  checkEqual('bookable service id is returned', typeof offerId, 'string');

  const anonList = await anon.rpc('self_service_list_booking_services', { p_business_id: businessId });
  check('anonymous cannot list self-service services', Boolean(anonList.error));

  const outsiderList = await outsider.rpc('self_service_list_booking_services', { p_business_id: businessId });
  check('workspace outsider cannot list self-service services', Boolean(outsiderList.error));

  const listResult = await owner.rpc('self_service_list_booking_services', { p_business_id: businessId });
  check('owner can list self-service services', !listResult.error, listResult.error?.message);
  checkEqual('self-service service list has one offer', unwrap(listResult.data)?.services?.length ?? 0, 1);

  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const availabilityResult = await owner.rpc('self_service_check_booking_availability', {
    p_business_id: businessId,
    p_offer_id: offerId,
    p_date: tomorrow,
  });
  check('owner can check self-service availability', !availabilityResult.error, availabilityResult.error?.message);
  const startsAt = (unwrap(availabilityResult.data)?.slots ?? []).find((slot) => slot.available)?.startsAt;
  checkEqual('available slot is returned', typeof startsAt, 'string');

  const resolvedResult = await owner.rpc('self_service_resolve_booking_customer', {
    p_business_id: businessId,
    p_phone: '+250788123456',
  });
  check('existing customer resolves for booking', !resolvedResult.error, resolvedResult.error?.message);
  checkEqual('resolved customer id', unwrap(resolvedResult.data)?.customerId, customerId);

  const missingResult = await owner.rpc('self_service_resolve_booking_customer', {
    p_business_id: businessId,
    p_phone: '+250788999999',
  });
  check('unknown customer is not resolved for booking', Boolean(missingResult.error));

  const idempotencyKey = `self-service-test:${runId}`;
  const unconfirmedResult = await owner.rpc('self_service_create_booking', {
    p_business_id: businessId,
    p_offer_id: offerId,
    p_customer_id: customerId,
    p_starts_at: startsAt,
    p_confirmation_text: 'maybe',
    p_source: 'ai_assistant',
    p_idempotency_key: idempotencyKey,
  });
  check('booking without explicit confirmation is rejected', Boolean(unconfirmedResult.error));

  const createResult = await owner.rpc('self_service_create_booking', {
    p_business_id: businessId,
    p_offer_id: offerId,
    p_customer_id: customerId,
    p_starts_at: startsAt,
    p_confirmation_text: 'confirm',
    p_source: 'ai_assistant',
    p_idempotency_key: idempotencyKey,
  });
  check('explicit confirmation creates the booking', !createResult.error, createResult.error?.message);
  const created = unwrap(createResult.data);
  checkEqual('booking is accepted', created?.accepted, true);
  checkEqual('booking source is ai_assistant', created?.booking?.source, 'ai_assistant');
  checkEqual('linked order number is returned', typeof created?.order?.orderNumber, 'string');

  const repeatResult = await owner.rpc('self_service_create_booking', {
    p_business_id: businessId,
    p_offer_id: offerId,
    p_customer_id: customerId,
    p_starts_at: startsAt,
    p_confirmation_text: 'confirm',
    p_source: 'ai_assistant',
    p_idempotency_key: idempotencyKey,
  });
  check('repeat booking request succeeds', !repeatResult.error, repeatResult.error?.message);
  checkEqual(
    'repeat booking request is idempotent',
    unwrap(repeatResult.data)?.booking?.id,
    created?.booking?.id,
  );
} finally {
  await cleanup();
  await db.end();
}

if (results.failures.length) {
  console.error(`\n${results.failures.length} of ${results.checks} checks failed.`);
  process.exitCode = 1;
} else {
  console.log(`\nAll ${results.checks} self-service booking checks passed.`);
}
