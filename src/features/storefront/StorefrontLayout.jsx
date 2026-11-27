import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  Menu,
  MessageCircle,
  Minus,
  Package,
  Phone,
  Plus,
  Search,
  ShoppingBag,
  Store as StoreIcon,
  Trash2,
  X,
} from 'lucide-react';
import { Link, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { formatCurrency } from '../../utils/format';
import { preloadStorefrontImages } from './imagePreload';
import { StorefrontContext } from './StorefrontContext';
import {
  getPublicStore,
  toStorefrontServiceError,
} from './storefrontService';
import {
  addCartItem,
  cartItemKey,
  clearCart,
  formatCartLineTotal,
  getCartCount,
  readCart,
  removeCartItem,
  updateCartItemQuantity,
} from './storefrontUtils';

export default function StorefrontLayout() {
  const { storeSlug } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [store, setStore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cart, setCart] = useState(() => readCart(storeSlug));
  const [cartOpen, setCartOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [categoryId, setCategoryId] = useState(null);
  const [sort, setSort] = useState('featured');

  useEffect(() => {
    let active = true;

    getPublicStore(storeSlug)
      .then((data) => {
        if (!active) return;
        setStore(data);
        setError('');
        setLoading(false);
      })
      .catch((loadError) => {
        if (!active) return;
        setError(toStorefrontServiceError(loadError).message);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [storeSlug]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setMobileOpen(false), 0);
    return () => window.clearTimeout(timeout);
  }, [location.pathname]);

  const handleAddToCart = (item) => {
    preloadStorefrontImages([item.imageUrl], { priority: true });
    setCart(addCartItem(storeSlug, item));
    setCartOpen(true);
  };

  const handleUpdateQuantity = (key, quantity) => {
    setCart(updateCartItemQuantity(storeSlug, key, quantity));
  };

  const handleRemoveItem = (key) => {
    setCart(removeCartItem(storeSlug, key));
  };

  const handleClearCart = () => {
    clearCart(storeSlug);
    setCart([]);
  };

  const scrollToProducts = () => {
    document.getElementById('products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const goToProducts = () => {
    if (location.pathname === `/store/${storeSlug}`) {
      scrollToProducts();
      return;
    }

    navigate(`/store/${storeSlug}`);
    window.setTimeout(scrollToProducts, 120);
  };

  const focusMobileSearch = () => {
    const input = document.getElementById('storefront-mobile-search');
    if (!input) return;
    input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    input.focus({ preventScroll: true });
  };

  const cartCount = getCartCount(cart);
  const isHome = location.pathname === `/store/${storeSlug}`;
  const isProductPage = location.pathname.includes('/products/');
  const isCheckoutPage = location.pathname.startsWith(`/store/${storeSlug}/checkout`);
  const mobileNavItemClass =
    'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition';
  const subtotal = cart.reduce((total, item) => total + item.price * item.quantity, 0);
  const accent = store?.brandColor ?? '#4f46e5';
  const preloadCartImages = () => preloadStorefrontImages(cart.map((item) => item.imageUrl));

  const contextValue = {
    store,
    storeSlug,
    cart,
    cartCount,
    subtotal,
    addToCart: handleAddToCart,
    updateQuantity: handleUpdateQuantity,
    removeItem: handleRemoveItem,
    clearCart: handleClearCart,
    cartOpen,
    setCartOpen,
    searchInput,
    setSearchInput,
    categoryId,
    setCategoryId,
    sort,
    setSort,
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading store…
        </div>
      </div>
    );
  }

  if (error || !store) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-lg">
          <Alert variant="error" title="Store unavailable">
            {error || 'This online store could not be found.'}
          </Alert>
          <Button
            className="mt-5"
            variant="secondary"
            onClick={() => navigate('/login')}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to OrderFlow AI
          </Button>
        </div>
      </div>
    );
  }

  return (
    <StorefrontContext.Provider value={contextValue}>
      <div
        className="sf-root min-h-screen bg-slate-50 pb-[calc(4rem+env(safe-area-inset-bottom))] text-slate-900 md:pb-0"
        style={{ '--sf-accent': accent }}
      >
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 py-3">
              <Link
                to={`/store/${store.slug}`}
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
                    {store.contactAddress ? store.contactAddress.split(',')[0] : 'Online store'}
                  </span>
                </span>
              </Link>

              <label className="relative mx-2 hidden max-w-lg flex-1 items-center group sm:flex">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 group-focus-within:text-slate-900"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Search products..."
                  aria-label="Search products"
                  className="w-full rounded-xl border border-slate-200/80 bg-slate-100/90 py-2 pl-9 pr-8 text-xs font-medium text-slate-900 outline-none transition hover:bg-slate-100 focus:border-slate-900 focus:bg-white focus:ring-2 focus:ring-slate-900"
                />
                {searchInput ? (
                  <button
                    type="button"
                    onClick={() => setSearchInput('')}
                    className="absolute right-2.5 top-1/2 rounded-full p-0.5 text-slate-400 -translate-y-1/2 hover:bg-slate-200/60 hover:text-slate-700"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </label>

              <div className="ml-auto flex shrink-0 items-center gap-2">
                <nav className="hidden items-center gap-1 lg:flex">
                  <Link
                    to={`/store/${store.slug}`}
                    className="sf-nav-link text-xs"
                  >
                    Home
                  </Link>
                  <button type="button" onClick={goToProducts} className="sf-nav-link text-xs">
                    Products
                  </button>
                  {store.contactEmail || store.contactPhone ? (
                    <a
                      href={
                        store.contactEmail
                          ? `mailto:${store.contactEmail}`
                          : `tel:${store.contactPhone}`
                      }
                      className="sf-nav-link text-xs"
                    >
                      Contact
                    </a>
                  ) : null}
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
                  onClick={() => setCartOpen(true)}
                  onPointerEnter={preloadCartImages}
                  onFocus={preloadCartImages}
                  className="relative inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 sm:px-4"
                  aria-label={`Open cart with ${cartCount} items`}
                >
                  <ShoppingBag className="h-4 w-4 sf-accent-text" aria-hidden="true" />
                  <span className="hidden sm:inline">Cart</span>
                    {cartCount > 0 ? (
                      <span
                        className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white ring-2 ring-white"
                        style={{ backgroundColor: accent }}
                      >
                        {cartCount}
                      </span>
                    ) : null}
                  </button>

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

            <div className="mt-2 flex items-center gap-2 border-t border-slate-100 py-2 sm:hidden">
              <label className="relative flex flex-1 items-center group">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 group-focus-within:text-slate-900"
                  aria-hidden="true"
                />
                <input
                  id="storefront-mobile-search"
                  type="search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Search products..."
                  aria-label="Search products"
                  className="w-full rounded-xl border border-slate-200/80 bg-slate-100/90 py-1.5 pl-8 pr-8 text-xs font-medium text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
                />
                {searchInput ? (
                  <button
                    type="button"
                    onClick={() => setSearchInput('')}
                    className="absolute right-2.5 top-1/2 rounded-full p-0.5 text-slate-400 -translate-y-1/2"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </label>
              <button
                type="button"
                onClick={goToProducts}
                className="shrink-0 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700"
              >
                Products
              </button>
            </div>
          </div>

          {mobileOpen ? (
            <nav className="border-t border-slate-200 bg-white px-4 py-3 sm:hidden" aria-label="Mobile navigation">
              <Link
                to={`/store/${store.slug}`}
                onClick={() => setMobileOpen(false)}
                className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Home
              </Link>
              <Link
                to={{ pathname: `/store/${store.slug}`, hash: '#products' }}
                onClick={() => {
                  setMobileOpen(false);
                  window.setTimeout(scrollToProducts, 120);
                }}
                className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Products
              </Link>
              {store.contactEmail || store.contactPhone ? (
                <a
                  href={
                    store.contactEmail
                      ? `mailto:${store.contactEmail}`
                      : `tel:${store.contactPhone}`
                  }
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Contact business
                </a>
              ) : null}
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
        </header>

        <main>
          <Outlet />
        </main>

        <footer className="mt-16 border-t border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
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
                <p className="sf-kicker">Shop</p>
                <div className="mt-4 space-y-3 text-sm">
                  <Link
                    to={`/store/${store.slug}`}
                    className="block text-slate-600 hover:text-brand-600"
                  >
                    Home
                  </Link>
                  <button
                    type="button"
                    onClick={goToProducts}
                    className="block text-slate-600 hover:text-brand-600"
                  >
                    All products
                  </button>
                  <button
                    type="button"
                    onClick={() => setCartOpen(true)}
                    className="block text-slate-600 hover:text-brand-600"
                  >
                    Cart ({cartCount})
                  </button>
                  <Link
                    to={`/store/${store.slug}/checkout`}
                    className="block text-slate-600 hover:text-brand-600"
                  >
                    Checkout
                  </Link>
                </div>
              </div>

              <div>
                <p className="sf-kicker">Customer care</p>
                <div className="mt-4 space-y-3 text-sm text-slate-600">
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
                  <p className="leading-6">
                    Order details and delivery information are confirmed before checkout.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-brand-50 p-5">
                <p className="sf-kicker">Sell on OrderFlow AI</p>
                <p className="mt-3 text-sm font-bold leading-6 text-slate-900">
                  Ready to put your business online?
                </p>
                <p className="mt-2 text-xs leading-5 text-slate-600">
                  Put your business online and reach more customers.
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
                Live catalogue prices. Business-approved orders.
              </p>
            </div>
          </div>
        </footer>

        <nav
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
          aria-label="Store navigation"
        >
          <div className="mx-auto grid h-16 max-w-xl grid-cols-5 items-center px-2">
            <Link
              to={`/store/${store.slug}`}
              className={`${mobileNavItemClass} ${isHome ? 'sf-accent-text' : 'text-slate-500'}`}
              aria-current={isHome ? 'page' : undefined}
            >
              <StoreIcon className="h-5 w-5" aria-hidden="true" />
              <span>Home</span>
            </Link>
            <button
              type="button"
              onClick={goToProducts}
              className={`${mobileNavItemClass} ${isProductPage ? 'sf-accent-text' : 'text-slate-500'}`}
              aria-current={isProductPage ? 'page' : undefined}
            >
              <Package className="h-5 w-5" aria-hidden="true" />
              <span>Products</span>
            </button>
            <button
              type="button"
              onClick={focusMobileSearch}
              className={`${mobileNavItemClass} text-slate-500`}
            >
              <Search className="h-5 w-5" aria-hidden="true" />
              <span>Search</span>
            </button>
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              onPointerEnter={preloadCartImages}
              onFocus={preloadCartImages}
              className={`${mobileNavItemClass} ${cartOpen ? 'sf-accent-text' : 'text-slate-500'}`}
              aria-label={`Open cart with ${cartCount} items`}
            >
              <span className="relative">
                <ShoppingBag className="h-5 w-5" aria-hidden="true" />
                {cartCount > 0 ? (
                  <span
                    className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-0.5 text-[10px] font-bold text-white ring-1 ring-white"
                    style={{ backgroundColor: accent }}
                  >
                    {cartCount}
                  </span>
                ) : null}
              </span>
              <span>Cart</span>
            </button>
            <Link
              to={`/store/${store.slug}/checkout`}
              className={`${mobileNavItemClass} ${isCheckoutPage ? 'sf-accent-text' : 'text-slate-500'}`}
              aria-current={isCheckoutPage ? 'page' : undefined}
            >
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
              <span>Checkout</span>
            </Link>
          </div>
        </nav>

        {cartOpen ? (
          <div className="fixed inset-0 z-[110]">
            <button
              type="button"
              aria-label="Close cart"
              className="absolute inset-0 bg-slate-900/50"
              onClick={() => setCartOpen(false)}
            />
            <aside className="sf-cart-panel" role="dialog" aria-label="Your cart">
              <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-5 py-4 text-white">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10">
                    <StoreIcon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black">Your cart</p>
                    <p className="text-[11px] text-slate-300">
                      {cartCount} item{cartCount === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white"
                  aria-label="Close cart"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-4">
                {cart.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <StoreIcon className="h-10 w-10 text-slate-300" aria-hidden="true" />
                    <p className="mt-3 text-sm font-medium text-slate-700">Your cart is empty</p>
                    <p className="mt-1 text-sm text-slate-500">
                      Browse the collection and add products you want.
                    </p>
                    <Button
                      className="mt-5"
                      variant="secondary"
                      onClick={() => {
                        setCartOpen(false);
                        navigate(`/store/${store.slug}`);
                      }}
                    >
                      Continue shopping
                    </Button>
                  </div>
                ) : (
                  <ul className="space-y-4">
                    {cart.map((item) => {
                      const key = cartItemKey(item);
                      return (
                        <li key={key} className="flex gap-3 border-b border-slate-100 pb-4">
                          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                            ) : null}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-slate-900">{item.name}</p>
                            {item.variantName ? (
                              <p className="text-xs text-slate-500">{item.variantName}</p>
                            ) : null}
                            <p className="mt-0.5 text-sm font-semibold text-slate-800">
                              {formatCartLineTotal(item)}
                            </p>
                            <div className="mt-2 flex items-center gap-2">
                              <div className="inline-flex items-center rounded-lg border border-slate-200">
                                <button
                                  type="button"
                                  className="p-1.5 text-slate-500 hover:text-slate-900"
                                  onClick={() => handleUpdateQuantity(key, item.quantity - 1)}
                                  aria-label={`Decrease ${item.name} quantity`}
                                >
                                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <span className="w-7 text-center text-sm">{item.quantity}</span>
                                <button
                                  type="button"
                                  className="p-1.5 text-slate-500 hover:text-slate-900"
                                  onClick={() => handleUpdateQuantity(key, item.quantity + 1)}
                                  aria-label={`Increase ${item.name} quantity`}
                                >
                                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(key)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Remove
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="space-y-2.5 border-t border-slate-100 bg-slate-50/80 p-5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-slate-600">Subtotal</span>
                  <span className="text-lg font-black text-slate-900">
                    {formatCurrency(subtotal, { currency: store.currency })}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={cart.length === 0}
                    onClick={() => {
                      setCartOpen(false);
                      navigate(`/store/${store.slug}/checkout`);
                    }}
                    onPointerEnter={preloadCartImages}
                    onFocus={preloadCartImages}
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl sf-accent-bg px-3 text-xs font-black uppercase tracking-wider text-white shadow-md transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                    Checkout
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCartOpen(false);
                      scrollToProducts();
                    }}
                    className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-black uppercase tracking-wider text-slate-700 transition hover:bg-slate-50"
                  >
                    Keep browsing
                  </button>
                </div>
                {cart.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleClearCart}
                    className="w-full text-center text-xs font-medium text-slate-500 hover:text-red-600"
                  >
                    Clear cart
                  </button>
                ) : null}
              </div>
            </aside>
          </div>
        ) : null}
      </div>
    </StorefrontContext.Provider>
  );
}
