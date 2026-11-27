import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Loader2,
  MessageCircle,
  PackageSearch,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { useStorefront } from './StorefrontContext';
import StoreProductCard from './components/StoreProductCard';
import {
  listStorefrontCategories,
  searchStorefrontProducts,
  toStorefrontServiceError,
} from './storefrontService';

const PAGE_SIZE = 24;

export default function PublicStorefrontPage() {
  const { store, storeSlug } = useStorefront();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState(null);
  const [sort, setSort] = useState('featured');
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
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
  }, [searchInput]);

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
      <section className="sf-hero border-b border-brand-100">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)] lg:items-center">
            <div>
              <p className="sf-kicker sf-accent-text">Your catalogue</p>
              <h1 className="mt-4 max-w-3xl text-4xl font-extrabold tracking-[-0.045em] text-slate-900 sm:text-6xl">
                {store.name}
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-8 text-slate-600 sm:text-lg">
                {store.description ||
                  'Browse current products, check availability and place an order directly with this business.'}
              </p>

              <label className="sf-surface mt-8 flex max-w-xl items-center gap-3 px-4 py-3 shadow-sm focus-within:ring-2 focus-within:ring-brand-200">
                <Search className="h-5 w-5 shrink-0 sf-accent-text" aria-hidden="true" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Search products, categories or codes"
                  aria-label="Search products"
                  className="w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
                />
              </label>

              <div className="mt-6 flex flex-wrap gap-3">
                <a
                  href="#products"
                  className="sf-accent-bg inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-bold text-white shadow-sm transition hover:brightness-95"
                >
                  Browse products
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
                {store.contactPhone ? (
                  <a
                    href={`tel:${store.contactPhone}`}
                    className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-700 shadow-sm transition hover:border-brand-200"
                  >
                    <MessageCircle className="h-4 w-4 sf-accent-text" aria-hidden="true" />
                    Call the store
                  </a>
                ) : null}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sf-promo p-5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 sf-accent-text">
                  <BadgeCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="mt-4 text-sm font-bold text-slate-900">Current prices</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Prices and availability come from the live catalogue.
                </p>
              </div>
              <div className="sf-promo p-5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 sf-accent-text">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="mt-4 text-sm font-bold text-slate-900">Business approval</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  The business confirms the order before payment is arranged.
                </p>
              </div>
              <div className="sf-promo p-5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 sf-accent-text">
                  <PackageSearch className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="mt-4 text-sm font-bold text-slate-900">Easy discovery</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Filter by category, sort by price and add what you need.
                </p>
              </div>
              <div className="sf-promo p-5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 sf-accent-text">
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="mt-4 text-sm font-bold text-slate-900">Direct contact</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Published phone or email details connect you to this store.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-slate-100 bg-white">
        <div className="mx-auto grid max-w-7xl gap-4 px-4 py-6 sm:grid-cols-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-extrabold sf-accent-text">
              1
            </span>
            <p className="text-sm text-slate-600">Choose products from this catalogue.</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-extrabold sf-accent-text">
              2
            </span>
            <p className="text-sm text-slate-600">Add them to your cart and review details.</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-extrabold sf-accent-text">
              3
            </span>
            <p className="text-sm text-slate-600">Check out and wait for business approval.</p>
          </div>
        </div>
      </section>

      <div
        id="products"
        className="scroll-mt-24 mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14"
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="sf-kicker sf-accent-text">Your catalogue</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Shop the collection
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {loading ? 'Loading products…' : `${count} available product${count === 1 ? '' : 's'}`}
            </p>
          </div>

          <label className="flex items-center gap-3 text-sm text-slate-600">
            <span className="font-medium">Sort by</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 shadow-sm outline-none"
            >
              <option value="featured">Featured</option>
              <option value="newest">Newest</option>
              <option value="name">Name</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
            </select>
          </label>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCategoryId(null)}
              className={`sf-chip ${
                categoryId === null
                  ? 'sf-accent-bg text-white shadow-md'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-brand-50'
              }`}
          >
            All products
          </button>
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              onClick={() => setCategoryId(category.id)}
              className={`sf-chip ${
                categoryId === category.id
                  ? 'sf-accent-bg text-white shadow-md'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-brand-50'
              }`}
            >
              {category.name}
            </button>
          ))}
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
            <div className="mt-8 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4">
              {products.map((product) => (
                <StoreProductCard
                  key={product.id}
                  product={product}
                  storeSlug={store.slug}
                />
              ))}
            </div>

            {products.length < count ? (
              <div className="mt-12 flex justify-center">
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

      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-3xl bg-gradient-to-r from-brand-700 via-brand-600 to-brand-500 p-8 text-white shadow-lg sm:p-10">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-white/80">
                Sell on OrderFlow AI
              </p>
              <p className="mt-3 max-w-2xl text-2xl font-extrabold tracking-tight sm:text-3xl">
                Ready to put your business online?
              </p>
              <p className="mt-2 text-sm leading-6 text-white/85">
                Put your business online, publish products and receive approved orders.
              </p>
            </div>
            <a
              href="/register"
              className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-white px-6 text-sm font-extrabold text-slate-900 shadow-sm transition hover:bg-brand-50"
            >
              Get started
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
