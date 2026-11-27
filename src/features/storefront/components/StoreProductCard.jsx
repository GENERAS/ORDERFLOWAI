import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { formatCurrency } from '../../../utils/format';

export default function StoreProductCard({ product, storeSlug }) {
  const soldOut = product.availability === 'out_of_stock';

  return (
    <Link
      to={`/store/${storeSlug}/products/${product.id}`}
      className="group sf-surface flex h-full flex-col overflow-hidden transition duration-200 hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="relative aspect-square overflow-hidden bg-brand-50/70">
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.imageAlt || product.name}
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.06]"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-gradient-to-br from-brand-50 to-slate-50 px-6 text-center text-sm font-semibold text-slate-400">
            No image available
          </div>
        )}
        {product.categoryName ? (
          <span className="absolute left-3 top-3 max-w-[80%] truncate rounded-full px-3 py-1 text-[11px] font-bold text-white shadow-sm sf-accent-bg">
            {product.categoryName}
          </span>
        ) : null}
        {soldOut ? (
          <span className="absolute right-3 top-3 rounded-full bg-slate-900/85 px-3 py-1 text-[11px] font-bold text-white">
            Out of stock
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="line-clamp-2 text-sm font-bold leading-snug text-slate-900">
            {product.name}
          </h3>
          <span
            className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
              soldOut ? 'bg-red-400' : 'bg-emerald-400'
            }`}
            aria-hidden="true"
          />
        </div>
        <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-500">
          {product.description || 'View product details and availability.'}
        </p>

        <div className="mt-auto pt-4">
          <p className="text-xl font-extrabold tracking-tight sf-accent-text">
            {product.priceFrom ? 'From ' : ''}
            {formatCurrency(product.price, { currency: product.currency })}
          </p>
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              {product.hasVariants
                ? 'Multiple options'
                : soldOut
                  ? 'Unavailable'
                  : 'Available now'}
            </span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white shadow-sm transition group-hover:translate-x-0.5 sf-accent-bg">
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
