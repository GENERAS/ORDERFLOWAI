import { getSupabaseClient } from '../../lib/supabase/client';
import { resolveMediaUrls } from '../../services/media/resolveMediaUrls';

const STORE_LOGO_BUCKET = 'store-logos';

const ERROR_MESSAGES = Object.freeze({
  '22023': 'The booking details are invalid. Review them and try again.',
  '23514': 'That time is no longer available. Choose another slot.',
  '28000': 'Sign in again and try once more.',
  '42501': 'Online bookings are not available for this business.',
  '22P02': 'One of the selected records is no longer available.',
});

export class PublicBookingServiceError extends Error {
  constructor(message, { cause, code } = {}) {
    super(message, { cause });
    this.name = 'PublicBookingServiceError';
    this.code = code;
  }
}

function unwrapRpc(data) {
  return Array.isArray(data) ? data[0] : data;
}

function rpcError(error, fallback) {
  if (error instanceof PublicBookingServiceError) return error;
  return new PublicBookingServiceError(error?.message || fallback, {
    cause: error,
    code: error?.code,
  });
}

export function toPublicBookingServiceError(error) {
  if (error instanceof PublicBookingServiceError) return error;

  const code = String(error?.code ?? '');
  let message = ERROR_MESSAGES[code];

  if (code === '22023' && error?.message) message = error.message;
  if (code === '23514' && error?.message) message = error.message;
  if (!message) {
    message = error?.message || 'The booking request could not be completed.';
  }

  return new PublicBookingServiceError(message, {
    cause: error,
    code,
  });
}

export function mapBookingStore(row, logoUrl = null) {
  if (!row) return null;
  return {
    slug: row.store_slug,
    name: row.store_name,
    description: row.description ?? '',
    brandColor: row.brand_color || '#4f46e5',
    logoPath: row.logo_path ?? null,
    logoUrl,
    contactEmail: row.contact_email ?? null,
    contactPhone: row.contact_phone ?? null,
    contactAddress: row.contact_address ?? null,
    currency: row.currency || 'RWF',
  };
}

export function mapBookingOffer(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    kind: row.service_kind,
    description: row.description ?? '',
    durationMinutes: Number(row.duration_minutes ?? 0),
    capacity: Number(row.capacity ?? 1),
    price: Number(row.price ?? 0),
    currency: row.currency || 'RWF',
    workingHours: row.working_hours ?? [],
    maxBookingDays: Number(row.max_booking_days ?? 0),
  };
}

export function mapBookingSlot(row) {
  if (!row) return null;
  return {
    slot: row.slot,
    available: Boolean(row.available),
  };
}

export function mapPublicBooking(row) {
  if (!row) return null;
  return {
    id: row.booking_id,
    confirmationCode: row.confirmation_code,
    status: row.status,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    serviceName: row.service_name,
    orderNumber: row.order_number ?? '',
    total: Number(row.total ?? 0),
    currency: row.currency || 'RWF',
    message: row.message ?? '',
  };
}

export async function getBookingStore(storeSlug) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('storefront_get_booking_store', {
    p_store_slug: storeSlug,
  });
  if (error) throw rpcError(error, 'This booking page is not available.');

  const row = unwrapRpc(data);
  if (!row) throw new PublicBookingServiceError('This booking page is not available.');

  let logoUrl = row.logo_url ?? null;
  if (!logoUrl && row.logo_path) {
    const urls = await resolveMediaUrls([row.logo_path], { bucket: STORE_LOGO_BUCKET });
    logoUrl = urls.get(row.logo_path) ?? null;
  }

  return mapBookingStore(row, logoUrl);
}

export async function listBookingServices(storeSlug) {
  const { data, error } = await getSupabaseClient().rpc('storefront_list_service_offers', {
    p_store_slug: storeSlug,
  });
  if (error) throw rpcError(error, 'Services could not be loaded.');
  return Array.isArray(data) ? data.map(mapBookingOffer).filter(Boolean) : [];
}

export async function getBookingService(storeSlug, offerId) {
  const { data, error } = await getSupabaseClient().rpc('storefront_get_service_offer', {
    p_store_slug: storeSlug,
    p_offer_id: offerId,
  });
  if (error) throw rpcError(error, 'This service is not available.');

  const row = unwrapRpc(data);
  if (!row) throw new PublicBookingServiceError('This service is not available.');
  return mapBookingOffer(row);
}

export async function getBookingSlots(storeSlug, offerId, date) {
  const { data, error } = await getSupabaseClient().rpc('storefront_available_slots', {
    p_store_slug: storeSlug,
    p_offer_id: offerId,
    p_date: date,
  });
  if (error) throw rpcError(error, 'Availability could not be loaded.');
  return Array.isArray(data) ? data.map(mapBookingSlot).filter(Boolean) : [];
}

export async function createBooking({
  storeSlug,
  offerId,
  startsAt,
  customerName,
  customerPhone,
  customerEmail,
  partySize = 1,
  notes,
  idempotencyKey,
}) {
  const { data, error } = await getSupabaseClient().rpc('storefront_create_service_booking', {
    p_store_slug: storeSlug,
    p_offer_id: offerId,
    p_starts_at: startsAt,
    p_customer_name: customerName,
    p_customer_phone: customerPhone,
    p_customer_email: customerEmail || null,
    p_party_size: Number(partySize) || 1,
    p_notes: notes || null,
    p_idempotency_key: idempotencyKey,
  });
  if (error) throw rpcError(error, 'The booking could not be created.');
  return mapPublicBooking(unwrapRpc(data));
}

export async function findBooking({ storeSlug, confirmationCode, customerPhone }) {
  const { data, error } = await getSupabaseClient().rpc('storefront_get_service_booking', {
    p_store_slug: storeSlug,
    p_confirmation_code: confirmationCode,
    p_customer_phone: customerPhone,
  });
  if (error) throw rpcError(error, 'The booking could not be found.');
  return mapPublicBooking(unwrapRpc(data));
}
