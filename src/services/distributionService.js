import { getSupabaseClient } from '../lib/supabase/client';

export class DistributionServiceError extends Error {
  constructor(message, { code } = {}) {
    super(message);
    this.name = 'DistributionServiceError';
    this.code = code;
  }
}

function rpcError(error, fallback) {
  if (error instanceof DistributionServiceError) return error;
  return new DistributionServiceError(error?.message || fallback, { code: error?.code });
}

export function mapSupplier(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    contactName: row.contact_name ?? '',
    email: row.email ?? '',
    phone: row.phone ?? '',
    paymentTerms: row.payment_terms ?? '',
    status: row.status,
    createdAt: row.created_at,
  };
}

export function mapPurchaseOrder(row) {
  if (!row) return null;
  return {
    id: row.id,
    poNumber: row.po_number,
    status: row.status,
    supplierName: row.supplier_name,
    currency: row.currency,
    total: Number(row.total ?? 0),
    expectedDate: row.expected_date,
    itemCount: Number(row.item_count ?? 0),
    quantityReceived: Number(row.quantity_received ?? 0),
    quantityOrdered: Number(row.quantity_ordered ?? 0),
    createdAt: row.created_at,
  };
}

export function mapPurchaseOrderItem(row) {
  if (!row) return null;
  return {
    id: row.id,
    productName: row.product_name_snapshot,
    variantName: row.variant_name_snapshot ?? '',
    sku: row.sku_snapshot ?? '',
    quantityOrdered: Number(row.quantity_ordered ?? 0),
    quantityReceived: Number(row.quantity_received ?? 0),
    unitCost: Number(row.unit_cost ?? 0),
  };
}

export async function listSuppliers(businessId) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_list_suppliers',
    { p_business_id: businessId },
  );
  if (error) throw rpcError(error, 'Suppliers could not be loaded.');
  return Array.isArray(data) ? data.map(mapSupplier) : [];
}

export async function createSupplier({
  businessId,
  name,
  contactName,
  email,
  phone,
  paymentTerms,
}) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_create_supplier',
    {
      p_business_id: businessId,
      p_name: name,
      p_contact_name: contactName || null,
      p_email: email || null,
      p_phone: phone || null,
      p_payment_terms: paymentTerms || null,
    },
  );
  if (error) throw rpcError(error, 'The supplier could not be created.');
  return Array.isArray(data) ? data[0] : data;
}

export async function listPurchaseOrders(businessId, status = null) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_list_purchase_orders',
    {
      p_business_id: businessId,
      p_status: status || null,
      p_limit: 100,
    },
  );
  if (error) throw rpcError(error, 'Purchase orders could not be loaded.');
  return Array.isArray(data) ? data.map(mapPurchaseOrder) : [];
}

export async function listPurchaseOrderItems(purchaseOrderId) {
  const { data, error } = await getSupabaseClient()
    .from('commerce_purchase_order_items')
    .select(
      'id, product_name_snapshot, variant_name_snapshot, sku_snapshot, quantity_ordered, quantity_received, unit_cost',
    )
    .eq('purchase_order_id', purchaseOrderId)
    .order('created_at', { ascending: true });
  if (error) throw rpcError(error, 'Purchase order items could not be loaded.');
  return Array.isArray(data) ? data.map(mapPurchaseOrderItem) : [];
}

export async function createPurchaseOrder({
  businessId,
  supplierId,
  items,
  expectedDate,
  notes,
}) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_create_purchase_order',
    {
      p_business_id: businessId,
      p_supplier_id: supplierId,
      p_items: items,
      p_expected_date: expectedDate || null,
      p_notes: notes || null,
    },
  );
  if (error) throw rpcError(error, 'The purchase order could not be created.');
  return Array.isArray(data) ? data[0] : data;
}

export async function updatePurchaseOrderStatus(purchaseOrderId, status) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_update_purchase_order_status',
    {
      p_purchase_order_id: purchaseOrderId,
      p_status: status,
    },
  );
  if (error) throw rpcError(error, 'The purchase order status could not be updated.');
  const row = Array.isArray(data) ? data[0] : data;
  return mapPurchaseOrder({
    ...row,
    supplier_name: '',
    item_count: 0,
    quantity_received: 0,
    quantity_ordered: 0,
  });
}

export async function receivePurchaseOrder(purchaseOrderId, items) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_receive_purchase_order',
    {
      p_purchase_order_id: purchaseOrderId,
      p_items: items,
    },
  );
  if (error) throw rpcError(error, 'The purchase order could not be received.');
  const row = Array.isArray(data) ? data[0] : data;
  return mapPurchaseOrder({
    ...row,
    supplier_name: '',
    item_count: 0,
    quantity_received: 0,
    quantity_ordered: 0,
  });
}
