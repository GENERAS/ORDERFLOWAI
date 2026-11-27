import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { Client } from 'pg';
import { databaseClientConfig } from './db-client-config.mjs';
import {
  extractWhatsappCommerceMessages,
  whatsappCommerceTestHelpers,
} from '../supabase/functions/_shared/whatsapp-commerce.js';

const projectRoot = path.resolve(import.meta.dirname, '..');
const databasePassword = process.env.SUPABASE_DB_PASSWORD;
if (!databasePassword) {
  console.error(
    'SUPABASE_DB_PASSWORD is not set. Load it with: . .\\scripts\\load-supabase-db-password.ps1',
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

const payload = {
  object: 'whatsapp_business_account',
  entry: [{
    id: 'waba-test',
    changes: [{
      value: {
        metadata: { phone_number_id: 'phone-test' },
        contacts: [{ wa_id: '256700000001', profile: { name: 'Ada' } }],
        messages: [{
          id: 'wamid.test.1',
          from: '256700000001',
          timestamp: '1700000000',
          type: 'text',
          text: { body: 'How much is the speaker?' },
        }],
      },
    }],
  }],
};

const extracted = extractWhatsappCommerceMessages(payload);
checkEqual('extracts one inbound WhatsApp text message', extracted.length, 1);
checkEqual('keeps the provider message id', extracted[0]?.id, 'wamid.test.1');
checkEqual('keeps the customer display name', extracted[0]?.displayName, 'Ada');
checkEqual('keeps the phone number id', extracted[0]?.phoneNumberId, 'phone-test');

const imagePayload = JSON.parse(JSON.stringify(payload));
imagePayload.entry[0].changes[0].value.messages = [{
  id: 'wamid.image.1',
  from: '256700000001',
  timestamp: '1700000001',
  type: 'image',
  image: { id: 'media-test' },
}];
const extractedImage = extractWhatsappCommerceMessages(imagePayload);
checkEqual('extracts inbound WhatsApp image media id', extractedImage[0]?.imageId, 'media-test');

const {
  detectLanguage,
  formatMoney,
  paymentMethodFromText,
  paymentOptionsText,
  buildSummary,
  answerProductQuestion,
  isHumanIntent,
  isBuyIntent,
  isConfirmIntent,
  isBookingIntent,
  parseQuantity,
  parseDelivery,
  parseAddress,
  parseBookingDate,
  parseBookingSlot,
  bookingServiceLines,
  copyFor,
} = whatsappCommerceTestHelpers;

checkEqual('detects Kinyarwanda', detectLanguage('nshaka igiciro cya speaker'), 'rw');
checkEqual('detects Swahili', detectLanguage('ninunua bidhaa, bei gani?'), 'sw');
checkEqual('detects French', detectLanguage('je veux commander ce produit'), 'fr');
checkEqual('detects English', detectLanguage('how much is this product?'), 'en');

check('formats RWF without decimals', formatMoney(55000, 'RWF').includes('55,000'));
checkEqual('maps numeric payment selection', paymentMethodFromText('2', ['mtn_momo', 'airtel_money', 'pay_at_shop']), 'airtel_money');
checkEqual('maps named payment selection', paymentMethodFromText('MTN MoMo', ['mtn_momo', 'pay_at_shop']), 'mtn_momo');
checkEqual('rejects disabled payment selection', paymentMethodFromText('airtel', ['mtn_momo', 'pay_at_shop']), null);
check('payment options list is numbered', paymentOptionsText(['mtn_momo', 'pay_at_shop'], copyFor('en')).includes('2. Pay at shop'));

checkEqual('parses explicit quantity', parseQuantity('make it 3'), 3);
checkEqual('clamps excessive quantity', parseQuantity('quantity 500'), 100);
checkEqual('parses pickup', parseDelivery('I will pickup'), 'pickup');
checkEqual('parses delivery', parseDelivery('delivery please'), 'delivery');
checkEqual('parses address command', parseAddress('deliver to Kigali, Gasabo'), 'Kigali, Gasabo');

check('recognises human handoff', isHumanIntent('Can I talk to a person?'));
check('recognises purchase intent', isBuyIntent('I want to buy it'));
check('does not treat status as purchase intent', !isBuyIntent('order status please'));
check('recognises confirmation', isConfirmIntent('confirm'));
check('recognises service booking intent', isBookingIntent('I want to book an appointment'));
check('recognises availability intent', isBookingIntent('what time slots are available?'));
check('does not treat product browsing as booking intent', !isBookingIntent('show me speakers'));
checkEqual('parses tomorrow booking date', parseBookingDate('tomorrow'), new Date(Date.now() + 86400000).toISOString().slice(0, 10));
checkEqual('parses invalid booking date as null', parseBookingDate('next never'), null);
const bookingSlots = [
  { startsAt: '2026-12-01T09:00:00Z', available: true },
  { startsAt: '2026-12-01T09:30:00Z', available: false },
  { startsAt: '2026-12-01T10:00:00Z', available: true },
];
checkEqual('parses booking slot by number', parseBookingSlot('2', bookingSlots)?.startsAt, '2026-12-01T10:00:00Z');
checkEqual('parses booking slot by time', parseBookingSlot('09:00', bookingSlots)?.startsAt, '2026-12-01T09:00:00Z');
check('booking service list is numbered', bookingServiceLines(copyFor('en'), [{ name: 'Haircut', price: 10000, currency: 'RWF' }]).includes('1. Haircut'));

const product = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Bluetooth Speaker',
  description: 'Portable speaker',
  price: 55000,
  currency: 'RWF',
  availability: 'in_stock',
  variants: [],
  images: [],
  attributes: {},
};
const session = {
  quantity: 2,
  selected_variant_id: null,
  delivery_method: 'delivery',
  delivery_address: 'Kigali',
};
const settings = { delivery_fee: 2000, currency: 'RWF' };
const summary = buildSummary(product, session, copyFor('en'), settings);
check('summary includes confirmed quantity', summary.includes('Quantity: 2'));
check('summary includes delivery address', summary.includes('Kigali'));
check('summary includes estimated total', summary.includes('112,000'));

const answer = answerProductQuestion(product, 'Does it have a warranty?', copyFor('en'), settings);
check('does not invent warranty information', answer.includes('cannot confirm'));

const db = new Client(
  databaseClientConfig({
    applicationName: 'orderflow-ai-whatsapp-commerce-tests',
    projectRef,
    password: databasePassword,
  }),
);

try {
  await db.connect();
  const { rows } = await db.query(`
    select
      to_regclass('public.whatsapp_commerce_settings') is not null as settings_table,
      to_regclass('public.whatsapp_commerce_sessions') is not null as sessions_table,
      to_regclass('public.whatsapp_commerce_payment_requests') is not null as payments_table,
      to_regclass('public.whatsapp_commerce_notifications') is not null as notifications_table,
      to_regclass('public.whatsapp_webhook_events') is not null as webhook_events_table,
      to_regclass('public.image_intelligence_assets') is not null as image_assets_table,
      to_regclass('public.image_processing_jobs') is not null as image_jobs_table,
      to_regclass('public.commerce_service_offers') is not null as service_offers_table,
      to_regclass('public.commerce_booking_resources') is not null as booking_resources_table,
      to_regclass('public.commerce_bookings') is not null as bookings_table,
      to_regclass('public.commerce_booking_events') is not null as booking_events_table,
      has_function_privilege(

        'service_role',
        'public.whatsapp_commerce_send_context(uuid)',
        'EXECUTE'
      ) as service_can_send_context,
      has_function_privilege(
        'anon',
        'public.whatsapp_commerce_send_context(uuid)',
        'EXECUTE'
      ) as anon_can_send_context,
      has_function_privilege(
        'authenticated',
        'public.whatsapp_commerce_upsert_settings(uuid, boolean, text, jsonb, numeric, text, boolean, boolean, text, boolean, boolean, boolean)',
        'EXECUTE'
      ) as member_can_manage_settings,
      has_function_privilege(
        'authenticated',
        'public.whatsapp_commerce_return_to_ai(uuid, text)',
        'EXECUTE'
      ) as member_can_return_to_ai,
      has_function_privilege(
        'anon',
        'public.whatsapp_commerce_return_to_ai(uuid, text)',
        'EXECUTE'
      ) as anon_can_return_to_ai,
      has_function_privilege(
        'authenticated',
        'public.whatsapp_commerce_list_payment_requests(uuid, text, text, integer)',
        'EXECUTE'
      ) as member_can_list_payment_requests,
      has_function_privilege(
        'authenticated',
        'public.whatsapp_commerce_resolve_payment_request(uuid, text, text, text)',
        'EXECUTE'
      ) as member_can_resolve_payment_requests,
      has_function_privilege(
        'service_role',
        'public.whatsapp_commerce_retry_notifications(uuid)',
        'EXECUTE'
      ) as service_can_retry_notifications,
      has_function_privilege(
        'anon',
        'public.whatsapp_commerce_retry_notifications(uuid)',
        'EXECUTE'
      ) as anon_can_retry_notifications,
      has_function_privilege(
        'service_role',
        'public.whatsapp_commerce_record_webhook_event(text, jsonb, uuid)',
        'EXECUTE'
      ) as service_can_record_webhook_events,
      has_function_privilege(
        'anon',
        'public.whatsapp_commerce_record_webhook_event(text, jsonb, uuid)',
        'EXECUTE'
      ) as anon_can_record_webhook_events,
      has_function_privilege(
        'service_role',
        'public.image_intelligence_enqueue_whatsapp_image(uuid, uuid, uuid, text)',
        'EXECUTE'
      ) as service_can_queue_customer_images,
      has_function_privilege(
        'anon',
        'public.image_intelligence_enqueue_whatsapp_image(uuid, uuid, uuid, text)',
        'EXECUTE'
      ) as anon_can_queue_customer_images,
      has_function_privilege(
        'authenticated',
        'public.image_intelligence_search(uuid, jsonb, integer)',
        'EXECUTE'
      ) as member_can_search_images,
      has_function_privilege(
        'anon',
        'public.image_intelligence_search(uuid, jsonb, integer)',
        'EXECUTE'
      ) as anon_can_search_images,
      has_function_privilege(
        'authenticated',
        'public.image_intelligence_list_jobs(uuid, integer)',
        'EXECUTE'
      ) as member_can_list_image_jobs,
      has_function_privilege(
        'authenticated',
        'public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text, text)',
        'EXECUTE'
      ) as member_can_create_bookings,
      has_function_privilege(
        'anon',
        'public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text, text)',
        'EXECUTE'
      ) as anon_can_create_bookings,
      has_function_privilege(
        'authenticated',
        'public.self_service_list_booking_services(uuid)',
        'EXECUTE'
      ) as member_can_list_self_services,
      has_function_privilege(
        'anon',
        'public.self_service_list_booking_services(uuid)',
        'EXECUTE'
      ) as anon_can_list_self_services,
      has_function_privilege(
        'service_role',
        'public.self_service_resolve_booking_customer(uuid, uuid, uuid, text)',
        'EXECUTE'
      ) as service_can_resolve_booking_customer,
      has_function_privilege(
        'authenticated',
        'public.self_service_create_booking(uuid, uuid, uuid, timestamptz, text, integer, text, text, text)',
        'EXECUTE'
      ) as member_can_self_create_bookings,
      has_function_privilege(
        'anon',
        'public.self_service_create_booking(uuid, uuid, uuid, timestamptz, text, integer, text, text, text)',
        'EXECUTE'
      ) as anon_can_self_create_bookings,
      has_function_privilege(
        'authenticated',
        'public.commerce_list_bookings(uuid, timestamptz, timestamptz, integer)',
        'EXECUTE'
      ) as member_can_list_bookings,
      has_function_privilege(
        'authenticated',
        'public.commerce_available_slots(uuid, date)',
        'EXECUTE'
      ) as member_can_view_availability,
      has_function_privilege(
        'authenticated',
        'public.commerce_create_service_offer(uuid, text, text, text, integer, integer, integer, numeric, boolean, jsonb, integer, integer)',
        'EXECUTE'
      ) as member_can_create_services,
      has_function_privilege(
        'anon',
        'public.commerce_create_service_offer(uuid, text, text, text, integer, integer, integer, numeric, boolean, jsonb, integer, integer)',
        'EXECUTE'
      ) as anon_can_create_services
  `);

  const row = rows[0] ?? {};
  check('commerce settings table exists', row.settings_table === true);
  check('commerce sessions table exists', row.sessions_table === true);
  check('commerce payment requests table exists', row.payments_table === true);
  check('commerce notifications table exists', row.notifications_table === true);
  check('webhook event log exists', row.webhook_events_table === true);
  check('image intelligence assets table exists', row.image_assets_table === true);
  check('image processing jobs table exists', row.image_jobs_table === true);
  check('service offers table exists', row.service_offers_table === true);
  check('booking resources table exists', row.booking_resources_table === true);
  check('bookings table exists', row.bookings_table === true);
  check('booking events table exists', row.booking_events_table === true);
  check('service role can read send context', row.service_can_send_context === true);
  check('anonymous users cannot read send context', row.anon_can_send_context === false);
  check('authenticated managers can reach settings RPC', row.member_can_manage_settings === true);
  check('team members can return conversations to AI', row.member_can_return_to_ai === true);
  check('anonymous users cannot return conversations to AI', row.anon_can_return_to_ai === false);
  check('team members can list payment requests', row.member_can_list_payment_requests === true);
  check('team members can resolve payment requests', row.member_can_resolve_payment_requests === true);
  check('service role can retry notifications', row.service_can_retry_notifications === true);
  check('anonymous users cannot retry notifications', row.anon_can_retry_notifications === false);
  check('service role can persist webhook events', row.service_can_record_webhook_events === true);
  check('anonymous users cannot persist webhook events', row.anon_can_record_webhook_events === false);
  check('service role can queue customer images', row.service_can_queue_customer_images === true);
  check('anonymous users cannot queue customer images', row.anon_can_queue_customer_images === false);
  check('team members can search product images', row.member_can_search_images === true);
  check('anonymous users cannot search product images', row.anon_can_search_images === false);
  check('team members can list image jobs', row.member_can_list_image_jobs === true);
  check('team members can create bookings', row.member_can_create_bookings === true);
  check('anonymous users cannot create bookings', row.anon_can_create_bookings === false);
  check('team members can list self-service booking services', row.member_can_list_self_services === true);
  check('anonymous users cannot list self-service booking services', row.anon_can_list_self_services === false);
  check('service role can resolve existing booking customers', row.service_can_resolve_booking_customer === true);
  check('team members can create self-service bookings', row.member_can_self_create_bookings === true);
  check('anonymous users cannot create self-service bookings', row.anon_can_self_create_bookings === false);
  check('team members can list bookings', row.member_can_list_bookings === true);
  check('team members can view availability', row.member_can_view_availability === true);
  check('team members can create services', row.member_can_create_services === true);
  check('anonymous users cannot create services', row.anon_can_create_services === false);
} finally {
  await db.end();
}

if (results.failures.length) {
  console.error(`\n${results.failures.length} of ${results.checks} checks failed.`);
  process.exitCode = 1;
} else {
  console.log(`\nAll ${results.checks} WhatsApp commerce checks passed.`);
}
