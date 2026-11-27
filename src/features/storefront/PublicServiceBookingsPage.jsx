import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  Clock3,
  Loader2,
  Users,
} from 'lucide-react';
import { Alert } from '../../components/ui/Alert';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatCurrency } from '../../utils/format';
import { useServiceBooking } from './ServiceBookingContext';
import {
  listBookingServices,
  toPublicBookingServiceError,
} from './serviceBookingService';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function workingHoursSummary(hours = []) {
  if (!Array.isArray(hours) || hours.length === 0) return 'Hours shared by the business';
  return hours
    .filter((entry) => entry?.start && entry?.end)
    .map((entry) => `${DAY_LABELS[Number(entry.day) % 7]} ${entry.start}–${entry.end}`)
    .join(' · ');
}

export default function PublicServiceBookingsPage() {
  const { store, storeSlug } = useServiceBooking();
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    listBookingServices(storeSlug)
      .then((rows) => {
        if (!active) return;
        setServices(rows);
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
    };
  }, [storeSlug]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-slate-950 shadow-2xl">
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950 via-slate-900 to-brand-900" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/55 to-transparent" />
        <div className="relative px-6 py-12 sm:px-10 sm:py-16 lg:px-14">
          <p className="text-[11px] font-black uppercase tracking-[0.2em] text-emerald-300">
            Live booking
          </p>
          <h1 className="mt-3 max-w-3xl text-3xl font-black leading-tight tracking-tight text-white sm:text-5xl">
            Book {store.name} online
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-200 sm:text-base">
            {store.description ||
              'Choose a service, pick an open time and get an immediate confirmation code.'}
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <a
              href="#services"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-xs font-black uppercase tracking-wider text-slate-900 shadow-xl transition hover:bg-brand-50"
            >
              Choose a service
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <Link
              to={`/store/${storeSlug}/bookings/lookup`}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/25 px-5 text-xs font-black uppercase tracking-wider text-white transition hover:bg-white/10"
            >
              Find my booking
            </Link>
          </div>
        </div>
      </section>

      <section id="services" className="mt-12 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="sf-kicker">Available services</p>
            <h2 className="mt-2 text-2xl font-black tracking-tight text-slate-900">
              Pick what you need
            </h2>
          </div>
          {store.contactPhone ? (
            <a
              href={`tel:${store.contactPhone}`}
              className="inline-flex items-center gap-2 text-sm font-bold sf-accent-text"
            >
              Need help? Call {store.contactPhone}
            </a>
          ) : null}
        </div>

        {error ? <Alert className="mt-5" variant="error">{error}</Alert> : null}

        {loading ? (
          <div className="mt-8 flex items-center gap-2 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading services…
          </div>
        ) : services.length === 0 ? (
          <EmptyState
            className="mt-8"
            icon={CalendarDays}
            title="No services available yet"
            description="This business has not published any online bookable services."
          />
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((service) => (
              <article
                key={service.id}
                className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">
                      {service.kind?.replaceAll('_', ' ') || 'Service'}
                    </p>
                    <h3 className="mt-1 truncate text-lg font-black tracking-tight text-slate-900">
                      {service.name}
                    </h3>
                  </div>
                  <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-black sf-accent-text">
                    {formatCurrency(service.price, { currency: service.currency })}
                  </span>
                </div>

                <p className="mt-3 line-clamp-3 min-h-[3.5rem] text-sm leading-6 text-slate-500">
                  {service.description || 'Book this service at a time that works for you.'}
                </p>

                <div className="mt-5 space-y-2 text-xs text-slate-500">
                  <p className="flex items-center gap-2">
                    <Clock3 className="h-4 w-4 sf-accent-text" aria-hidden="true" />
                    {service.durationMinutes} minute session
                  </p>
                  <p className="flex items-center gap-2">
                    <Users className="h-4 w-4 sf-accent-text" aria-hidden="true" />
                    Up to {service.capacity} per slot
                  </p>
                  <p className="flex items-start gap-2">
                    <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 sf-accent-text" aria-hidden="true" />
                    {workingHoursSummary(service.workingHours)}
                  </p>
                </div>

                <Link
                  to={`/store/${storeSlug}/bookings/${service.id}`}
                  className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-xl sf-accent-bg px-4 text-xs font-black uppercase tracking-wider text-white shadow-md transition hover:brightness-95"
                >
                  Choose time
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
