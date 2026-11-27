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
      '  node --env-file=.env.local scripts/wholesale-distribution-tests.mjs',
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
const emailPrefix = `b2b-flows-${runId}`;
const password = 'B2bFlows!Pass123';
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

function checkRpcError(name, result) {
  check(name, Boolean(result.error), result.error?.message ?? 'expected an error');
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
    applicationName: 'orderflow-ai-wholesale-distribution-tests',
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

async function insertProduct(businessId, name, price) {
  const id = randomUUID();
  await db.query(
    `insert into public.products (id, business_id, name, status, price, currency)
     values ($1, $2, $3, 'active', $4, 'RWF')`,
    [id, businessId, name, price],
  );
  return id;
}

async function insertCustomer(businessId, fullName) {
  const id = randomUUID();
  await db.query(
    `insert into public.customers (id, business_id, full_name, email)
     values ($1, $2, $3, $4)`,
    [id, businessId, fullName, `${id}@example.test`],
  );
  return id;
}

function unwrap(data) {
  return Array.isArray(data) ? data[0] : data;
}

try {
  await db.connect();

  const wholesaleOwnerId = await createAuthUser(
    `${emailPrefix}-wholesale@example.test`,
    'Wholesale Owner',
  );
  const distributionOwnerId = await createAuthUser(
    `${emailPrefix}-distribution@example.test`,
    'Distribution Owner',
  );
  const retailOwnerId = await createAuthUser(
    `${emailPrefix}-retail@example.test`,
    'Retail Owner',
  );
  const outsiderId = await createAuthUser(
    `${emailPrefix}-outsider@example.test`,
    'Outsider',
  );

  const wholesaleId = randomUUID();
  const distributionId = randomUUID();
  const retailId = randomUUID();

  await insertBusiness({
    id: wholesaleId,
    name: `Wholesale ${runId}`,
    slug: `wholesale-flow-${runId}`,
    businessType: 'wholesale',
    industry: 'wholesale',
  });
  await insertBusiness({
    id: distributionId,
    name: `Distribution ${runId}`,
    slug: `distribution-flow-${runId}`,
    businessType: 'distribution',
    industry: 'logistics',
  });
  await insertBusiness({
    id: retailId,
    name: `Retail ${runId}`,
    slug: `retail-flow-${runId}`,
    businessType: 'retail',
    industry: 'fashion',
  });

  await addMember(wholesaleId, wholesaleOwnerId, 'owner');
  await addMember(distributionId, distributionOwnerId, 'owner');
  await addMember(retailId, retailOwnerId, 'owner');
  await addMember(retailId, outsiderId, 'staff');

  const wholesaleProductId = await insertProduct(wholesaleId, 'Bulk Product', 100);
  const distributionProductId = await insertProduct(distributionId, 'Distributed Product', 40);
  const wholesaleCustomerId = await insertCustomer(wholesaleId, 'Reseller One');

  const wholesale = await signIn(`${emailPrefix}-wholesale@example.test`);
  const distribution = await signIn(`${emailPrefix}-distribution@example.test`);
  const retail = await signIn(`${emailPrefix}-retail@example.test`);
  const outsider = await signIn(`${emailPrefix}-outsider@example.test`);

  const wholesaleModules = await wholesale.rpc('workspace_get_modules', {
    p_business_id: wholesaleId,
  });
  const distributionModules = await distribution.rpc('workspace_get_modules', {
    p_business_id: distributionId,
  });
  const retailModules = await retail.rpc('workspace_get_modules', {
    p_business_id: retailId,
  });

  const wholesaleModuleMap = new Map(
    (wholesaleModules.data ?? []).map((row) => [row.module_code, row]),
  );
  const distributionModuleMap = new Map(
    (distributionModules.data ?? []).map((row) => [row.module_code, row]),
  );
  const retailModuleMap = new Map(
    (retailModules.data ?? []).map((row) => [row.module_code, row]),
  );

  checkEqual(
    'wholesale pricing enabled for wholesale',
    wholesaleModuleMap.get('wholesale_pricing')?.enabled,
    true,
  );
  checkEqual(
    'supplier orders hidden for wholesale',
    wholesaleModuleMap.get('supplier_orders')?.enabled,
    false,
  );
  checkEqual(
    'supplier orders enabled for distribution',
    distributionModuleMap.get('supplier_orders')?.enabled,
    true,
  );
  checkEqual(
    'wholesale pricing hidden for distribution',
    distributionModuleMap.get('wholesale_pricing')?.enabled,
    false,
  );
  checkEqual(
    'wholesale pricing hidden for retail',
    retailModuleMap.get('wholesale_pricing')?.enabled,
    false,
  );
  checkEqual(
    'supplier orders hidden for retail',
    retailModuleMap.get('supplier_orders')?.enabled,
    false,
  );

  checkRpcError(
    'anonymous cannot list wholesale price rules',
    await anon.rpc('commerce_wholesale_list_price_rules', { p_business_id: wholesaleId }),
  );
  checkRpcError(
    'anonymous cannot list purchase orders',
    await anon.rpc('commerce_list_purchase_orders', { p_business_id: distributionId }),
  );
  checkRpcError(
    'retail cannot list wholesale price rules',
    await retail.rpc('commerce_wholesale_list_price_rules', { p_business_id: retailId }),
  );
  checkRpcError(
    'retail cannot list suppliers',
    await retail.rpc('commerce_list_suppliers', { p_business_id: retailId }),
  );

  const outsiderRules = await outsider.rpc('commerce_wholesale_list_price_rules', {
    p_business_id: wholesaleId,
  });
  checkRpcError('outsider cannot list another workspace price rules', outsiderRules);

  const ruleResult = await wholesale.rpc('commerce_wholesale_upsert_price_rule', {
    p_business_id: wholesaleId,
    p_product_id: wholesaleProductId,
    p_customer_id: wholesaleCustomerId,
    p_min_quantity: 2,
    p_unit_price: 80,
    p_currency: 'RWF',
    p_status: 'active',
  });
  check('owner can create a bulk price rule', !ruleResult.error, ruleResult.error?.message);

  const rules = await wholesale.rpc('commerce_wholesale_list_price_rules', {
    p_business_id: wholesaleId,
  });
  checkEqual('bulk price rule listed', rules.data?.length ?? 0, 1);
  checkEqual('bulk price rule unit price', Number(rules.data?.[0]?.unit_price), 80);

  const resolved = await wholesale.rpc('commerce_wholesale_resolve_price', {
    p_business_id: wholesaleId,
    p_customer_id: wholesaleCustomerId,
    p_product_id: wholesaleProductId,
    p_quantity: 2,
    p_base_price: 100,
  });
  checkEqual('bulk price resolves for eligible quantity', Number(unwrap(resolved.data)), 80);

  const quoteResult = await wholesale.rpc('commerce_wholesale_create_quote', {
    p_business_id: wholesaleId,
    p_customer_id: wholesaleCustomerId,
    p_items: [{ product_id: wholesaleProductId, quantity: 3 }],
    p_notes: 'Quarterly reseller order',
  });
  check('owner can create a wholesale quote', !quoteResult.error, quoteResult.error?.message);
  const quoteId = unwrap(quoteResult.data);

  const quoteRows = await wholesale.rpc('commerce_wholesale_list_quotes', {
    p_business_id: wholesaleId,
    p_status: 'draft',
    p_limit: 100,
  });
  checkEqual('draft quote listed', quoteRows.data?.length ?? 0, 1);
  checkEqual('quote total uses bulk price', Number(quoteRows.data?.[0]?.total), 240);

  const presented = await wholesale.rpc('commerce_wholesale_update_quote_status', {
    p_quote_id: quoteId,
    p_status: 'presented',
  });
  check('quote can be presented', !presented.error, presented.error?.message);

  const accepted = await wholesale.rpc('commerce_wholesale_update_quote_status', {
    p_quote_id: quoteId,
    p_status: 'accepted',
  });
  check('quote can be accepted', !accepted.error, accepted.error?.message);
  const acceptedOrderId = unwrap(accepted.data)?.accepted_order_id ?? null;
  check('accepted quote creates an order', Boolean(acceptedOrderId));

  if (acceptedOrderId) {
    const orderCheck = await db.query(
      `select o.total, oi.unit_price, oi.quantity
       from public.orders o
       join public.order_items oi on oi.order_id = o.id
       where o.id = $1`,
      [acceptedOrderId],
    );
    checkEqual('accepted order uses quoted unit price', Number(orderCheck.rows[0]?.unit_price), 80);
    checkEqual('accepted order quantity', Number(orderCheck.rows[0]?.quantity), 3);
    checkEqual('accepted order total', Number(orderCheck.rows[0]?.total), 240);
  }

  const supplierResult = await distribution.rpc('commerce_create_supplier', {
    p_business_id: distributionId,
    p_name: `Supplier ${runId}`,
    p_contact_name: 'Supply Contact',
    p_email: `supplier-${runId}@example.test`,
    p_phone: '+250788000123',
    p_payment_terms: 'Net 7',
  });
  check('owner can create a supplier', !supplierResult.error, supplierResult.error?.message);
  const supplierId = unwrap(supplierResult.data);

  const purchaseOrderResult = await distribution.rpc('commerce_create_purchase_order', {
    p_business_id: distributionId,
    p_supplier_id: supplierId,
    p_items: [{ product_id: distributionProductId, quantity: 12, unit_cost: 25 }],
    p_notes: 'Restock',
  });
  check(
    'owner can create a purchase order',
    !purchaseOrderResult.error,
    purchaseOrderResult.error?.message,
  );
  const purchaseOrderId = unwrap(purchaseOrderResult.data);

  const poItemResult = await db.query(
    'select id, quantity_ordered from public.commerce_purchase_order_items where purchase_order_id = $1',
    [purchaseOrderId],
  );
  checkEqual('purchase order item created', poItemResult.rows.length, 1);

  const sent = await distribution.rpc('commerce_update_purchase_order_status', {
    p_purchase_order_id: purchaseOrderId,
    p_status: 'sent',
  });
  check('purchase order can be sent', !sent.error, sent.error?.message);

  const received = await distribution.rpc('commerce_receive_purchase_order', {
    p_purchase_order_id: purchaseOrderId,
    p_items: [{ item_id: poItemResult.rows[0].id, quantity: 12 }],
  });
  check('purchase order stock can be received', !received.error, received.error?.message);
  checkEqual(
    'purchase order marked received',
    unwrap(received.data)?.status,
    'received',
  );

  const stockCheck = await db.query(
    `select i.physical_quantity
     from public.inventory_items i
     where i.business_id = $1 and i.product_id = $2`,
    [distributionId, distributionProductId],
  );
  checkEqual('received stock recorded in inventory', Number(stockCheck.rows[0]?.physical_quantity), 12);

  const movementCheck = await db.query(
    `select operation, quantity_change
     from public.stock_movements
     where business_id = $1 and product_id = $2 and operation = 'receive'`,
    [distributionId, distributionProductId],
  );
  checkEqual('receive stock movement created', movementCheck.rows.length, 1);
  checkEqual('receive stock movement quantity', Number(movementCheck.rows[0]?.quantity_change), 12);

  console.log(
    `\n${results.checks} checks, ${results.failures.length} failures`,
  );
  if (results.failures.length) process.exitCode = 1;
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await db.end();
}
