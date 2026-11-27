import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, CheckCircle2, Loader2, Search } from 'lucide-react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { useServiceBooking } from './ServiceBookingContext';
import { findBooking, toPublicBookingServiceError } from './serviceBookingService';

export default function PublicBookingLookupPage() {
  const { storeSlug } = useServiceBooking();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({
    confirmationCode: searchParams.get('code') ?? '',
    customerPhone: '',
  });
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setBooking(null);

    try {
      const result = await findBooking({
        storeSlug,
        confirmationCode: form.confirmationCode,
        customerPhone: form.customerPhone,
      });
      if (!result) {
        setError('No booking matched that confirmation code and phone number.');
        return;
      }
      setBooking(result);
    } catch (lookupError) {
      setError(toPublicBookingServiceError(lookupError).message);
    } finally {
      setLoading(false);
    }
  };

  const servicesPath = `/store/${storeSlug}/bookings`;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Link
        to={servicesPath}
        className="inline-flex items-center gap-2 text-xs font-bold text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All services
      </Link>

      <p className="sf-kicker mt-6">Booking lookup</p>
      <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-900">
        Find your booking
      </h1>
      <p className="mt-3 text-sm leading-6 text-slate-600">
        Enter the confirmation code you saved and the phone number used when booking.
      </p>

      <form
        onSubmit={handleSubmit}
        className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Confirmation code"
            required
            value={form.confirmationCode}
            onChange={(event) =>
              setForm((current) => ({ ...current, confirmationCode: event.target.value }))
            }
            placeholder="A1B2C3D4"
          />
          <FormField
            label="Phone number"
            type="tel"
            required
            autoComplete="tel"
            value={form.customerPhone}
            onChange={(event) =>
              setForm((current) => ({ ...current, customerPhone: event.target.value }))
            }
            placeholder="+250 788 000 000"
          />
        </div>

        {error ? <Alert className="mt-5" variant="error">{error}</Alert> : null}

        <Button type="submit" className="mt-6 h-11 w-full rounded-xl text-xs font-black uppercase tracking-wider" disabled={loading}>
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Search className="h-4 w-4" aria-hidden="true" />
          )}
          Find booking
        </Button>
      </form>

      {booking ? (
        <section className="mt-6 rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="sf-kicker mt-5 text-emerald-600">{booking.status}</p>
          <h2 className="mt-1 text-2xl font-black tracking-tight text-slate-900">
            {booking.serviceName}
          </h2>

          <dl className="mt-6 grid gap-5 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-slate-500">Confirmation code</dt>
              <dd className="mt-1 text-lg font-black tracking-[0.14em] sf-accent-text">
                {booking.confirmationCode}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Date and time</dt>
              <dd className="mt-1 flex items-center gap-2 text-sm font-bold text-slate-900">
                <CalendarDays className="h-4 w-4 sf-accent-text" aria-hidden="true" />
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
        </section>
      ) : null}
    </div>
  );
}
