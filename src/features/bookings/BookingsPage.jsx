import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, ExternalLink, Loader2, Plus, RefreshCw } from 'lucide-react';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { FormField } from '../../components/ui/FormField';
import { SelectField } from '../../components/ui/SelectField';
import { searchCustomers } from '../../services/customerService';
import { getStoreProfile } from '../../features/storefront/storefrontService';
import {
  availableSlots,
  BookingServiceError,
  createServiceBooking,
  createServiceOffer,
  listBookings,
  listServiceOffers,
  mapBooking,
  updateBookingStatus,
} from '../../services/bookingService';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { useAuth } from '../auth/authContext';

const SERVICE_KINDS = [
  { value: 'salon', label: 'Salon' },
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'hotel', label: 'Hotel' },
  { value: 'car_rental', label: 'Car rental' },
  { value: 'venue', label: 'Venue' },
  { value: 'consulting', label: 'Consulting' },
  { value: 'repair', label: 'Repair service' },
];

const BOOKING_STATUSES = [
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'checked_in', label: 'Checked in' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'no_show', label: 'No show' },
];

const DEFAULT_WORKING_HOURS = [1, 2, 3, 4, 5, 6].map((day) => ({
  day,
  start: '09:00',
  end: '17:00',
}));

function errorMessage(error, fallback) {
  if (error instanceof BookingServiceError || error instanceof Error) {
    return error.message || fallback;
  }
  return fallback;
}

function statusBadge(status) {
  if (status === 'confirmed') return { label: 'Confirmed', variant: 'success' };
  if (status === 'checked_in') return { label: 'Checked in', variant: 'brand' };
  if (status === 'completed') return { label: 'Completed', variant: 'neutral' };
  if (status === 'cancelled') return { label: 'Cancelled', variant: 'danger' };
  if (status === 'no_show') return { label: 'No show', variant: 'warning' };
  return { label: status, variant: 'warning' };
}

