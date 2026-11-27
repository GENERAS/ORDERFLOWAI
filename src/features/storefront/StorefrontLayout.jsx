import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  Menu,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  ShoppingBag,
  Store as StoreIcon,
  Trash2,
  X,
} from 'lucide-react';
import { Link, Outlet, useNavigate, useParams } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { formatCurrency } from '../../utils/format';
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
  const [store, setStore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cart, setCart] = useState(() => readCart(storeSlug));
  const [cartOpen, setCartOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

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

  const handleAddToCart = (item) => {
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

  const cartCount = getCartCount(cart);
  const subtotal = cart.reduce((total, item) => total + item.price * item.quantity, 0);
  const accent = store?.brandColor ?? '#4f46e5';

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
        className="sf-root min-h-screen bg-slate-50 text-slate-900"
        style={{ '--sf-accent': accent }}
      >
        <div className="sf-topbar">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2 text-xs sm:px-6 lg:px-8">
            <span className="flex min-w-0 items-center gap-2 font-semibold">
              <StoreIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{store.name}</span>
            </span>
            <div className="flex items-center gap-4">
              {store.contactPhone ? (
                <a
                  href={`tel:${store.contactPhone}`}
                  className="flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  Help line: {store.contactPhone}
                </a>
              ) : null}
              <span className="hidden sm:inline">Powered by OrderFlow AI</span>
            </div>
          </div>
        </div>

        <header
          className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur"
          style={{ borderTopColor: accent, borderTopWidth: 2 }}
        >
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
            <Link
              to={`/store/${store.slug}`}
              className="flex min-w-0 items-center gap-3"
            >
              {store.logoUrl ? (
                <img
                  src={store.logoUrl}
                  alt={`${store.name} logo`}
                  className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
                />
              ) : (
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold text-white"
                  style={{ backgroundColor: accent }}
                >
                  {store.name.slice(0, 2).toUpperCase()}
                </span>
              )}
              <span className="min-w-0">
                <span className="block truncate text-sm font-extrabold tracking-tight text-slate-900">
                  {store.name}
                </span>
                <span className="block text-xs text-slate-500">Online store</span>
              </span>
            </Link>

            <div className="flex items-center gap-2">
              <nav className="hidden items-center gap-1 sm:flex">
                <Link to={`/store/${store.slug}`} className="sf-nav-link">
                  Home
                </Link>
                <Link
                  to={{ pathname: `/store/${store.slug}`, hash: '#products' }}
                  className="sf-nav-link"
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
                    className="sf-nav-link"
                  >
                    Contact
                  </a>
                ) : null}
              </nav>

              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="sf-accent-bg relative inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white shadow-sm transition hover:brightness-95"
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Cart</span>
                {cartCount > 0 ? (
                  <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-semibold text-white ring-2 ring-white" style={{ backgroundColor: accent }}>
                    {cartCount}
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                onClick={() => setMobileOpen((open) => !open)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 sm:hidden"
                aria-label="Toggle navigation"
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
            <nav className="border-t border-slate-200 bg-white px-4 py-3 sm:hidden">
              <Link
                to={`/store/${store.slug}`}
                onClick={() => setMobileOpen(false)}
                className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Home
              </Link>
              <Link
                to={{ pathname: `/store/${store.slug}`, hash: '#products' }}
                onClick={() => setMobileOpen(false)}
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
                  className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Contact business
                </a>
              ) : null}
              <Link
                to="/register"
                onClick={() => setMobileOpen(false)}
                className="mt-2 flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm font-semibold sf-accent-text"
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
                  <Link
                    to={{ pathname: `/store/${store.slug}`, hash: '#products' }}
                    className="block text-slate-600 hover:text-brand-600"
                  >
                    All products
                  </Link>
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

        {cartOpen ? (
          <div className="fixed inset-0 z-50 flex justify-end">
            <button
              type="button"
              aria-label="Close cart"
              className="absolute inset-0 bg-slate-900/40"
              onClick={() => setCartOpen(false)}
            />
            <aside className="relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <div>
                  <p className="text-base font-semibold text-slate-900">Your cart</p>
                  <p className="text-xs text-slate-500">{cartCount} item{cartCount === 1 ? '' : 's'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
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
                          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.name}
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

              <div className="border-t border-slate-200 bg-white px-5 py-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-600">Subtotal</span>
                  <span className="text-lg font-semibold text-slate-900">
                    {formatCurrency(subtotal, { currency: store.currency })}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Final total is confirmed from live catalogue prices at checkout.
                </p>
                <Button
                  className="mt-4 h-11 w-full rounded-xl !bg-brand-600 hover:!bg-brand-700"
                  disabled={cart.length === 0}
                  onClick={() => {
                    setCartOpen(false);
                    navigate(`/store/${store.slug}/checkout`);
                  }}
                >
                  Proceed to checkout
                </Button>
                {cart.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleClearCart}
                    className="mt-3 w-full text-center text-xs font-medium text-slate-500 hover:text-red-600"
                  >
                    Clear cart
                  </button>
                ) : null}
              </div>
            </aside>
          </div>
        ) : null}

        <div className="fixed bottom-4 right-4 z-40 sm:hidden">
          {cartCount > 0 ? (
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="sf-accent-bg flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-white shadow-xl"
            >
              <Badge className="border-0 bg-white/20 text-white ring-0">{cartCount}</Badge>
              View cart
            </button>
          ) : null}
        </div>
      </div>
    </StorefrontContext.Provider>
  );
}
