import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ClipboardList,
  Loader2,
  Menu,
  MessageCircle,
  Phone,
  Store as StoreIcon,
  X,
} from 'lucide-react';
import { Link, Outlet, useLocation, useParams } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import {
  getBookingStore,
  toPublicBookingServiceError,
} from './serviceBookingService';
import { ServiceBookingContext } from './ServiceBookingContext';

export default function ServiceBookingLayout() {
  const { storeSlug } = useParams();
  const location = useLocation();
  const [store, setStore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const loadingTimeout = window.setTimeout(() => setLoading(true), 0);

    getBookingStore(storeSlug)
      .then((data) => {
        if (!active) return;
        setStore(data);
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
  }, [storeSlug]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setMobileOpen(false), 0);
    return () => window.clearTimeout(timeout);
  }, [location.pathname]);

  const basePath = `/store/${storeSlug}/bookings`;
  const isServices = location.pathname === basePath;
  const isLookup = location.pathname.endsWith('/lookup');
  const mobileNavItemClass =
    'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition';

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading booking page…
        </div>
      </div>
    );
  }

  if (error || !store) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-lg">
          <Alert variant="error" title="Bookings unavailable">
            {error || 'This booking page could not be found.'}
          </Alert>
          <Button className="mt-5" variant="secondary" onClick={() => window.history.back()}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Go back
          </Button>
        </div>
      </div>
    );
  }

  const accent = store.brandColor;
  const contactHref = store.contactEmail
    ? `mailto:${store.contactEmail}`
    : store.contactPhone
      ? `tel:${store.contactPhone}`
      : '#contact';

  return (
    <ServiceBookingContext.Provider value={{ store, storeSlug }}>
      <div
        className="sf-root min-h-screen bg-slate-50 pb-[calc(4rem+env(safe-area-inset-bottom))] text-slate-900 md:pb-0"
        style={{ '--sf-accent': accent }}
      >
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 py-3">
              <Link
                to={basePath}
                className="flex min-w-0 shrink-0 items-center gap-2.5"
              >
                <span className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-gray-200/80 bg-gray-50">
                  {store.logoUrl ? (
                    <img
                      src={store.logoUrl}
                      alt={`${store.name} logo`}
                      loading="eager"
                      fetchPriority="high"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span
                      className="flex h-full w-full items-center justify-center text-xs font-black text-white"
                      style={{ backgroundColor: accent }}
                    >
                      {store.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1 truncate text-sm font-black tracking-tight text-slate-900 sm:text-base">
                    <span className="truncate">{store.name}</span>
                  </span>
                  <span className="block truncate text-[10px] font-medium text-slate-400 sm:text-[11px]">
                    {store.contactAddress ? store.contactAddress.split(',')[0] : 'Online booking'}
                  </span>
                </span>
              </Link>

              <div className="ml-auto flex shrink-0 items-center gap-2">
                <nav className="hidden items-center gap-1 sm:flex">
                  <Link
                    to={basePath}
                    className="sf-nav-link text-xs"
                    aria-current={isServices ? 'page' : undefined}
                  >
                    Services
                  </Link>
                  <Link
                    to={`${basePath}/lookup`}
                    className="sf-nav-link text-xs"
                    aria-current={isLookup ? 'page' : undefined}
                  >
                    My booking
                  </Link>
                  <a href={contactHref} className="sf-nav-link text-xs">
                    Contact
                  </a>
                  <Link to="/register" className="sf-nav-link text-xs">
                    Sell on OrderFlow AI
                  </Link>
                </nav>

                {store.contactPhone ? (
                  <a
                    href={`tel:${store.contactPhone}`}
                    className="hidden h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 sm:inline-flex"
                  >
                    <Phone className="h-3.5 w-3.5 sf-accent-text" aria-hidden="true" />
                    Call
                  </a>
                ) : null}

                <button
                  type="button"
                  onClick={() => setMobileOpen((open) => !open)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:bg-slate-50 sm:hidden"
                  aria-label="Toggle navigation"
                  aria-expanded={mobileOpen}
                >
                  {mobileOpen ? (
                    <X className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Menu className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {mobileOpen ? (
              <nav className="border-t border-slate-200 bg-white px-4 py-3 sm:hidden" aria-label="Mobile navigation">
                <Link
                  to={basePath}
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Services
                </Link>
                <Link
                  to={`${basePath}/lookup`}
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  My booking
                </Link>
                <a
                  href={contactHref}
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Contact business
                </a>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="mt-2 flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold sf-accent-text"
                >
                  Sell on OrderFlow AI
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </nav>
            ) : null}
          </div>
        </header>

        <main>
          <Outlet />
        </main>

        <footer id="contact" className="mt-16 border-t border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <div className="flex items-center gap-3">
                  {store.logoUrl ? (
                    <img
                      src={store.logoUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="h-10 w-10 rounded-xl object-cover ring-1 ring-slate-200"
                    />
                  ) : (
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl text-xs font-extrabold text-white sf-accent-bg">
                      {store.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <p className="text-base font-extrabold tracking-tight text-slate-900">
                    {store.name}
                  </p>
                </div>
                {store.description ? (
                  <p className="mt-4 text-sm leading-6 text-slate-500">{store.description}</p>
                ) : null}
                {store.contactAddress ? (
                  <p className="mt-3 text-sm leading-6 text-slate-500">{store.contactAddress}</p>
                ) : null}
              </div>

              <div>
                <p className="sf-kicker">Booking help</p>
                <div className="mt-4 space-y-3 text-sm text-slate-600">
                  <Link to={basePath} className="block hover:text-brand-600">
                    Browse services
                  </Link>
                  <Link to={`${basePath}/lookup`} className="block hover:text-brand-600">
                    Find a booking
                  </Link>
                  {store.contactPhone ? (
                    <a href={`tel:${store.contactPhone}`} className="block hover:text-brand-600">
                      Call {store.contactPhone}
                    </a>
                  ) : null}
                  {store.contactEmail ? (
                    <a href={`mailto:${store.contactEmail}`} className="block hover:text-brand-600">
                      Email the business
                    </a>
                  ) : null}
                </div>
              </div>

              <div className="rounded-2xl bg-brand-50 p-5">
                <p className="sf-kicker">Sell on OrderFlow AI</p>
                <p className="mt-3 text-sm font-bold leading-6 text-slate-900">
                  Put your service business online.
                </p>
                <p className="mt-2 text-xs leading-5 text-slate-600">
                  Take bookings, manage customers and keep every reservation in one place.
                </p>
                <Link
                  to="/register"
                  className="mt-4 inline-flex items-center gap-2 text-sm font-bold sf-accent-text"
                >
                  Get started
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="mt-10 flex flex-col gap-3 border-t border-slate-100 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
              <p>© {new Date().getFullYear()} {store.name}. All rights reserved.</p>
              <p className="flex items-center gap-1.5">
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Live availability. Instant confirmation.
              </p>
            </div>
          </div>
        </footer>

        <nav
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
          aria-label="Booking navigation"
        >
          <div className="mx-auto grid h-16 max-w-xl grid-cols-3 items-center px-2">
            <Link
              to={basePath}
              className={`${mobileNavItemClass} ${isServices ? 'sf-accent-text' : 'text-slate-500'}`}
              aria-current={isServices ? 'page' : undefined}
            >
              <CalendarDays className="h-5 w-5" aria-hidden="true" />
              <span>Services</span>
            </Link>
            <Link
              to={`${basePath}/lookup`}
              className={`${mobileNavItemClass} ${isLookup ? 'sf-accent-text' : 'text-slate-500'}`}
              aria-current={isLookup ? 'page' : undefined}
            >
              <ClipboardList className="h-5 w-5" aria-hidden="true" />
              <span>My booking</span>
            </Link>
            <a href={contactHref} className={`${mobileNavItemClass} text-slate-500`}>
              <StoreIcon className="h-5 w-5" aria-hidden="true" />
              <span>Contact</span>
            </a>
          </div>
        </nav>
      </div>
    </ServiceBookingContext.Provider>
  );
}
