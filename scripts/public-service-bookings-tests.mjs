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
      '  node --env-file=.env.local scripts/public-service-bookings-tests.mjs',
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
const emailPrefix = `public-bookings-${runId}`;
const password = 'PublicBookings!Pass123';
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
    applicationName: 'orderflow-ai-public-service-bookings-tests',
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
  if (!rows[0]?.slug) throw new Error('No store was created for the test business.');
  return rows[0].slug;
}

function unwrap(data) {
  return Array.isArray(data) ? data[0] : data;
}

try {
  await db.connect();

  const serviceOwnerId = await createAuthUser(
    `${emailPrefix}-service@example.test`,
    'Service Owner',
  );
  const retailOwnerId = await createAuthUser(
    `${emailPrefix}-retail@example.test`,
    'Retail Owner',
  );
  const outsiderId = await createAuthUser(
    `${emailPrefix}-outsider@example.test`,
    'Outsider',
  );

  const serviceId = randomUUID();
  const retailId = randomUUID();

  await insertBusiness({
    id: serviceId,
    name: `Bookings ${runId}`,
    slug: `bookings-${runId}`,
    businessType: 'service',
    industry: 'services',
  });
  await insertBusiness({
    id: retailId,
    name: `Retail ${runId}`,
    slug: `retail-${runId}`,
    businessType: 'retail',
    industry: 'fashion',
  });

  await addMember(serviceId, serviceOwnerId, 'owner');
  await addMember(retailId, retailOwnerId, 'owner');

  const service = await signIn(`${emailPrefix}-service@example.test`);
  const retail = await signIn(`${emailPrefix}-retail@example.test`);
  const outsider = await signIn(`${emailPrefix}-outsider@example.test`);

  const serviceSlug = await getStoreSlug(serviceId);
  const retailSlug = await getStoreSlug(retailId);

  const workingHours = Array.from({ length: 7 }, (_, day) => ({
    day,
    start: '00:00',
    end: '23:59',
  }));

  const offerResult = await service.rpc('commerce_create_service_offer', {
    p_business_id: serviceId,
    p_name: `Haircut ${runId}`,
    p_service_kind: 'salon',
    p_description: 'A complete salon appointment.',
    p_duration_minutes: 60,
    p_buffer_minutes: 0,
    p_capacity: 1,
    p_price: 50,
    p_require_resource: false,
    p_working_hours: workingHours,
    p_advance_booking_minutes: 0,
    p_max_booking_days: 60,
  });
  check('service owner can create a bookable service', !offerResult.error, offerResult.error?.message);
  const offerId = unwrap(offerResult.data);
  check('service offer id returned', Boolean(offerId));

  const storeResult = await anon.rpc('storefront_get_booking_store', {
    p_store_slug: serviceSlug,
  });
  check(
    'anonymous can load the service booking store',
    !storeResult.error && unwrap(storeResult.data)?.store_slug === serviceSlug,
    storeResult.error?.message ?? 'no store returned',
  );

  const offersResult = await anon.rpc('storefront_list_service_offers', {
    p_store_slug: serviceSlug,
  });
  check('anonymous can list active service offers', !offersResult.error, offersResult.error?.message);
  checkEqual('active service offer listed', offersResult.data?.length ?? 0, 1);
  checkEqual('public offer price comes from the service', Number(offersResult.data?.[0]?.price), 50);
  check(
    'public offer hides internal product id',
    !Object.prototype.hasOwnProperty.call(offersResult.data?.[0] ?? {}, 'product_id'),
  );

  const detailResult = await anon.rpc('storefront_get_service_offer', {
    p_store_slug: serviceSlug,
    p_offer_id: offerId,
  });
  check('anonymous can load one service offer', !detailResult.error, detailResult.error?.message);
  checkEqual('service offer detail name', unwrap(detailResult.data)?.name, `Haircut ${runId}`);

  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const slotsResult = await anon.rpc('storefront_available_slots', {
    p_store_slug: serviceSlug,
    p_offer_id: offerId,
    p_date: tomorrow,
  });
  check('anonymous can load public service slots', !slotsResult.error, slotsResult.error?.message);
  const availableSlots = (slotsResult.data ?? []).filter((row) => row.available);
  check('public service has available slots', availableSlots.length > 0);
  const startsAt = availableSlots[0]?.slot;

  checkRpcError(
    'anonymous cannot call internal booking creation',
    await anon.rpc('commerce_create_service_booking', {
      p_offer_id: offerId,
      p_customer_id: randomUUID(),
      p_starts_at: startsAt,
    }),
  );
  checkRpcError(
    'anonymous cannot list workspace bookings',
    await anon.rpc('commerce_list_bookings', { p_business_id: serviceId }),
  );
  checkRpcError(
    'outsider cannot list workspace bookings',
    await outsider.rpc('commerce_list_bookings', { p_business_id: serviceId }),
    42501,
  );

  checkRpcError(
    'retail store booking page blocked',
    await anon.rpc('storefront_get_booking_store', { p_store_slug: retailSlug }),
    42501,
  );
  checkRpcError(
    'retail service offers blocked',
    await anon.rpc('storefront_list_service_offers', { p_store_slug: retailSlug }),
    42501,
  );
  checkRpcError(
    'service offer from another store blocked',
    await anon.rpc('storefront_get_service_offer', {
      p_store_slug: retailSlug,
      p_offer_id: offerId,
    }),
    42501,
  );
  checkRpcError(
    'unknown service offer blocked',
    await anon.rpc('storefront_get_service_offer', {
      p_store_slug: serviceSlug,
      p_offer_id: randomUUID(),
    }),
    22023,
  );

  const customerName = `Booking Customer ${runId}`;
  const customerPhone = `+250788${String(Date.now()).slice(-6)}`;
  const customerEmail = `booking-customer-${runId}@example.test`;
  const idempotencyKey = `public-booking-${runId}`;

  const bookingResult = await anon.rpc('storefront_create_service_booking', {
    p_store_slug: serviceSlug,
    p_offer_id: offerId,
    p_starts_at: startsAt,
    p_customer_name: customerName,
    p_customer_phone: customerPhone,
    p_customer_email: customerEmail,
    p_party_size: 1,
    p_notes: 'Please call on arrival.',
    p_idempotency_key: idempotencyKey,
  });
  check('anonymous customer can create a service booking', !bookingResult.error, bookingResult.error?.message);
  const booking = unwrap(bookingResult.data);
  check('booking confirmation code returned', Boolean(booking?.confirmation_code));
  checkEqual('booking status confirmed', booking?.status, 'confirmed');
  checkEqual('booking service name', booking?.service_name, `Haircut ${runId}`);
  checkEqual('booking total comes from service price', Number(booking?.total), 50);

  const bookingRow = await db.query(
    `select b.status, b.source, b.party_size, b.notes, b.confirmation_code, b.customer_id, b.order_id
     from public.commerce_bookings b
     where b.id = $1`,
    [booking?.booking_id],
  );
  checkEqual('booking stored as confirmed', bookingRow.rows[0]?.status, 'confirmed');
  checkEqual('booking stored with storefront source', bookingRow.rows[0]?.source, 'storefront');
  checkEqual('booking party size stored', Number(bookingRow.rows[0]?.party_size), 1);
  checkEqual('booking notes stored', bookingRow.rows[0]?.notes, 'Please call on arrival.');

  const orderRow = await db.query(
    'select total, currency, status from public.orders where id = $1',
    [bookingRow.rows[0]?.order_id],
  );
  checkEqual('booking order total', Number(orderRow.rows[0]?.total), 50);
  check('booking order created in central orders', Boolean(orderRow.rows[0]?.status));

  const customerRows = await db.query(
    `select full_name, email, phone, phone_normalized
     from public.customers
     where business_id = $1 and phone_normalized = public.normalize_customer_phone_digits($2)`,
    [serviceId, customerPhone],
  );
  checkEqual('guest customer created once', customerRows.rows.length, 1);
  checkEqual('guest customer name', customerRows.rows[0]?.full_name, customerName);
  checkEqual('guest customer email', customerRows.rows[0]?.email, customerEmail);

  const eventRows = await db.query(
    'select event_type from public.commerce_booking_events where booking_id = $1',
    [booking?.booking_id],
  );
  checkEqual('booking event recorded', eventRows.rows.length, 1);
  checkEqual('booking event type', eventRows.rows[0]?.event_type, 'created');

  const duplicateResult = await anon.rpc('storefront_create_service_booking', {
    p_store_slug: serviceSlug,
    p_offer_id: offerId,
    p_starts_at: startsAt,
    p_customer_name: customerName,
    p_customer_phone: customerPhone,
    p_customer_email: customerEmail,
    p_idempotency_key: idempotencyKey,
  });
  check('duplicate booking request is idempotent', !duplicateResult.error, duplicateResult.error?.message);
  checkEqual(
    'duplicate booking returns the same confirmation',
    unwrap(duplicateResult.data)?.confirmation_code,
    booking?.confirmation_code,
  );

  const repeatedSlotResult = await anon.rpc('storefront_available_slots', {
    p_store_slug: serviceSlug,
    p_offer_id: offerId,
    p_date: tomorrow,
  });
  const bookedSlot = (repeatedSlotResult.data ?? []).find(
    (row) => String(row.slot) === String(startsAt),
  );
  checkEqual('booked slot is no longer available', bookedSlot?.available, false);

  const secondBookingResult = await anon.rpc('storefront_create_service_booking', {
    p_store_slug: serviceSlug,
    p_offer_id: offerId,
    p_starts_at: startsAt,
    p_customer_name: `Second Customer ${runId}`,
    p_customer_phone: `+250788${String(Date.now() + 1).slice(-6)}`,
    p_idempotency_key: `public-booking-second-${runId}`,
  });
  checkRpcError('double booking is rejected', secondBookingResult, 23514);

  const lookupResult = await anon.rpc('storefront_get_service_booking', {
    p_store_slug: serviceSlug,
    p_confirmation_code: String(booking?.confirmation_code ?? '').toLowerCase(),
    p_customer_phone: customerPhone,
  });
  check('customer can look up a booking with phone verification', !lookupResult.error, lookupResult.error?.message);
  checkEqual(
    'booking lookup returns the same code',
    unwrap(lookupResult.data)?.confirmation_code,
    booking?.confirmation_code,
  );
  const wrongPhoneResult = await anon.rpc('storefront_get_service_booking', {
    p_store_slug: serviceSlug,
    p_confirmation_code: booking?.confirmation_code,
    p_customer_phone: '+250788000999',
  });
  check(
    'booking lookup with wrong phone returns no booking',
    !wrongPhoneResult.error && (wrongPhoneResult.data?.length ?? 0) === 0,
    wrongPhoneResult.error?.message ?? 'unexpected booking returned',
  );

  checkRpcError(
    'invalid customer phone rejected',
    await anon.rpc('storefront_create_service_booking', {
      p_store_slug: serviceSlug,
      p_offer_id: offerId,
      p_starts_at: startsAt,
      p_customer_name: 'Invalid Phone',
      p_customer_phone: '123',
    }),
    22023,
  );

  checkRpcError(
    'party size above capacity rejected',
    await anon.rpc('storefront_create_service_booking', {
      p_store_slug: serviceSlug,
      p_offer_id: offerId,
      p_starts_at: startsAt,
      p_customer_name: 'Large Party',
      p_customer_phone: `+250788${String(Date.now() + 2).slice(-6)}`,
      p_party_size: 2,
    }),
    23514,
  );

  const pauseStoreResult = await db.query(
    "update public.stores set status = 'inactive' where business_id = $1",
    [serviceId],
  );
  checkEqual('test store inactive', pauseStoreResult.rowCount, 1);
  checkRpcError(
    'inactive store blocks public booking page',
    await anon.rpc('storefront_get_booking_store', { p_store_slug: serviceSlug }),
    22023,
  );
  await db.query(
    "update public.stores set status = 'active' where business_id = $1",
    [serviceId],
  );

  const pauseOfferResult = await db.query(
    "update public.commerce_service_offers set status = 'paused' where id = $1",
    [offerId],
  );
  checkEqual('test service paused', pauseOfferResult.rowCount, 1);
  const pausedOffersResult = await anon.rpc('storefront_list_service_offers', {
    p_store_slug: serviceSlug,
  });
  checkEqual('paused service hidden from public list', pausedOffersResult.data?.length ?? 0, 0);
  await db.query(
    "update public.commerce_service_offers set status = 'active' where id = $1",
    [offerId],
  );

  const retailOverrideResult = await retail.rpc('workspace_set_module', {
    p_business_id: retailId,
    p_module_code: 'bookings',
    p_enabled: true,
  });
  check('retail owner can override bookings module', !retailOverrideResult.error);
  checkRpcError(
    'bookings module override does not expose public bookings to retail',
    await anon.rpc('storefront_list_service_offers', { p_store_slug: retailSlug }),
    42501,
  );

  const disableModuleResult = await service.rpc('workspace_set_module', {
    p_business_id: serviceId,
    p_module_code: 'bookings',
    p_enabled: false,
  });
  check('service owner can disable bookings module', !disableModuleResult.error);
  checkRpcError(
    'disabled bookings module blocks public offers',
    await anon.rpc('storefront_list_service_offers', { p_store_slug: serviceSlug }),
    42501,
  );

  console.log(`\n${results.checks} checks, ${results.failures.length} failures`);
  if (results.failures.length) process.exitCode = 1;
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await db.end();
}