export default function BookingsPage() {
  const { activeBusiness, activeMembership } = useAuth();
  const businessId = activeBusiness?.id;
  const canManage = ['owner', 'admin', 'manager', 'staff'].includes(activeMembership?.role);
  const canConfigure = ['owner', 'admin', 'manager'].includes(activeMembership?.role);

  const [offers, setOffers] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [storeProfile, setStoreProfile] = useState(null);
  const [slots, setSlots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [savingService, setSavingService] = useState(false);
  const [savingBooking, setSavingBooking] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [serviceForm, setServiceForm] = useState({
    name: '',
    kind: 'salon',
    description: '',
    durationMinutes: 60,
    capacity: 1,
    price: 0,
    resourceName: '',
  });
  const [bookingForm, setBookingForm] = useState({
    offerId: '',
    customerId: '',
    date: new Date().toISOString().slice(0, 10),
    slot: '',
    partySize: 1,
    notes: '',
  });

  const load = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      const [offerRows, customerResult, bookingRows, profile] = await Promise.all([
        listServiceOffers(businessId),
        searchCustomers({ businessId, pageSize: 100 }),
        listBookings(businessId),
        getStoreProfile(businessId).catch(() => null),
      ]);
      setOffers(offerRows);
      setCustomers(customerResult.data ?? []);
      setBookings(bookingRows);
      setStoreProfile(profile);
      setBookingForm((current) => ({
        ...current,
        offerId: current.offerId || offerRows[0]?.id || '',
        customerId: current.customerId || customerResult.data?.[0]?.id || '',
      }));
      setError('');
    } catch (loadError) {
      setError(errorMessage(loadError, 'Services and bookings could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [load]);

  useEffect(() => {
    if (!bookingForm.offerId || !bookingForm.date) {
      const timeout = window.setTimeout(() => setSlots([]), 0);
      return () => window.clearTimeout(timeout);
    }
    const timeout = window.setTimeout(() => {
      setSlotsLoading(true);
      availableSlots(bookingForm.offerId, bookingForm.date)
        .then((rows) => {
          setSlots(rows.filter((row) => row.available));
          setError('');
        })
        .catch((slotError) => setError(errorMessage(slotError, 'Availability could not be loaded.')))
        .finally(() => setSlotsLoading(false));
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [bookingForm.date, bookingForm.offerId]);

  if (!businessId) return null;

  const handleCreateService = async (event) => {
    event.preventDefault();
    if (!canConfigure) return;
    setSavingService(true);
    setError('');
    setSuccess('');
    try {
      await createServiceOffer({
        businessId,
        ...serviceForm,
        workingHours: DEFAULT_WORKING_HOURS,
      });
      setSuccess('Service added to the shared catalogue and ready for bookings.');
      setServiceForm({
        name: '',
        kind: 'salon',
        description: '',
        durationMinutes: 60,
        capacity: 1,
        price: 0,
        resourceName: '',
      });
      await load();
    } catch (createError) {
      setError(errorMessage(createError, 'The service could not be created.'));
    } finally {
      setSavingService(false);
    }
  };

  const handleCreateBooking = async (event) => {
    event.preventDefault();
    if (!canManage || !bookingForm.slot) return;
    setSavingBooking(true);
    setError('');
    setSuccess('');
    try {
      const booking = await createServiceBooking({
        offerId: bookingForm.offerId,
        customerId: bookingForm.customerId,
        startsAt: bookingForm.slot,
        partySize: bookingForm.partySize,
        notes: bookingForm.notes,
      });
      setSuccess(`Booking ${booking.confirmationCode} confirmed and added to orders.`);
      setBookingForm((current) => ({ ...current, slot: '', notes: '' }));
      await load();
    } catch (createError) {
      setError(errorMessage(createError, 'The booking could not be created.'));
    } finally {
      setSavingBooking(false);
    }
  };

  const handleStatusChange = async (booking, status) => {
    setUpdatingId(booking.id);
    setError('');
    setSuccess('');
    try {
      const updated = mapBooking(await updateBookingStatus(booking.id, status));
      setBookings((current) => current.map((row) => (row.id === updated.id ? updated : row)));
      setSuccess(`Booking ${updated.confirmationCode} updated.`);
    } catch (updateError) {
      setError(errorMessage(updateError, 'The booking status could not be updated.'));
    } finally {
      setUpdatingId(null);
    }
  };

  const selectedOffer = offers.find((offer) => offer.id === bookingForm.offerId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-slate-900">Service bookings</h1>
            <Badge variant="brand">Calendar</Badge>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            One reusable engine for salons, restaurants, hotels, rentals, venues, consultants and
            repairs. Each booking creates a normal order in the central order system.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {storeProfile?.slug ? (
            <a
              href={`/store/${storeProfile.slug}/bookings`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white shadow-sm transition hover:bg-brand-700"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Customer booking page
            </a>
          ) : null}
          <Button variant="secondary" onClick={() => void load()} disabled={loading}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Add a service</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={handleCreateService}>
              <FormField
                label="Service name"
                required
                value={serviceForm.name}
                onChange={(event) => setServiceForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="Haircut, table booking, repair inspection"
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  label="Service type"
                  value={serviceForm.kind}
                  options={SERVICE_KINDS}
                  onChange={(event) => setServiceForm((current) => ({ ...current, kind: event.target.value }))}
                />
                <FormField
                  label="Duration in minutes"
                  type="number"
                  required
                  min="15"
                  max="1440"
                  value={serviceForm.durationMinutes}
                  onChange={(event) => setServiceForm((current) => ({ ...current, durationMinutes: event.target.value }))}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  label="Capacity per slot"
                  type="number"
                  required
                  min="1"
                  value={serviceForm.capacity}
                  onChange={(event) => setServiceForm((current) => ({ ...current, capacity: event.target.value }))}
                />
                <FormField
                  label="Price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={serviceForm.price}
                  onChange={(event) => setServiceForm((current) => ({ ...current, price: event.target.value }))}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700" htmlFor="service-description">
                  Description
                </label>
                <textarea
                  id="service-description"
                  value={serviceForm.description}
                  onChange={(event) => setServiceForm((current) => ({ ...current, description: event.target.value }))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  rows="3"
                />
              </div>
              <FormField
                label="Resource name (optional)"
                value={serviceForm.resourceName}
                onChange={(event) => setServiceForm((current) => ({ ...current, resourceName: event.target.value }))}
                placeholder="Chair 1, Room 2, Vehicle 3"
              />
              <Button type="submit" disabled={!canConfigure || savingService}>
                {savingService ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Add service
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Create a booking</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={handleCreateBooking}>
              <SelectField
                label="Service"
                required
                value={bookingForm.offerId}
                options={offers.map((offer) => ({
                  value: offer.id,
                  label: `${offer.name} · ${offer.durationMinutes} min · ${formatCurrency(offer.price, { currency: offer.currency })}`,
                }))}
                onChange={(event) => setBookingForm((current) => ({ ...current, offerId: event.target.value, slot: '' }))}
              />
              <SelectField
                label="Customer"
                required
                value={bookingForm.customerId}
                options={customers.map((customer) => ({ value: customer.id, label: customer.fullName }))}
                onChange={(event) => setBookingForm((current) => ({ ...current, customerId: event.target.value }))}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  label="Date"
                  type="date"
                  required
                  value={bookingForm.date}
                  onChange={(event) => setBookingForm((current) => ({ ...current, date: event.target.value, slot: '' }))}
                />
                <FormField
                  label="Party size"
                  type="number"
                  required
                  min="1"
                  max={selectedOffer?.capacity ?? 1}
                  value={bookingForm.partySize}
                  onChange={(event) => setBookingForm((current) => ({ ...current, partySize: event.target.value }))}
                />
              </div>
              <SelectField
                label="Available time"
                required
                value={bookingForm.slot}
                placeholder={slotsLoading ? 'Loading availability…' : 'Choose an available time'}
                options={slots.map((item) => ({
                  value: item.slot,
                  label: new Date(item.slot).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                }))}
                disabled={slotsLoading || slots.length === 0}
                onChange={(event) => setBookingForm((current) => ({ ...current, slot: event.target.value }))}
              />
              <div>
                <label className="text-sm font-medium text-slate-700" htmlFor="booking-notes">
                  Notes
                </label>
                <textarea
                  id="booking-notes"
                  value={bookingForm.notes}
                  onChange={(event) => setBookingForm((current) => ({ ...current, notes: event.target.value }))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  rows="2"
                />
              </div>
              <Button type="submit" disabled={!canManage || !bookingForm.slot || savingBooking}>
                {savingBooking ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarDays className="h-4 w-4" />}
                Confirm booking
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Upcoming bookings</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-10 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : bookings.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Time</th>
                    <th className="py-2 pr-4">Service</th>
                    <th className="py-2 pr-4">Customer</th>
                    <th className="py-2 pr-4">Code</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bookings.map((booking) => (
                    <tr key={booking.id}>
                      <td className="py-3 pr-4 text-slate-700">{formatDateTime(booking.startsAt)}</td>
                      <td className="py-3 pr-4 text-slate-700">
                        {booking.offerName}
                        {booking.resourceName ? <span className="block text-xs text-slate-500">{booking.resourceName}</span> : null}
                      </td>
                      <td className="py-3 pr-4 text-slate-700">{booking.customerName}</td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-600">{booking.confirmationCode}</td>
                      <td className="py-3 pr-4">
                        <Badge variant={statusBadge(booking.status).variant}>
                          {statusBadge(booking.status).label}
                        </Badge>
                      </td>
                      <td className="py-3">
                        <select
                          value={booking.status}
                          onChange={(event) => void handleStatusChange(booking, event.target.value)}
                          disabled={!canManage || updatingId === booking.id}
                          className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                        >
                          {BOOKING_STATUSES.map((status) => (
                            <option key={status.value} value={status.value}>{status.label}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={CalendarDays}
              title="No bookings yet"
              description="Add a service, choose an available time and confirm the first booking."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
