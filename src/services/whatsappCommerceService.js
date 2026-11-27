import { getSupabaseClient } from '../lib/supabase/client';

const PAYMENT_METHODS = Object.freeze([
  { value: 'mtn_momo', label: 'MTN Mobile Money' },
  { value: 'airtel_money', label: 'Airtel Money' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'pay_at_shop', label: 'Pay at shop' },
]);

export const WHATSAPP_PAYMENT_METHODS = PAYMENT_METHODS;

function unwrapRpc(data) {
  return Array.isArray(data) ? data[0] ?? null : data ?? null;
}

function serviceError(error, fallback) {
  const message = String(error?.message ?? error?.error ?? '').trim();
  return new Error(message || fallback);
}

export async function getWhatsappCommerceSettings(businessId) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('whatsapp_commerce_get_settings', {
    p_business_id: businessId,
  });
  if (error) throw serviceError(error, 'WhatsApp commerce settings could not be loaded.');
  return unwrapRpc(data) ?? {};
}

export async function updateWhatsappCommerceSettings(businessId, values) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('whatsapp_commerce_upsert_settings', {
    p_business_id: businessId,
    p_enabled: Boolean(values.enabled),
    p_greeting: values.greeting,
    p_payment_methods: values.paymentMethods,
    p_delivery_fee: Number(values.deliveryFee) || 0,
    p_currency: values.currency,
    p_auto_reply: values.autoReply !== false,
    p_handoff_enabled: values.handoffEnabled !== false,
    p_notification_email: values.notificationEmail || null,
    p_notify_on_order: values.notifyOnOrder !== false,
    p_notify_on_payment: values.notifyOnPayment !== false,
    p_notify_on_status: values.notifyOnStatus !== false,
  });
  if (error) throw serviceError(error, 'WhatsApp commerce settings could not be saved.');
  return unwrapRpc(data) ?? {};
}

async function readFunctionError(error) {
  const response = error?.context ?? error?.response;
  if (response && typeof response.json === 'function') {
    try {
      const payload = await response.json();
      return String(payload?.message ?? payload?.error ?? error.message);
    } catch {
      return error.message;
    }
  }
  return error.message;
}

export async function dispatchCommerceNotifications(businessId) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('notification-dispatcher', {
    body: { businessId },
  });
  if (error) throw new Error(await readFunctionError(error));
  return data ?? {};
}
