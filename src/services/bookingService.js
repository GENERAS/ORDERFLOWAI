import { getSupabaseClient } from '../lib/supabase/client';

export class BookingServiceError extends Error {
  constructor(message, { code } = {}) {
    super(message);
    this.name = 'BookingServiceError';
    this.code = code;
  }
}

function unwrapRpc(data) {
  return Array.isArray(data) ? data[0] : data;
}

function rpcError(error, fallback) {
  if (error instanceof BookingServiceError) return error;
  return new BookingServiceError(error?.message || fallback, { code: error?.code });
}

export function mapServiceOffer(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    kind: row.service_kind,
    description: row.description ?? '',
    durationMinutes: Number(row.duration_minutes ?? 0),
    bufferMinutes: Number(row.buffer_minutes ?? 0),
    capacity: Number(row.capacity ?? 1),
    price: Number(row.price ?? 0),
    currency: row.currency,
    status: row.status,
    requireResource: Boolean(row.require_resource),
    workingHours: row.working_hours ?? [],
    advanceBookingMinutes: Number(row.advance_booking_minutes ?? 0),
    maxBookingDays: Number(row.max_booking_days ?? 0),
    productId: row.product_id,
  };
}

export function mapBooking(row) {
  if (!row) return null;
  return {
    id: row.id,
    confirmationCode: row.confirmation_code,
    status: row.status,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    partySize: Number(row.party_size ?? 1),
    source: row.source,
    notes: row.notes ?? '',
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    offerId: row.offer_id,
    offerName: row.offer_name,
    serviceKind: row.service_kind,
    resourceId: row.resource_id,
    resourceName: row.resource_name,
    orderId: row.order_id,
    orderNumber: row.order_number,
  };
}

export async function listServiceOffers(businessId) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_list_service_offers',
    { p_business_id: businessId },
  );
  if (error) throw rpcError(error, 'Services could not be loaded.');
  return Array.isArray(data) ? data.map(mapServiceOffer) : [];
}

export async function createServiceOffer({
  businessId,
  name,
  kind,
  description,
  durationMinutes,
  capacity,
  price,
  requireResource,
  workingHours,
  resourceName,
}) {
  const client = getSupabaseClient();
  const { data, error } = await client.rpc('commerce_create_service_offer', {
    p_business_id: businessId,
    p_name: name,
    p_service_kind: kind,
    p_description: description || null,
    p_duration_minutes: Number(durationMinutes) || 60,
    p_buffer_minutes: 10,
    p_capacity: Number(capacity) || 1,
    p_price: Number(price) || 0,
    p_require_resource: Boolean(requireResource || resourceName),
    p_working_hours: workingHours ?? [],
    p_advance_booking_minutes: 60,
    p_max_booking_days: 60,
  });
  if (error) throw rpcError(error, 'The service could not be created.');
  const offerId = unwrapRpc(data);
  if (resourceName && offerId) {
    const resourceResult = await client.rpc('commerce_create_booking_resource', {
      p_business_id: businessId,
      p_offer_id: offerId,
      p_name: resourceName,
      p_resource_kind: kind === 'car_rental' ? 'vehicle' : kind === 'venue' ? 'venue' : 'other',
      p_metadata: {},
    });
    if (resourceResult.error) {
      throw rpcError(resourceResult.error, 'The service was created but the resource could not be added.');
    }
  }
  return offerId;
}

export async function availableSlots(offerId, date) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_available_slots',
    { p_offer_id: offerId, p_date: date },
  );
  if (error) throw rpcError(error, 'Availability could not be loaded.');
  return Array.isArray(data)
    ? data.map((row) => ({ slot: row.slot, available: Boolean(row.available) }))
    : [];
}

export async function createServiceBooking({
  offerId,
  customerId,
  startsAt,
  partySize = 1,
  notes,
}) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_create_service_booking',
    {
      p_offer_id: offerId,
      p_customer_id: customerId,
      p_starts_at: startsAt,
      p_party_size: Number(partySize) || 1,
      p_resource_id: null,
      p_notes: notes || null,
      p_source: 'dashboard',
    },
  );
  if (error) throw rpcError(error, 'The booking could not be created.');
  return mapBooking(unwrapRpc(data));
}

export async function updateBookingStatus(bookingId, status, reason = '') {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_update_booking_status',
    {
      p_booking_id: bookingId,
      p_status: status,
      p_reason: reason || null,
    },
  );
  if (error) throw rpcError(error, 'The booking status could not be updated.');
  return mapBooking(unwrapRpc(data));
}

export async function listBookings(businessId, { from = null, to = null, limit = 100 } = {}) {
  const { data, error } = await getSupabaseClient().rpc(
    'commerce_list_bookings',
    {
      p_business_id: businessId,
      p_from: from,
      p_to: to,
      p_limit: limit,
    },
  );
  if (error) throw rpcError(error, 'Bookings could not be loaded.');
  return Array.isArray(data) ? data.map(mapBooking) : [];
}
