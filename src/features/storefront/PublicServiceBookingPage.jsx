import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Copy,
  Loader2,
  Users,
} from 'lucide-react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { FormField } from '../../components/ui/FormField';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { useServiceBooking } from './ServiceBookingContext';
import {
  createBooking,
  getBookingService,
  getBookingSlots,
  toPublicBookingServiceError,
} from './serviceBookingService';

function tomorrow() {
  return new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function createBaseKey() {
  if (globalThis.crypto?.randomUUID) {
    return `web-booking-${globalThis.crypto.randomUUID()}`;
  }
  return `web-booking-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function slotLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-RW', { timeStyle: 'short' }).format(date);
}

export default function PublicServiceBookingPage() {
  const { store, storeSlug } = useServiceBooking();
  const { offerId } = useParams();
  const [service, setService] = useState(null);
  const [slots, setSlots] = useState([]);
  const [date, setDate] = useState(tomorrow);
  const [form, setForm] = useState({
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    partySize: 1,
    notes: '',
  });
  const [selectedSlot, setSelectedSlot] = useState('');
  const [baseKey, setBaseKey] = useState(createBaseKey);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [booking, setBooking] = useState(null);
  const [copied, setCopied] = useState(false);

  const idempotencyKey = useMemo(() => `${baseKey}-${attempt}`, [baseKey, attempt]);
  const servicesPath = `/store/${storeSlug}/bookings`;

  useEffect(() => {
    let active = true;
    const loadingTimeout = window.setTimeout(() => setLoading(true), 0);

    getBookingService(storeSlug, offerId)
      .then((data) => {
        if (!active) return;
        setService(data);
        setError('');
        setLoading(false);
      })
      .catch((loadError) => {
        if (!active) return;
        setError(toPublicBookingServiceError(loadError).message);
        setLoading(false);
      });

    return () => {
      active = false;
      window.clearTimeout(loadingTimeout);
    };
  }, [offerId, storeSlug]);

  useEffect(() => {
    if (!service) return undefined;
    let active = true;
    const loadingTimeout = window.setTimeout(() => setSlotsLoading(true), 0);

    getBookingSlots(storeSlug, offerId, date)
      .then((rows) => {
        if (!active) return;
        setSlots(rows);
        setSelectedSlot('');
        setError('');
      })
      .catch((loadError) => {
        if (!active) return;
        setError(toPublicBookingServiceError(loadError).message);
      })
      .finally(() => {
        if (active) setSlotsLoading(false);
      });

    return () => {
      active = false;
      window.clearTimeout(loadingTimeout);
    };
  }, [date, offerId, service, storeSlug]);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setAttempt((current) => current + 1);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!selectedSlot) return;

    setSaving(true);
    setError('');
    setCopied(false);

    try {
      const result = await createBooking({
        storeSlug,
        offerId,
        startsAt: selectedSlot,
        customerName: form.customerName,
        customerPhone: form.customerPhone,
        customerEmail: form.customerEmail,
        partySize: form.partySize,
        notes: form.notes,
        idempotencyKey,
      });
      setBooking(result);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (submitError) {
      setError(toPublicBookingServiceError(submitError).message);
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!booking?.confirmationCode) return;
    try {
      await navigator.clipboard.writeText(booking.confirmationCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(`Save this code: ${booking.confirmationCode}`);
    }
  };

  const resetAttempt = () => {
    setBaseKey(createBaseKey());
    setAttempt(0);
  };

  if (loading) {
    return (
      <div className="mx-auto flex max-w-7xl items-center justify-center px-4 py-20 text-sm text-slate-600">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
        Loading service…
      </div>
    );
  }

  if (!service) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <EmptyState
          icon={CalendarDays}
          title="Service unavailable"
          description={error || 'This service is no longer open for online bookings.'}
          action={
            <Link to={servicesPath} className="inline-flex items-center gap-2 text-sm font-bold sf-accent-text">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to services
            </Link>
          }
        />
      </div>
    );
  }

  const availableSlots = slots.filter((row) => row.available);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to={servicesPath}
        className="inline-flex items-center gap-2 text-xs font-bold text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All services
      </Link>

      {booking ? (
        <section className="mx-auto mt-6 max-w-3xl rounded-3xl border border-emerald-200 bg-white p-6 shadow-lg sm:p-10">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
          </span>
          <p className="sf-kicker mt-6 text-emerald-600">Booking confirmed</p>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-slate-900 sm:text-4xl">
            Save your confirmation code
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">{booking.message}</p>

          <div className="mt-7 rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                  Confirmation code
                </p>
                <p className="mt-1 text-3xl font-black tracking-[0.18em] sf-accent-text">
                  {booking.confirmationCode}
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => void handleCopy()}>
                <Copy className="h-4 w-4" aria-hidden="true" />
                {copied ? 'Copied' : 'Copy code'}
              </Button>
            </div>
            <dl className="mt-6 grid gap-5 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500">Service</dt>
                <dd className="mt-1 text-sm font-bold text-slate-900">{booking.serviceName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Date and time</dt>
                <dd className="mt-1 text-sm font-bold text-slate-900">
                  {formatDateTime(booking.startsAt)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Order number</dt>
                <dd className="mt-1 text-sm font-bold text-slate-900">{booking.orderNumber || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Price</dt>
                <dd className="mt-1 text-sm font-bold text-slate-900">
                  {formatCurrency(booking.total, { currency: booking.currency })}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              to={`${servicesPath}/lookup`}
              className="inline-flex h-11 items-center gap-2 rounded-xl sf-accent-bg px-5 text-xs font-black uppercase tracking-wider text-white shadow-md transition hover:brightness-95"
            >
              Find my booking
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Button
              variant="secondary"
              className="h-11"
              onClick={() => {
                setBooking(null);
                setSelectedSlot('');
                resetAttempt();
              }}
            >
              Book another time
            </Button>
            <Link
              to={servicesPath}
              className="inline-flex h-11 items-center px-5 text-xs font-black uppercase tracking-wider text-slate-600 hover:text-slate-900"
            >
              Back to services
            </Link>
          </div>
        </section>
      ) : (
        <div className="mt-6 grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <p className="sf-kicker">{service.kind?.replaceAll('_', ' ') || 'Service'}</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-900">
              {service.name}
            </h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              {service.description || 'Choose an open time and confirm your details.'}
            </p>

            <div className="mt-6 flex flex-wrap gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5">
                <Clock3 className="h-4 w-4 sf-accent-text" aria-hidden="true" />
                {service.durationMinutes} minutes
              </span>
              <span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5">
                <Users className="h-4 w-4 sf-accent-text" aria-hidden="true" />
                Capacity {service.capacity}
              </span>
              <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1.5 font-bold sf-accent-text">
                {formatCurrency(service.price, { currency: service.currency })}
              </span>
            </div>

            <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
              <div>
                <p className="text-sm font-bold text-slate-800">1. Choose a date</p>
                <FormField
                  className="mt-3"
                  type="date"
                  label="Booking date"
                  min={new Date().toISOString().slice(0, 10)}
                  value={date}
                  onChange={(event) => {
                    setDate(event.target.value);
                    setAttempt((current) => current + 1);
                  }}
                  required
                />
              </div>

              <div>
                <p className="text-sm font-bold text-slate-800">2. Choose an open time</p>
                {slotsLoading ? (
                  <p className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Checking availability…
                  </p>
                ) : availableSlots.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-sm text-slate-500">
                    No open times on this date. Try another day.
                  </p>
                ) : (
                  <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {slots.map((row) => (
                      <button
                        key={row.slot}
                        type="button"
                        disabled={!row.available}
                        onClick={() => {
                          setSelectedSlot(row.slot);
                          setAttempt((current) => current + 1);
                        }}
                        className={`h-10 rounded-xl border text-xs font-bold transition ${
                          selectedSlot === row.slot
                            ? 'border-transparent sf-accent-bg text-white shadow-sm'
                            : row.available
                              ? 'border-slate-200 bg-white text-slate-700 hover:border-slate-900'
                              : 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300 line-through'
                        }`}
                      >
                        {slotLabel(row.slot)}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <p className="text-sm font-bold text-slate-800">3. Confirm your details</p>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <FormField
                    label="Full name"
                    required
                    autoComplete="name"
                    value={form.customerName}
                    onChange={(event) => updateField('customerName', event.target.value)}
                    placeholder="Your name"
                  />
                  <FormField
                    label="Phone number"
                    type="tel"
                    required
                    autoComplete="tel"
                    value={form.customerPhone}
                    onChange={(event) => updateField('customerPhone', event.target.value)}
                    placeholder="+250 788 000 000"
                  />
                  <FormField
                    label="Email address (optional)"
                    type="email"
                    autoComplete="email"
                    value={form.customerEmail}
                    onChange={(event) => updateField('customerEmail', event.target.value)}
                    placeholder="you@example.com"
                  />
                  <FormField
                    label="Number of people"
                    type="number"
                    min="1"
                    max={service.capacity}
                    required
                    value={form.partySize}
                    onChange={(event) => updateField('partySize', event.target.value)}
                  />
                </div>
                <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="booking-notes">
                  Notes (optional)
                </label>
                <textarea
                  id="booking-notes"
                  rows="3"
                  value={form.notes}
                  onChange={(event) => updateField('notes', event.target.value)}
                  placeholder="Anything the business should know"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {error ? <Alert variant="error">{error}</Alert> : null}

              <Button
                type="submit"
                className="h-12 w-full rounded-xl text-xs font-black uppercase tracking-wider"
                disabled={saving || !selectedSlot}
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                )}
                Confirm booking
              </Button>
            </form>
          </section>

          <aside className="space-y-5">
            <div className="rounded-3xl border border-slate-200 bg-slate-950 p-6 text-white shadow-lg sm:p-8">
              <p className="text-[11px] font-black uppercase tracking-[0.2em] text-emerald-300">
                Your booking
              </p>
              <h2 className="mt-3 text-2xl font-black tracking-tight">{service.name}</h2>
              <div className="mt-6 space-y-4 text-sm text-slate-300">
                <p className="flex items-center gap-3">
                  <CalendarDays className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  {formatDateTime(selectedSlot || date)}
                </p>
                <p className="flex items-center gap-3">
                  <Clock3 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  {service.durationMinutes} minutes
                </p>
                <p className="flex items-center gap-3">
                  <Users className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  {form.partySize || 1} person
                </p>
              </div>
              <div className="mt-7 border-t border-white/10 pt-5">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-400">Service price</span>
                  <span className="font-black text-white">
                    {formatCurrency(service.price, { currency: service.currency })}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-600">
              <p className="font-bold text-slate-900">Instant confirmation</p>
              <p className="mt-1">
                After you confirm, save the code shown on screen. Use it with your phone number to
                find this booking again.
              </p>
              {store.contactPhone ? (
                <a href={`tel:${store.contactPhone}`} className="mt-3 inline-flex font-bold sf-accent-text">
                  Call {store.contactPhone} for help
                </a>
              ) : null}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
