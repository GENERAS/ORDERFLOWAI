import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';
import { Client } from 'pg';
import { databaseClientConfig } from './db-client-config.mjs';
import {
  getAnswerLabel,
  getFocusRecommendations,
  getOnboardingQuestions,
} from '../src/config/onboardingQuestions.js';
import {
  buildSystemPrompt,
  filterToolDefinitions,
  resolveAllowedToolNames,
  validateToolCall,
} from '../supabase/functions/_shared/ai-tools.js';
import { whatsappCommerceTestHelpers } from '../supabase/functions/_shared/whatsapp-commerce.js';

const projectRoot = path.resolve(import.meta.dirname, '..');
const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim();
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY?.trim();
const databasePassword = process.env.SUPABASE_DB_PASSWORD;

if (!supabaseUrl || !supabaseKey || !databasePassword) {
  console.error(
    'Missing configuration. Load the database password and pass .env.local to Node:\n' +
      '  . .\\scripts\\load-supabase-db-password.ps1\n' +
      '  node --env-file=.env.local scripts/type-specific-onboarding-tests.mjs',
  );
  process.exit(1);
}

async function resolveProjectRef() {
  if (process.env.SUPABASE_PROJECT_REF) return process.env.SUPABASE_PROJECT_REF.trim();
  return (await readFile(path.join(projectRoot, 'supabase', '.temp', 'project-ref'), 'utf8')).trim();
}

const projectRef = await resolveProjectRef();
const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const emailPrefix = `type-onboarding-${runId}`;
const password = 'TypeOnboarding!Pass123';

const results = { checks: 0, failures: [] };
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

function unwrapRpc(data) {
  return Array.isArray(data) ? data[0] : data;
}

const db = new Client(
  databaseClientConfig({
    applicationName: 'orderflow-ai-type-onboarding-tests',
    projectRef,
    password: databasePassword,
  }),
);

