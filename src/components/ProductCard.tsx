import { useState } from 'react';
import { Heart, ShoppingBag } from 'lucide-react';
import {
  formatBDT,
  getImagesForProductColor,
  getProductColorOptions,
  getTotalProductStock,
  type Category,
  type Product,
} from '../lib/commerce';
import type { AppLang } from '../lib/i18n';
import { MediaImage } from './MediaImage';

export interface ProductCardProps {
  product: Product;
  categories: Category[];
  lang: AppLang;
  isWishlisted: boolean;
  onToggleWishlist: (productId: string) => void;
  onSelectProduct: (product: Product, preferredColor?: string) => void;
  onQuickAdd: (product: Product, preferredColor?: string) => void;
  darkSurface?: boolean;
}

export function ProductCard({
  product,
  categories,
  lang,
  isWishlisted,
  onToggleWishlist,
  onSelectProduct,
  onQuickAdd,
  darkSurface = false,
}: ProductCardProps) {
  const colorOptions = getProductColorOptions(product, categories);
  const [selectedColor, setSelectedColor] = useState<string>(colorOptions[0]?.name || '');

  const displayImages = getImagesForProductColor(product, selectedColor || undefined);
  const primaryImg = displayImages[0] || product.images[0] || '';
  const totalStock = getTotalProductStock(product);
  const hasDiscount =
    typeof product.compareAtPriceBDT === 'number' && product.compareAtPriceBDT > product.priceBDT;

  const discountPercent = hasDiscount
    ? Math.round(((product.compareAtPriceBDT! - product.priceBDT) / product.compareAtPriceBDT!) * 100)
    : 0;

  const cat = categories.find((c) => c.id === product.categoryId);
  const metaEyebrow =
    lang === 'bn'
      ? [product.fabricBn, product.workTypeBn].filter(Boolean).join(' · ') || cat?.nameBn || 'থ্রি-পিস'
      : [product.fabric, product.workType].filter(Boolean).join(' · ') || cat?.nameEn || 'Three Piece';

  const title = lang === 'bn' ? product.titleBn : product.titleEn;

  return (
    <article
      className={`group flex flex-col rounded-xl overflow-hidden border transition-colors ${
        darkSurface
          ? 'bg-dp-ink-panel border-dp-on-dark/12 hover:border-dp-accent-dark/60'
          : 'bg-dp-paper-elevated border-dp-ink/10 hover:border-dp-accent'
      }`}
    >
      {/* 4:5 Portrait Product Photograph Container */}
      <div className="relative aspect-[4/5] overflow-hidden bg-dp-paper-muted">
        <button
          type="button"
          onClick={() => onSelectProduct(product, selectedColor || undefined)}
          className="block w-full h-full text-left focus-visible:outline-none"
          aria-label={title}
        >
          <MediaImage
            src={primaryImg}
            alt={title}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.035]"
          />
        </button>

        {/* Top-left subtle savings tag if applicable */}
        {hasDiscount && discountPercent > 0 && (
          <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-dp-ink text-dp-on-dark text-[10px] font-mono-num font-semibold tracking-wider uppercase">
            -{discountPercent}%
          </span>
        )}

        {/* Sold out indicator */}
        {totalStock <= 0 && (
          <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-dp-ink/90 text-dp-on-dark text-[10px] font-sans-ui uppercase tracking-wider">
            {lang === 'bn' ? 'স্টক শেষ' : 'Sold Out'}
          </span>
        )}

        {/* Top-right Wishlist Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleWishlist(product.id);
          }}
          aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
          className={`absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center border transition-colors ${
            isWishlisted
              ? 'bg-dp-ink border-dp-accent-dark text-dp-accent-dark'
              : 'bg-dp-paper/92 border-dp-ink/15 text-dp-ink hover:border-dp-accent'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${isWishlisted ? 'fill-dp-accent-dark' : ''}`} />
        </button>
      </div>

      {/* Product Metadata & Clean Actions */}
      <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1.5">
          <p
            className={`text-[11px] font-sans-ui uppercase tracking-[0.14em] truncate ${
              darkSurface ? 'text-dp-accent-dark' : 'text-dp-ink-soft'
            }`}
          >
            {metaEyebrow}
          </p>

          <button
            type="button"
            onClick={() => onSelectProduct(product, selectedColor || undefined)}
            className={`text-left font-display font-medium text-[15px] sm:text-base leading-snug line-clamp-2 transition-colors ${
              darkSurface
                ? 'text-dp-on-dark hover:text-dp-accent-dark'
                : 'text-dp-ink hover:text-dp-accent-deep'
            }`}
          >
            {title}
          </button>

          {colorOptions.length > 0 && (
            <div className="flex items-center gap-1.5 pt-1" role="group" aria-label="Colorways">
              {colorOptions.map((c) => {
                const active = selectedColor === c.name;
                return (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => setSelectedColor(c.name)}
                    title={lang === 'bn' ? c.nameBn || c.name : c.name}
                    aria-label={c.name}
                    aria-pressed={active}
                    className={`w-3.5 h-3.5 rounded-full border transition-transform ${
                      active
                        ? 'ring-2 ring-dp-accent ring-offset-1 scale-110'
                        : 'border-dp-ink/25 hover:scale-110'
                    }`}
                    style={{ backgroundColor: c.hex || '#1F7A60' }}
                  />
                );
              })}
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-current/10 flex items-center justify-between gap-2">
          <div className="flex flex-col leading-tight min-w-0">
            <span
              className={`font-mono-num text-sm sm:text-base font-semibold ${
                darkSurface ? 'text-dp-on-dark' : 'text-dp-ink'
              }`}
            >
              {formatBDT(product.priceBDT, lang)}
            </span>
            {hasDiscount && (
              <span
                className={`font-mono-num text-[11px] line-through ${
                  darkSurface ? 'text-dp-on-dark/50' : 'text-dp-ink-muted'
                }`}
              >
                {formatBDT(product.compareAtPriceBDT!, lang)}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={totalStock <= 0}
            onClick={() => onQuickAdd(product, selectedColor || undefined)}
            className="atelier-btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'ব্যাগে যোগ' : 'Add'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
