import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { PackageSearch } from 'lucide-react';
import { formatCurrency } from '../../../utils/format';
import { preloadStorefrontImages } from '../imagePreload';

export default function StoreProductCard({ product, storeSlug, priority = false }) {
  const soldOut = product.availability === 'out_of_stock';

  useEffect(() => {
    if (priority && product.imageUrl) {
      preloadStorefrontImages([product.imageUrl], { priority: true });
    }
  }, [priority, product.imageUrl]);

  return (
    <article className="sf-surface group h-full overflow-hidden border-slate-200/80 bg-white transition duration-300 hover:-translate-y-1 hover:shadow-xl">
      <Link
        to={`/store/${storeSlug}/products/${product.id}`}
        className="flex h-full flex-col p-2 md:p-3"
        aria-label={`View ${product.name}`}
        onMouseEnter={() => preloadStorefrontImages([product.imageUrl])}
        onFocus={() => preloadStorefrontImages([product.imageUrl])}
        onTouchStart={() => preloadStorefrontImages([product.imageUrl])}
      >
        <div className="relative">
          <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-slate-100 to-slate-200 p-4">
            {product.imageUrl ? (
              <img
                src={product.imageUrl}
                alt={product.imageAlt || product.name}
                loading={priority ? 'eager' : 'lazy'}
                fetchPriority={priority ? 'high' : 'auto'}
                decoding="async"
                className="h-full w-full object-contain transition duration-500 group-hover:scale-[1.04]"
              />
            ) : (
              <PackageSearch className="h-10 w-10 text-slate-300" aria-hidden="true" />
            )}
          </div>
          {soldOut ? (
            <span className="absolute left-3 top-3 rounded-lg bg-red-600 px-3 py-1 text-[11px] font-bold text-white shadow-md">
              Out of stock
            </span>
          ) : null}
        </div>

        <div className="mt-2.5 space-y-1">
          <p className="truncate text-sm font-black tracking-tight sf-accent-text md:text-base">
            {product.priceFrom ? 'From ' : ''}
            {formatCurrency(product.price, { currency: product.currency })}
          </p>
          <h3 className="truncate text-xs font-semibold text-slate-900 md:text-sm">
            {product.name}
          </h3>
        </div>
      </Link>
    </article>
  );
}