function createTestClient() {
  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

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

async function createWorkspace(client, name, slug, businessType) {
  const { data, error } = await client.rpc('create_business', {
    business_name: name,
    business_slug: slug,
    business_industry: null,
    business_country: 'RW',
    business_currency: 'RWF',
    business_timezone: 'Africa/Kigali',
    business_business_type: businessType,
  });
  if (error) throw new Error(`create_business failed: ${error.message}`);
  return unwrapRpc(data);
}

async function cleanup() {
  try {
    if (businessA || businessB) {
      await db.query('delete from public.businesses where id = any($1::uuid[])', [
        [businessA, businessB].filter(Boolean),
      ]);
    }
    await db.query('delete from auth.users where email like $1', [`${emailPrefix}%`]);
  } catch (error) {
    console.error(`Cleanup failed: ${error.message}`);
  }
}

try {
  const serviceQuestions = getOnboardingQuestions('service').map((question) => question.key);
  const retailQuestions = getOnboardingQuestions('retail').map((question) => question.key);
  check('service onboarding asks for service category', serviceQuestions.includes('serviceCategory'));
  check('service onboarding asks about no-shows', serviceQuestions.includes('noShowConcern'));
  check('retail onboarding asks about stock model', retailQuestions.includes('stockModel'));
  check('retail onboarding does not ask clinic questions', !retailQuestions.includes('serviceCategory'));
  check('all types ask about the main goal', serviceQuestions.includes('primaryGoal') && retailQuestions.includes('primaryGoal'));

  const focusService = getFocusRecommendations({
    businessType: 'service',
    answers: { mainPainPoint: 'slow_response', primaryChannel: 'whatsapp' },
  });
  const focusRetail = getFocusRecommendations({
    businessType: 'retail',
    answers: { mainPainPoint: 'stockouts', primaryGoal: 'control_stock' },
  });
  check('service focus plan starts with bookings', focusService[0]?.to === '/bookings');
  check('service focus plan includes channel setup', focusService.some((item) => item.to === '/channels'));
  check('retail focus plan starts with catalogue', focusRetail[0]?.to === '/products');
  check('retail focus plan includes inventory', focusRetail.some((item) => item.to === '/inventory'));
  checkEqual(
    'answer labels are human readable',
    getAnswerLabel(getOnboardingQuestions('service').find((item) => item.key === 'serviceCategory'), 'clinic'),
    'Clinic or healthcare',
  );

  const serviceTools = resolveAllowedToolNames('service');
  const retailTools = resolveAllowedToolNames('retail');
  check('service AI tools include booking list', serviceTools.includes('list_service_offers'));
  check('service AI tools include booking create', serviceTools.includes('create_service_booking'));
  check('service AI tools exclude order drafts', !serviceTools.includes('prepare_order_draft'));
  check('retail AI tools include order drafts', retailTools.includes('prepare_order_draft'));
  check('retail AI tools exclude booking create', !retailTools.includes('create_service_booking'));
  checkEqual(
    'filtered AI definitions match allowed tools',
    filterToolDefinitions(serviceTools).length,
    serviceTools.length,
  );
  check(
    'per-request allowlist rejects cross-business tool',
    !validateToolCall({ name: 'create_service_booking', arguments: {} }, retailTools).ok,
  );
  const servicePrompt = buildSystemPrompt({
    businessName: 'Care Clinic',
    supportedLanguages: ['en'],
    language: 'en',
    businessType: 'service',
    persona: 'Appointment-first clinic assistant.',
    allowedToolNames: serviceTools,
    onboardingAnswers: { serviceCategory: 'clinic' },
  });
  check('AI prompt includes business type', servicePrompt.includes('Business type: service'));
  check('AI prompt includes persona', servicePrompt.includes('Appointment-first clinic assistant.'));
  check('AI prompt includes permitted tools', servicePrompt.includes('Permitted tools:'));

  const { copyFor, flowPolicy, BUSINESS_PERSONAS } = whatsappCommerceTestHelpers;
  check('default WhatsApp copy is unchanged', copyFor('en').greeting.startsWith('Hi! I can help you browse products'));
  check('service WhatsApp persona is booking-first', BUSINESS_PERSONAS.service.greeting.includes('book'));
  check('service WhatsApp greeting changes', copyFor('en', 'service').greeting.includes('book'));
  const serviceFlow = flowPolicy({
    settings: {
      business_type: 'service',
      modules: { bookings: true, storefront: false, image_search: false },
    },
  });
  const retailFlow = flowPolicy({
    settings: {
      business_type: 'retail',
      modules: { bookings: false, storefront: true, image_search: true },
    },
  });
  check('service WhatsApp allows bookings only', serviceFlow.bookings && !serviceFlow.products);
  check('retail WhatsApp allows products and images', retailFlow.products && retailFlow.images);
  check('retail WhatsApp blocks bookings', !retailFlow.bookings);
  check('legacy WhatsApp context keeps current flows', flowPolicy({ settings: {} }).bookings);

  await db.connect();
  const ownerId = await createAuthUser(`${emailPrefix}-owner@example.com`, 'Type Owner');
  const outsiderId = await createAuthUser(`${emailPrefix}-outsider@example.com`, 'Type Outsider');
  const owner = await signIn(`${emailPrefix}-owner@example.com`);
  const outsider = await signIn(`${emailPrefix}-outsider@example.com`);

  const businessOwner = await createWorkspace(owner, 'Clinic Focus Test', `clinic-focus-${runId}`, 'service');
  const businessOutsider = await createWorkspace(outsider, 'Retail Focus Test', `retail-focus-${runId}`, 'retail');
  businessA = businessOwner.id;
  businessB = businessOutsider.id;

  const answers = {
    primaryGoal: 'serve_more_customers',
    mainPainPoint: 'slow_response',
    customerVolume: '50_to_200',
    teamSize: 'small_team',
    primaryChannel: 'whatsapp',
    serviceCategory: 'clinic',
    bookingLoad: 'many_per_day',
    noShowConcern: 'yes',
  };

  const savedResult = await owner.rpc('workspace_set_onboarding_answers', {
    p_business_id: businessA,
    p_answers: answers,
  });
  check('owner can save type answers', !savedResult.error, savedResult.error?.message);
  const saved = unwrapRpc(savedResult.data);
  checkEqual('saved service category', saved?.type_answers?.serviceCategory, 'clinic');
  checkEqual('saved primary goal', saved?.type_answers?.primaryGoal, 'serve_more_customers');

  const progressResult = await owner.rpc('workspace_get_onboarding_progress', {
    p_business_id: businessA,
  });
  checkEqual(
    'progress read returns type answers',
    unwrapRpc(progressResult.data)?.type_answers?.primaryChannel,
    'whatsapp',
  );

  const outsiderResult = await outsider.rpc('workspace_set_onboarding_answers', {
    p_business_id: businessA,
    p_answers: { serviceCategory: 'salon' },
  });
  check('outsider cannot save another workspace answers', Boolean(outsiderResult.error));

  const anonResult = createTestClient().rpc('workspace_set_onboarding_answers', {
    p_business_id: businessA,
    p_answers: { serviceCategory: 'salon' },
  });
  check('anonymous cannot save onboarding answers', Boolean((await anonResult).error));

  const invalidResult = await owner.rpc('workspace_set_onboarding_answers', {
    p_business_id: businessA,
    p_answers: { serviceCategory: 'shopkeeper' },
  });
  check('invalid answer value is rejected', Boolean(invalidResult.error));

  const accessResult = await owner.rpc('ai_get_assistant_access_v2', {
    p_business_id: businessA,
  });
  const access = unwrapRpc(accessResult.data);
  checkEqual('assistant access includes business type', access?.businessType, 'service');
  checkEqual(
    'assistant access includes onboarding answers',
    access?.onboardingAnswers?.serviceCategory,
    'clinic',
  );
} catch (error) {
  console.error(error);
  results.failures.push(error.message);
} finally {
  await cleanup();
  try {
    await db.end();
  } catch {
    // ignore
  }
}

console.log(
  `\n${results.checks} checks, ${results.failures.length} failure${results.failures.length === 1 ? '' : 's'}`,
);
process.exit(results.failures.length === 0 ? 0 : 1);
