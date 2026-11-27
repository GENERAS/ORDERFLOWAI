import { getSupabaseClient } from '../lib/supabase/client';

export class WholesaleServiceError extends Error {
  constructor(message, { code } = {}) {
    super(message);
    this.name = 'WholesaleServiceError';
    this.code = code;
  }
}

function rpcError(error, fallback) {
  if (error instanceof WholesaleServiceError) return error;
  return new WholesaleServiceError(error?.message || fallback, { code: error?.code });
}

export function mapPriceRule(row) {
  if (!row) return null;
  return {
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    customerId: row.customer_id ?? null,
    customerName: row.customer_name ?? 'All customers',
    minQuantity: Number(row.min_quantity ?? 1),
    unitPrice: Number(row.unit_price ?? 0),
    currency: row.currency,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function mapQuote(row) {
  if (!row) return null;
  return {
    id: row.id,
    quoteNumber: row.quote_number,
    status: row.status,
    customerName: row.customer_name,
    currency: row.currency,
    subtotal: Number(row.subtotal ?? 0),
    total: Number(row.total ?? 0),
    validUntil: row.valid_until,
    acceptedOrderNumber: row.accepted_order_number ?? null,
    itemCount: Number(row.item_count ?? 0),
    createdAt: row.created_at,
  };
}

export async function listPriceRules(businessId) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_wholesale_list_price_rules',
    { p_business_id: businessId },
  );
  if (error) throw rpcError(error, 'Bulk price rules could not be loaded.');
  return Array.isArray(data) ? data.map(mapPriceRule) : [];
}

export async function savePriceRule({
  businessId,
  productId,
  customerId,
  minQuantity,
  unitPrice,
  currency,
  status = 'active',
  ruleId = null,
}) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_wholesale_upsert_price_rule',
    {
      p_business_id: businessId,
      p_product_id: productId,
      p_customer_id: customerId || null,
      p_min_quantity: Number(minQuantity) || 1,
      p_unit_price: Number(unitPrice) || 0,
      p_currency: currency,
      p_status: status,
      p_rule_id: ruleId || null,
    },
  );
  if (error) throw rpcError(error, 'The bulk price rule could not be saved.');
  return Array.isArray(data) ? data[0] : data;
}

export async function resolveWholesalePrice({
  businessId,
  customerId,
  productId,
  quantity,
  basePrice,
}) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_wholesale_resolve_price',
    {
      p_business_id: businessId,
      p_customer_id: customerId || null,
      p_product_id: productId,
      p_quantity: Number(quantity) || 1,
      p_base_price: basePrice == null ? null : Number(basePrice),
    },
  );
  if (error) throw rpcError(error, 'The bulk price could not be calculated.');
  return Number(Array.isArray(data) ? data[0] : data);
}

export async function listQuotes(businessId, status = null) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_wholesale_list_quotes',
    {
      p_business_id: businessId,
      p_status: status || null,
      p_limit: 100,
    },
  );
  if (error) throw rpcError(error, 'Wholesale quotes could not be loaded.');
  return Array.isArray(data) ? data.map(mapQuote) : [];
}

export async function createQuote({
  businessId,
  customerId,
  items,
  notes,
  validUntil,
}) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_wholesale_create_quote',
    {
      p_business_id: businessId,
      p_customer_id: customerId,
      p_items: items,
      p_notes: notes || null,
      p_valid_until: validUntil || null,
    },
  );
  if (error) throw rpcError(error, 'The wholesale quote could not be created.');
  return Array.isArray(data) ? data[0] : data;
}

export async function updateQuoteStatus(quoteId, status) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_wholesale_update_quote_status',
    {
      p_quote_id: quoteId,
      p_status: status,
    },
  );
  if (error) throw rpcError(error, 'The quote status could not be updated.');
  const row = Array.isArray(data) ? data[0] : data;
  return mapQuote(row);
}
