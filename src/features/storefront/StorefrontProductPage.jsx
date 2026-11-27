import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Copy,
  Loader2,
  MessageCircle,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { formatCurrency } from '../../utils/format';
import { preloadStorefrontImages } from './imagePreload';
import { useStorefront } from './StorefrontContext';
import {
  buildCheckoutUrl,
  buildWhatsAppHandoffUrl,
  getAvailabilityLabel,
  getAvailabilityVariant,
  getCartSubtotal,
} from './storefrontUtils';
import {
  createStorefrontCheckoutReference,
  getStorefrontProduct,
  toStorefrontServiceError,
} from './storefrontService';

export default function StorefrontProductPage() {
  const { storeSlug, productId } = useParams();
  const { store, addToCart } = useStorefront();
  const [product, setProduct] = useState(null);
  const [selectedVariantId, setSelectedVariantId] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [whatsappBusy, setWhatsappBusy] = useState(false);
  const [whatsappError, setWhatsappError] = useState('');
  const [whatsappReference, setWhatsappReference] = useState(null);
  const [copied, setCopied] = useState(false);
  const whatsappBusyRef = useRef(false);
  const touchStartXRef = useRef(null);
  const thumbnailRefs = useRef([]);

  useEffect(() => {
    let active = true;

    getStorefrontProduct({ storeSlug, productId })
      .then((data) => {
        if (!active) return;
        setProduct(data);
        const firstAvailable =
          data.variants.find((variant) => variant.inStock) ?? data.variants[0] ?? null;
        setSelectedVariantId(firstAvailable?.id ?? null);
        setActiveImageIndex(0);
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
  }, [storeSlug, productId]);

  const selectedVariant = useMemo(
    () => product?.variants.find((variant) => variant.id === selectedVariantId) ?? null,
    [product, selectedVariantId],
  );
  const images = useMemo(
    () => (product?.images ?? []).filter((image) => image.url),
    [product],
  );
  const activeIndex = images.length === 0 ? 0 : Math.min(activeImageIndex, images.length - 1);
  const activeImage = images[activeIndex] ?? null;

  useEffect(() => {
    thumbnailRefs.current[activeIndex]?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'center',
    });
  }, [activeIndex]);

  useEffect(() => {
    if (images.length === 0) return;
    if (images[0].url) preloadStorefrontImages([images[0].url], { priority: true });
    preloadStorefrontImages(images.slice(1).map((image) => image.url));
  }, [images]);

  useEffect(() => {
    if (images.length <= 1) return;
    const next = images[(activeIndex + 1) % images.length];
    if (next?.url) preloadStorefrontImages([next.url]);
  }, [activeIndex, images]);

  const goToImage = (direction) => {
    if (images.length <= 1) return;
    setActiveImageIndex((current) => {
      const safeCurrent = Math.min(current, images.length - 1);
      return (safeCurrent + direction + images.length) % images.length;
    });
  };

  const unitPrice = selectedVariant?.price ?? product?.price ?? 0;
  const inStock = product
    ? product.hasVariants
      ? Boolean(selectedVariant?.inStock)
      : product.availability !== 'out_of_stock'
    : false;

  const handleAddToCart = () => {
    if (!product) return;
    addToCart({
      productId: product.id,
      variantId: selectedVariant?.id ?? null,
      name: product.name,
      variantName: selectedVariant?.name ?? '',
      imageUrl: activeImage?.url ?? null,
      price: unitPrice,
      currency: product.currency,
      quantity,
      inStock,
      isTracked: selectedVariant ? selectedVariant.isTracked : product.availability !== 'untracked',
    });
    setQuantity(1);
  };

  const handleOrderOnWhatsApp = async () => {
    if (!product || !inStock || whatsappBusyRef.current) return;

    whatsappBusyRef.current = true;
    setWhatsappBusy(true);
    setWhatsappError('');
    setCopied(false);

    try {
      const created = await createStorefrontCheckoutReference({
        storeSlug,
        items: [{
          productId: product.id,
          variantId: selectedVariant?.id ?? null,
          quantity,
        }],
        channel: 'whatsapp',
      });
      setWhatsappReference(created);

      const handoffUrl = buildWhatsAppHandoffUrl({
        phone: store.contactPhone,
        storeName: store.name,
        checkoutPath: created.checkoutPath,
      });
      if (handoffUrl) {
        window.open(handoffUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (handoffError) {
      setWhatsappError(toStorefrontServiceError(handoffError).message);
    } finally {
      whatsappBusyRef.current = false;
      setWhatsappBusy(false);
    }
  };

  const handleCopyLink = async () => {
    if (!whatsappReference) return;
    const checkoutUrl = buildCheckoutUrl(whatsappReference.checkoutPath);

    try {
      await navigator.clipboard.writeText(checkoutUrl);
      setCopied(true);
    } catch {
      setWhatsappError(`Copy this link: ${checkoutUrl}`);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-600">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
        Loading product…
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
        <Alert variant="error" title="Product unavailable">
          {error || 'This product could not be found.'}
        </Alert>
        <Link
          to={`/store/${storeSlug}`}
          className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to store
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-28 pt-8 sm:px-6 lg:px-8 lg:pb-12 lg:pt-12">
      <Link
        to={`/store/${storeSlug}`}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to collection
      </Link>

      <div className="mt-7 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(380px,0.85fr)] lg:items-start lg:gap-12">
        <div className="lg:sticky lg:top-[88px] lg:self-start">
          <div className="sf-surface overflow-hidden p-2 sm:p-3">
            <div
              className="relative h-[45vh] w-full touch-pan-y overflow-hidden rounded-3xl bg-white md:h-[70vh]"
              onTouchStart={(event) => {
                touchStartXRef.current = event.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(event) => {
                const startX = touchStartXRef.current;
                touchStartXRef.current = null;
                if (startX === null || startX === undefined) return;
                const deltaX = (event.changedTouches[0]?.clientX ?? startX) - startX;
                if (Math.abs(deltaX) > 40) goToImage(deltaX < 0 ? 1 : -1);
              }}
            >
              {activeImage ? (
                <img
                  src={activeImage.url}
                  alt={activeImage.alt || product.name}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  className="h-full w-full object-contain"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  No image available
                </div>
              )}

              {images.length > 1 ? (
                <>
                  <button
                    type="button"
                    onClick={() => goToImage(-1)}
                    className="absolute left-2 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-slate-950/55 text-white backdrop-blur transition hover:bg-slate-950/80 sm:left-4"
                    aria-label="Previous product image"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => goToImage(1)}
                    className="absolute right-2 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-slate-950/55 text-white backdrop-blur transition hover:bg-slate-950/80 sm:right-4"
                    aria-label="Next product image"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <div
                    className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-slate-950/70 px-3 py-1 text-[11px] font-bold text-white backdrop-blur"
                    aria-live="polite"
                  >
                    {activeIndex + 1} / {images.length}
                  </div>
                </>
              ) : null}
            </div>
          </div>

          {images.length > 1 ? (
            <div className="mt-4 flex gap-2 overflow-x-auto pb-1 sm:gap-3">
              {images.map((image, index) => (
                <button
                  ref={(element) => {
                    thumbnailRefs.current[index] = element;
                  }}
                  key={image.path ?? image.url}
                  type="button"
                  onClick={() => setActiveImageIndex(index)}
                  className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 bg-white sm:h-20 sm:w-20 sm:rounded-2xl ${
                    index === activeIndex
                      ? 'sf-accent-ring border-transparent'
                      : 'border-transparent ring-1 ring-slate-200'
                  }`}
                  aria-label={`View ${image.alt || product.name}`}
                >
                  <img
                    src={image.url}
                    alt={image.alt || product.name}
                    loading={index === 0 ? 'eager' : 'lazy'}
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="sf-surface p-6 sm:p-8">
          {product.categoryName ? (
            <p className="sf-kicker">{product.categoryName}</p>
          ) : (
            <p className="sf-kicker">Product detail</p>
          )}
          <h1 className="mt-3 text-3xl font-extrabold tracking-[-0.035em] text-slate-900 sm:text-4xl">
            {product.name}
          </h1>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Badge variant={getAvailabilityVariant(product.availability)}>
              {getAvailabilityLabel(product.availability)}
            </Badge>
            {product.brandName ? (
              <Badge variant="neutral">{product.brandName}</Badge>
            ) : null}
          </div>

          <div className="mt-6 flex items-end justify-between gap-4 border-b border-slate-100 pb-6">
            <div>
              <p className="text-xs font-medium text-slate-500">Price</p>
              <p className="mt-1 text-3xl font-extrabold tracking-tight sf-accent-text">
                {product.priceFrom ? 'From ' : ''}
                {formatCurrency(product.price, { currency: product.currency })}
              </p>
            </div>
            <p className="max-w-[180px] text-right text-[11px] leading-4 text-slate-400">
              Confirmation happens at checkout from live catalogue prices.
            </p>
          </div>

          {product.description ? (
            <div className="mt-6">
              <h2 className="text-sm font-bold text-slate-900">About this product</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-7 text-slate-600">
                {product.description}
              </p>
            </div>
          ) : null}

          {product.variants.length > 0 ? (
            <div className="mt-7">
              <h2 className="text-sm font-bold text-slate-900">Choose an option</h2>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {product.variants.map((variant) => (
                  <button
                    key={variant.id}
                    type="button"
                    disabled={!variant.inStock}
                    onClick={() => setSelectedVariantId(variant.id)}
                    className={`rounded-2xl border px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                      selectedVariantId === variant.id
                        ? 'sf-accent-ring border-transparent bg-slate-50'
                        : 'border-slate-200 bg-white hover:border-slate-400'
                    }`}
                  >
                    <span className="block text-sm font-semibold text-slate-900">
                      {variant.name}
                    </span>
                    <span className="mt-1 block text-xs text-slate-500">
                      {formatCurrency(variant.price, { currency: product.currency })}
                      {!variant.inStock ? ' · Out of stock' : ''}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-7">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="inline-flex h-11 items-center rounded-xl border border-slate-200 bg-white">
                <button
                  type="button"
                  onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                  className="p-3 text-slate-600 hover:text-slate-900"
                  aria-label="Decrease quantity"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="w-10 text-center text-sm font-semibold">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((value) => Math.min(100, value + 1))}
                  className="p-3 text-slate-600 hover:text-slate-900"
                  aria-label="Increase quantity"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <Button
                className="h-11 flex-1 rounded-xl !bg-brand-600 hover:!bg-brand-700"
                disabled={!inStock}
                onClick={handleAddToCart}
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                {inStock ? 'Add to cart' : 'Out of stock'}
              </Button>
            </div>

            <div className="mt-4 rounded-2xl bg-slate-50 p-4">
              <Button
                className="h-11 w-full rounded-xl"
                variant="secondary"
                disabled={!inStock || whatsappBusy}
                onClick={handleOrderOnWhatsApp}
              >
                {whatsappBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                )}
                {whatsappBusy ? 'Creating secure link…' : 'Order on WhatsApp'}
              </Button>
              <p className="mt-2 text-xs leading-5 text-slate-500">
                The assistant confirms your details and the business approves the order before payment.
              </p>
              {!store.contactPhone ? (
                <p className="mt-1 text-xs text-slate-500">
                  No WhatsApp number is published. You can copy the secure link after creating it.
                </p>
              ) : null}
              {whatsappReference ? (
                <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-xs font-semibold text-slate-700">Secure checkout link</p>
                  <input
                    readOnly
                    value={buildCheckoutUrl(whatsappReference.checkoutPath)}
                    className="mt-2 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-600"
                    aria-label="Secure checkout link"
                  />
                  <Button className="mt-2" size="sm" variant="ghost" onClick={handleCopyLink}>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    {copied ? 'Copied' : 'Copy link'}
                  </Button>
                </div>
              ) : null}
              {whatsappError ? (
                <Alert className="mt-3" variant="error" title="WhatsApp handoff failed">
                  {whatsappError}
                </Alert>
              ) : null}
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-5 text-sm">
              <span className="text-slate-500">Line total</span>
              <span className="font-bold text-slate-900">
                {formatCurrency(getCartSubtotal([{ price: unitPrice, quantity }]), {
                  currency: product.currency,
                })}
              </span>
            </div>
            <p className="mt-3 flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 sf-accent-text" aria-hidden="true" />
              No payment is collected on this page.
            </p>
          </div>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
        <div>
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Price</p>
          <p className="text-lg font-black tracking-tight sf-accent-text">
            {product.priceFrom ? 'From ' : ''}
            {formatCurrency(unitPrice, { currency: product.currency })}
          </p>
        </div>
        <button
          type="button"
          disabled={!inStock}
          onClick={handleAddToCart}
          className="inline-flex h-11 items-center gap-2 rounded-xl sf-accent-bg px-5 text-xs font-black uppercase tracking-wider text-white shadow-md transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ShoppingBag className="h-4 w-4" aria-hidden="true" />
          {inStock ? 'Add to cart' : 'Out of stock'}
        </button>
      </div>
    </div>
  );
}
