import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Loader2,
  MessageCircle,
  PackageSearch,
  Share2,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatCurrency } from '../../utils/format';
import { useStorefront } from './StorefrontContext';
import StoreProductCard from './components/StoreProductCard';
import {
  listStorefrontCategories,
  searchStorefrontProducts,
  toStorefrontServiceError,
} from './storefrontService';

const PAGE_SIZE = 24;

export default function PublicStorefrontPage() {
  const {
    store,
    storeSlug,
    searchInput,
    categoryId,
    setCategoryId,
    sort,
    setSort,
  } = useStorefront();
  const [search, setSearch] = useState('');
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [activeSlide, setActiveSlide] = useState(0);
  const [shareCopied, setShareCopied] = useState(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    let active = true;
    listStorefrontCategories(storeSlug)
      .then((rows) => {
        if (active) setCategories(rows);
      })
      .catch(() => {
        if (active) setCategories([]);
      });
    return () => {
      active = false;
    };
  }, [storeSlug]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setCategoryId(null);
      setProducts([]);
      setCount(0);
      setLoading(true);
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [searchInput, setCategoryId]);

  useEffect(() => {
    let active = true;
    const requestId = ++requestIdRef.current;

    searchStorefrontProducts({
      storeSlug,
      search,
      categoryId,
      sort,
      limit: PAGE_SIZE,
      offset: 0,
    })
      .then((result) => {
        if (!active || requestId !== requestIdRef.current) return;
        setProducts(result.data);
        setCount(result.count);
        setError('');
        setLoading(false);
      })
      .catch((loadError) => {
        if (!active || requestId !== requestIdRef.current) return;
        setError(toStorefrontServiceError(loadError).message);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [storeSlug, search, categoryId, sort]);

  const heroSlides = useMemo(() => {
    const slides = [
      {
        id: 'store',
        label: store.logoUrl ? 'Official store' : 'Live catalogue',
        title: store.name,
        subtitle:
          store.description ||
          'Browse current products, check availability and place an order directly with this business.',
        cta: 'Browse catalog',
        href: '#products',
        image: store.logoUrl,
        contained: true,
      },
    ];

    products.slice(0, 5).forEach((product) => {
      slides.push({
        id: `product-${product.id}`,
        label: 'Featured product',
        title: product.name,
        subtitle: `${product.priceFrom ? 'From ' : ''}${formatCurrency(product.price, {
          currency: product.currency,
        })} · ${product.categoryName || 'Available in this catalogue'}`,
        cta: 'View product',
        href: `/store/${store.slug}/products/${product.id}`,
        image: product.imageUrl,
      });
    });

    slides.push({
      id: 'checkout',
      label: 'Direct ordering',
      title: 'Order cleanly from your phone',
      subtitle:
        'Build a cart, review current prices and send a structured order for business approval.',
      cta: 'Browse catalog',
      href: '#products',
      image: null,
    });

    slides.push({
      id: 'support',
      label: 'Trusted storefront',
      title: 'Current prices. Real products. Clear next steps.',
      subtitle:
        'Every listing comes from the live catalogue and every order is confirmed before payment is arranged.',
      cta: 'Start shopping',
      href: '#products',
      image: null,
    });

    return slides;
  }, [store, products]);

  useEffect(() => {
    if (heroSlides.length <= 1) return undefined;
    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % heroSlides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [heroSlides.length]);

  const currentSlide = activeSlide % heroSlides.length;

  const handleShare = async () => {
    const url = window.location.href;
    const shareData = { title: store.name, text: `Shop ${store.name} online`, url };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch {
        return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2000);
    } catch {
      setError(`Share this link: ${url}`);
    }
  };

  const handleLoadMore = async () => {
    setLoadingMore(true);
    try {
      const result = await searchStorefrontProducts({
        storeSlug,
        search,
        categoryId,
        sort,
        limit: PAGE_SIZE,
        offset: products.length,
      });
      setProducts((current) => [...current, ...result.data]);
      setCount(result.count);
      setError('');
    } catch (loadError) {
      setError(toStorefrontServiceError(loadError).message);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div>
      <section className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
        <div className="relative min-h-[320px] overflow-hidden rounded-3xl border border-slate-200/80 bg-slate-950 shadow-2xl sm:min-h-[420px] md:min-h-[520px]">
          {heroSlides.map((slide, index) => {
            const ctaClass =
              'inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-xs font-black uppercase tracking-wider text-slate-900 shadow-xl transition hover:bg-brand-50';
            const ctaContent = (
              <>
                {slide.cta}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            );

            return (
              <div
                key={slide.id}
                data-active={index === currentSlide}
                className="sf-carousel-slide absolute inset-0"
                aria-hidden={index !== currentSlide}
              >
                {slide.image && (index === currentSlide || index === (currentSlide + 1) % heroSlides.length) ? (
                  <img
                    src={slide.image}
                    alt=""
                    loading={index === currentSlide ? 'eager' : 'lazy'}
                    fetchPriority={index === currentSlide ? 'high' : 'auto'}
                    decoding="async"
                    className={`absolute inset-0 h-full w-full ${
                      slide.contained
                        ? 'object-contain p-20 opacity-30'
                        : 'object-cover opacity-75'
                    }`}
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-slate-950 via-slate-900 to-brand-900" />
                )}
                <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/55 to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-transparent to-black/35" />

                <div className="absolute inset-x-0 bottom-0 p-6 sm:p-10 lg:p-14">
                  <p className="text-[11px] font-black uppercase tracking-[0.2em] text-emerald-300">
                    {slide.label}
                  </p>
                  <h1 className="mt-3 max-w-2xl text-3xl font-black leading-tight tracking-tight text-white sm:text-5xl md:text-6xl">
                    {slide.title}
                  </h1>
                  <p className="mt-3 line-clamp-2 max-w-xl text-sm leading-6 text-slate-200 sm:text-base">
                    {slide.subtitle}
                  </p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    {slide.href.startsWith('/') ? (
                      <Link to={slide.href} className={ctaClass}>
                        {ctaContent}
                      </Link>
                    ) : (
                      <a href={slide.href} className={ctaClass}>
                        {ctaContent}
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleShare}
                      className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 text-xs font-black uppercase tracking-wider text-white backdrop-blur transition hover:bg-white/20"
                    >
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                      {shareCopied ? 'Copied' : 'Share store'}
                    </button>
                    {store.contactPhone ? (
                      <a
                        href={`tel:${store.contactPhone}`}
                        className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 text-xs font-black uppercase tracking-wider text-white backdrop-blur transition hover:bg-white/20"
                      >
                        <MessageCircle className="h-4 w-4" aria-hidden="true" />
                        Call store
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}

          {heroSlides.length > 1 ? (
            <>
              <button
                type="button"
                onClick={() => setActiveSlide((current) => (current - 1 + heroSlides.length) % heroSlides.length)}
                className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur transition hover:bg-black/60 sm:left-5"
                aria-label="Previous slide"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setActiveSlide((current) => (current + 1) % heroSlides.length)}
                className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur transition hover:bg-black/60 sm:right-5"
                aria-label="Next slide"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
              <div className="absolute bottom-5 right-5 flex items-center gap-1.5 sm:bottom-7 sm:right-8">
                {heroSlides.map((slide, index) => (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setActiveSlide(index)}
                    aria-label={`Show slide ${index + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      index === currentSlide ? 'w-7 bg-white' : 'w-2 bg-white/50 hover:bg-white/80'
                    }`}
                  />
                ))}
              </div>
            </>
          ) : null}
        </div>
      </section>

      <section
        id="products"
        className="scroll-mt-28 border-b border-slate-100 bg-white py-2.5 lg:sticky lg:top-[68px] lg:z-20"
      >
        <div className="mx-auto flex max-w-7xl items-center gap-2 overflow-x-auto px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setCategoryId(null)}
            className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
              categoryId === null
                ? 'sf-accent-bg border-transparent text-white shadow-md'
                : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300'
            }`}
          >
            All categories
          </button>
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              onClick={() => setCategoryId(category.id)}
              className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
                categoryId === category.id
                  ? 'sf-accent-bg border-transparent text-white shadow-md'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300'
              }`}
            >
              {category.name}
            </button>
          ))}
          <label className="ml-auto flex shrink-0 items-center gap-2 text-xs font-semibold text-slate-500">
            <span className="hidden sm:inline">Sort</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="h-8 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 shadow-sm outline-none"
            >
              <option value="featured">Featured</option>
              <option value="newest">Newest</option>
              <option value="name">Name</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
            </select>
          </label>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 pb-4 pt-8 sm:px-6 lg:px-8">
        <div>
          <p className="sf-kicker sf-accent-text">Live catalogue</p>
          <h2 className="mt-1 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
            Products
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {loading ? 'Loading products…' : `${count} product${count === 1 ? '' : 's'}`}
          </p>
        </div>

        {error ? (
          <Alert className="mt-6" variant="error" title="Could not load products">
            {error}
          </Alert>
        ) : null}

        {loading ? (
          <div className="flex items-center justify-center py-20 text-sm text-slate-600">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            Loading products…
          </div>
        ) : products.length === 0 ? (
          <EmptyState
            className="mt-8"
            icon={PackageSearch}
            title="No products found"
            description="Try a different search or category. This store publishes products only after the business makes them available."
          />
        ) : (
          <>
            <div className="mt-6 grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2 md:grid-cols-4 md:gap-3 lg:grid-cols-5 2xl:grid-cols-6">
              {products.map((product, index) => (
                <StoreProductCard
                  key={product.id}
                  product={product}
                  storeSlug={store.slug}
                  priority={index < 5}
                />
              ))}
            </div>

            {products.length < count ? (
              <div className="mt-10 flex justify-center">
                <Button
                  variant="secondary"
                  className="h-11 rounded-xl px-6"
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                >
                  {loadingMore ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : null}
                  Load more products
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>

      <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
        <div className="sf-surface p-6 sm:p-8">
          <div className="grid gap-6 sm:grid-cols-3 sm:divide-x sm:divide-slate-100">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <BadgeCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold text-slate-900">Current catalogue</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Prices and availability come from live product records.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 sm:pl-6">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold text-slate-900">Business approval</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  The business confirms your order before payment is arranged.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 sm:pl-6">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold text-slate-900">Simple checkout</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Add items, review details and send one clear order.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="sf-surface flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <p className="sf-kicker sf-accent-text">Sell on OrderFlow AI</p>
            <p className="mt-2 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              Put your business online with your own storefront.
            </p>
            <p className="mt-1 text-sm leading-6 text-slate-500">
              Publish products, share one link and receive approved orders.
            </p>
          </div>
          <a
            href="/register"
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl sf-accent-bg px-5 text-sm font-bold text-white shadow-md transition hover:brightness-95"
          >
            Get started
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </section>
    </div>
  );
}
