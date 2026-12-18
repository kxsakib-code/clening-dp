import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Heart, Layers, Minus, Plus, ShoppingBag, Sparkles, X } from 'lucide-react';
import {
  findBestVariantForColor,
  formatBDT,
  getImagesForProductColor,
  getProductColorOptions,
  getVariantsForColor,
  isColorInStock,
  isCosmeticsCategory,
  type Category,
  type Language,
  type Product,
} from '../lib/commerce';
import { t } from '../lib/i18n';
import { MediaImage } from './MediaImage';

interface ProductDetailModalProps {
  product: Product | null;
  category?: Category;
  categories?: Category[];
  initialColor?: string;
  lang: Language;
  isWishlisted?: boolean;
  onToggleWishlist?: (productId: string) => void;
  onNavigateWholesale?: () => void;
  onClose: () => void;
  onAddToCart: (
    product: Product,
    variantId: string,
    quantity: number,
    buyNow?: boolean,
    selectedColor?: string
  ) => void;
}

export function ProductDetailModal({
  product,
  category,
  categories,
  initialColor,
  lang,
  isWishlisted = false,
  onToggleWishlist,
  onNavigateWholesale,
  onClose,
  onAddToCart,
}: ProductDetailModalProps) {
  const [selectedColor, setSelectedColor] = useState<string>('');
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [quantity, setQuantity] = useState(1);

  const isCosmetics = useMemo(
    () => (product ? isCosmeticsCategory(product.categoryId, categories) : false),
    [product, categories]
  );

  const colorOptions = useMemo(
    () => (product ? getProductColorOptions(product, categories) : []),
    [product, categories]
  );

  useEffect(() => {
    if (!product) return;
    const opts = getProductColorOptions(product, categories);
    let defaultColor = '';
    if (!isCosmeticsCategory(product.categoryId, categories) && opts.length > 0) {
      const requested = initialColor
        ? opts.find((o) => o.name.toLowerCase() === initialColor.trim().toLowerCase())
        : undefined;
      const inStockColor = opts.find((o) => isColorInStock(product, o.name, categories));
      defaultColor = requested?.name || inStockColor?.name || opts[0].name;
    }
    setSelectedColor(defaultColor);
    const bestVariant = defaultColor
      ? findBestVariantForColor(product, defaultColor, undefined, categories)
      : product.variants.find((v) => v.stock > 0) || product.variants[0];
    setSelectedVariantId(bestVariant?.id || '');
    setActiveImageIdx(0);
    setQuantity(1);
  }, [product, categories, initialColor]);

  useEffect(() => {
    if (!product) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  const displayImages = useMemo(
    () => (product ? getImagesForProductColor(product, selectedColor, categories) : []),
    [product, selectedColor, categories]
  );

  const visibleVariants = useMemo(
    () => (product ? getVariantsForColor(product, selectedColor, categories) : []),
    [product, selectedColor, categories]
  );

  const variant = useMemo(() => {
    if (!product) return undefined;
    if (visibleVariants.length > 0) {
      return visibleVariants.find((v) => v.id === selectedVariantId) || visibleVariants[0];
    }
    return product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];
  }, [product, visibleVariants, selectedVariantId]);

  if (!product) return null;

  const effectivePrice = product.priceBDT + (variant?.priceDeltaBDT || 0);
  const stockCount = visibleVariants.length === 0 ? 0 : (variant?.stock ?? 0);
  const hasDiscount = Boolean(
    product.compareAtPriceBDT && product.compareAtPriceBDT > effectivePrice
  );
  const discountPercent =
    hasDiscount && product.compareAtPriceBDT
      ? Math.round(((product.compareAtPriceBDT - effectivePrice) / product.compareAtPriceBDT) * 100)
      : 0;

  const selectedColorMeta = colorOptions.find(
    (c) => c.name.toLowerCase() === selectedColor.trim().toLowerCase()
  );

  const currentImg = displayImages[activeImageIdx] || displayImages[0] || product.images[0] || '';
  const fabricLabel = lang === 'bn' ? product.fabricBn || product.fabric : product.fabric;
  const workTypeLabel = lang === 'bn' ? product.workTypeBn || product.workType : product.workType;
  const collectionLabel =
    lang === 'bn' ? product.collectionBn || product.collection : product.collection;
  const pieceDetails =
    lang === 'bn' ? product.pieceDetailsBn || product.pieceDetailsEn : product.pieceDetailsEn;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="dp-overlay-enter fixed inset-0 z-50 flex items-center justify-center bg-dp-ink/75 backdrop-blur-sm p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'bn' ? product.titleBn : product.titleEn}
    >
      <div className="dp-modal-enter relative w-full max-w-4xl atelier-glass-modal sm:rounded-xl overflow-hidden my-auto max-h-screen sm:max-h-[92vh] overflow-y-auto shadow-2xl border border-dp-ink/12">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="sticky sm:absolute top-3 sm:top-4 right-3 sm:right-4 ml-auto mt-3 mr-3 sm:m-0 z-20 w-10 h-10 rounded-full bg-dp-paper-elevated border border-dp-ink/15 text-dp-ink flex items-center justify-center hover:border-dp-accent transition-colors shadow-sm"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Left Editorial Gallery */}
          <div className="md:col-span-6 bg-dp-paper-muted p-5 sm:p-6 flex flex-col gap-4 border-b md:border-b-0 md:border-r border-dp-ink/10">
            <div className="relative overflow-hidden rounded-xl border border-dp-ink/10 bg-dp-paper-elevated">
              <MediaImage
                key={currentImg}
                src={currentImg}
                alt={lang === 'bn' ? product.titleBn : product.titleEn}
                aspectClass="aspect-[4/3] sm:aspect-[4/5]"
                surface="ivory"
                className="rounded-xl"
              />
            </div>

            {displayImages.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {displayImages.map((img, idx) => (
                  <button
                    key={`${img}-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`View image ${idx + 1}`}
                    className={`w-16 h-20 rounded-lg overflow-hidden border transition-all shrink-0 bg-dp-paper-elevated ${
                      idx === activeImageIdx
                        ? 'border-dp-accent ring-2 ring-dp-accent/35'
                        : 'border-dp-ink/15 opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={img}
                      alt={`${lang === 'bn' ? product.titleBn : product.titleEn} view ${idx + 1}`}
                      width={64}
                      height={80}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right Purchase Module */}
          <div className="md:col-span-6 p-6 sm:p-8 flex flex-col justify-between gap-6 bg-dp-paper">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-dp-ink-soft font-sans-ui">
                <span className="text-dp-accent-deep font-semibold">
                  {category ? (lang === 'bn' ? category.nameBn : category.nameEn) : 'DP Fashion'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">{variant?.sku || product.sku}</span>
                <span aria-hidden="true">·</span>
                <span className={stockCount > 0 ? 'text-dp-accent-deep font-semibold' : 'text-red-700 font-semibold'}>
                  {stockCount > 0
                    ? `${t(lang, 'inStock')} (${stockCount})`
                    : t(lang, 'outOfStock')}
                </span>
              </div>

              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-dp-ink leading-tight">
                    {lang === 'bn' ? product.titleBn : product.titleEn}
                  </h2>
                  <p className="text-sm text-dp-ink-soft mt-1.5">
                    {lang === 'bn' ? product.subtitleBn : product.subtitleEn}
                  </p>
                </div>
                {onToggleWishlist && (
                  <button
                    type="button"
                    onClick={() => onToggleWishlist(product.id)}
                    aria-label={isWishlisted ? t(lang, 'removeFromWishlist') : t(lang, 'addToWishlist')}
                    className={`w-10 h-10 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                      isWishlisted
                        ? 'bg-dp-accent/15 border-dp-accent text-dp-accent-deep'
                        : 'bg-dp-paper-elevated border-dp-ink/15 text-dp-ink-soft hover:text-dp-ink hover:border-dp-accent'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-current' : ''}`} />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-baseline gap-3 pb-3 border-b border-dp-ink/10">
                <span className="font-mono-num text-2xl font-semibold text-dp-ink">
                  {formatBDT(effectivePrice, lang)}
                </span>
                <span className="text-[11px] uppercase tracking-[0.14em] text-dp-accent-deep font-semibold">
                  {lang === 'bn' ? 'রিটেইল মূল্য' : 'Factory Direct Retail'}
                </span>
                {hasDiscount && product.compareAtPriceBDT && (
                  <>
                    <span className="font-mono-num text-sm text-dp-ink-muted line-through">
                      {formatBDT(product.compareAtPriceBDT, lang)}
                    </span>
                    <span className="font-mono-num text-xs font-semibold text-dp-accent-deep">
                      -{discountPercent}%
                    </span>
                  </>
                )}
              </div>

              {/* Three-Piece Fabric / Work / Specs Grid */}
              {(fabricLabel || workTypeLabel || collectionLabel || pieceDetails) && (
                <div className="p-3.5 rounded-lg bg-dp-paper-elevated border border-dp-ink/10 space-y-2 text-xs">
                  <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-dp-ink">
                    {fabricLabel && (
                      <div className="flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-dp-accent-deep" />
                        <span className="text-dp-ink-soft">{lang === 'bn' ? 'ফ্যাব্রিক:' : 'Fabric:'}</span>
                        <span className="font-semibold">{fabricLabel}</span>
                      </div>
                    )}
                    {workTypeLabel && (
                      <div className="flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-dp-accent-deep" />
                        <span className="text-dp-ink-soft">{lang === 'bn' ? 'কাজ:' : 'Work:'}</span>
                        <span className="font-semibold">{workTypeLabel}</span>
                      </div>
                    )}
                    {collectionLabel && (
                      <div>
                        <span className="text-dp-ink-soft">{lang === 'bn' ? 'কালেকশন:' : 'Line:'}</span>{' '}
                        <span className="font-semibold">{collectionLabel}</span>
                      </div>
                    )}
                  </div>
                  {pieceDetails && (
                    <p className="text-dp-ink-soft leading-relaxed pt-1.5 border-t border-dp-ink/8">
                      {pieceDetails}
                    </p>
                  )}
                </div>
              )}

              <p className="text-sm text-dp-ink/85 leading-relaxed">
                {lang === 'bn' ? product.descriptionBn : product.descriptionEn}
              </p>

              {/* Color Swatches */}
              {!isCosmetics && colorOptions.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-dp-ink-soft">{t(lang, 'selectColor')}</span>
                    <span className="text-dp-ink font-medium flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-dp-ink/30 inline-block"
                        style={{ backgroundColor: selectedColorMeta?.hex || 'var(--dp-accent)' }}
                      />
                      <span>
                        {lang === 'bn' && selectedColorMeta?.nameBn
                          ? selectedColorMeta.nameBn
                          : selectedColor}
                      </span>
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {colorOptions.map((opt) => {
                      const active = opt.name.toLowerCase() === selectedColor.trim().toLowerCase();
                      const inStock = isColorInStock(product, opt.name, categories);
                      return (
                        <button
                          key={opt.name}
                          type="button"
                          onClick={() => {
                            setSelectedColor(opt.name);
                            setActiveImageIdx(0);
                            setQuantity(1);
                            const nextVar = findBestVariantForColor(
                              product,
                              opt.name,
                              variant,
                              categories
                            );
                            if (nextVar) {
                              setSelectedVariantId(nextVar.id);
                            }
                          }}
                          aria-pressed={active}
                          className={`px-3 py-2 min-h-[38px] rounded-lg text-xs font-medium border transition-all flex items-center gap-2 ${
                            active
                              ? 'bg-dp-accent/15 border-dp-accent text-dp-ink'
                              : 'bg-dp-paper-elevated border-dp-ink/14 text-dp-ink-soft hover:text-dp-ink hover:border-dp-ink/35'
                          } ${!inStock ? 'opacity-60' : ''}`}
                        >
                          <span
                            className="w-4 h-4 rounded-full border border-dp-ink/25 shrink-0"
                            style={{ backgroundColor: opt.hex || 'var(--dp-accent)' }}
                          />
                          <span>{lang === 'bn' && opt.nameBn ? opt.nameBn : opt.name}</span>
                          {!inStock && (
                            <span className="text-[10px] text-red-700">
                              ({lang === 'bn' ? 'স্টক নেই' : 'Out'})
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Variants */}
              <div className="space-y-2.5 pt-1">
                <div className="text-xs font-medium text-dp-ink-soft">
                  {!isCosmetics && visibleVariants.some((v) => Boolean(v.size))
                    ? t(lang, 'sizeOptionLabel')
                    : t(lang, 'selectVariant')}
                </div>
                {visibleVariants.length === 0 ? (
                  <p className="text-xs text-red-700">{t(lang, 'unavailableCombo')}</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {visibleVariants.map((v) => {
                      const selected = v.id === variant?.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          disabled={v.stock <= 0}
                          onClick={() => {
                            setSelectedVariantId(v.id);
                            setQuantity(1);
                          }}
                          className={`px-3.5 py-2.5 min-h-[40px] rounded-lg text-xs font-medium border transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                            selected
                              ? 'bg-dp-accent/15 border-dp-accent text-dp-ink'
                              : 'bg-dp-paper-elevated border-dp-ink/14 text-dp-ink-soft hover:text-dp-ink'
                          } disabled:opacity-40 disabled:cursor-not-allowed`}
                        >
                          {selected && <Check className="w-3.5 h-3.5 text-dp-accent-deep" />}
                          <span>{lang === 'bn' ? v.labelBn : v.labelEn}</span>
                          {v.priceDeltaBDT ? (
                            <span className="font-mono-num text-[11px] text-dp-accent-deep">
                              (+{v.priceDeltaBDT})
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Quantity */}
              <div className="flex items-center justify-between pt-2">
                <span className="text-xs font-medium text-dp-ink-soft">{t(lang, 'quantity')}</span>
                <div className="inline-flex items-center border border-dp-ink/16 rounded-lg bg-dp-paper-elevated">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-10 h-10 flex items-center justify-center text-dp-ink hover:text-dp-accent-deep"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-10 text-center font-mono-num text-sm text-dp-ink">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity((q) => Math.min(Math.max(1, stockCount), q + 1))}
                    className="w-10 h-10 flex items-center justify-center text-dp-ink hover:text-dp-accent-deep"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Retail-only notice with direct wholesale inquiry route */}
              <div className="p-3 rounded-lg bg-dp-paper-muted border border-dp-ink/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-dp-ink-soft">
                <span>
                  {lang === 'bn'
                    ? 'অনলাইন চেকআউট শুধুমাত্র রিটেইল অর্ডারের জন্য। বাল্ক/পাইকারি সেট নিতে চাইলে:'
                    : 'Online checkout is retail-only. Sourcing boutique sets or wholesale quantities?'}
                </span>
                {onNavigateWholesale ? (
                  <button
                    type="button"
                    onClick={onNavigateWholesale}
                    className="text-dp-ink hover:text-dp-accent-deep font-semibold inline-flex items-center gap-1 underline underline-offset-4"
                  >
                    <span>{lang === 'bn' ? 'হোলসেল ইনকোয়ারি' : 'Wholesale Inquiry'}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                ) : (
                  <a
                    href="/wholesale"
                    className="text-dp-ink hover:text-dp-accent-deep font-semibold inline-flex items-center gap-1 underline underline-offset-4"
                  >
                    <span>{lang === 'bn' ? 'হোলসেল ইনকোয়ারি' : 'Wholesale Inquiry'}</span>
                    <ArrowRight className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            {/* Desktop & Sticky Mobile Purchase Actions */}
            <div className="sticky bottom-0 md:static -mx-6 px-6 py-4 md:m-0 md:p-0 md:pt-4 bg-dp-paper/95 md:bg-transparent border-t border-dp-ink/12 grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={stockCount <= 0 || !variant}
                onClick={() => {
                  if (variant) {
                    onAddToCart(
                      product,
                      variant.id,
                      quantity,
                      false,
                      isCosmetics ? undefined : selectedColor || variant.color || undefined
                    );
                  }
                }}
                className="atelier-btn-secondary px-4 py-3 text-xs sm:text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-40 whitespace-nowrap"
              >
                <ShoppingBag className="w-4 h-4 text-dp-accent-deep" />
                <span>{t(lang, 'addToCart')}</span>
              </button>
              <button
                type="button"
                disabled={stockCount <= 0 || !variant}
                onClick={() => {
                  if (variant) {
                    onAddToCart(
                      product,
                      variant.id,
                      quantity,
                      true,
                      isCosmetics ? undefined : selectedColor || variant.color || undefined
                    );
                  }
                }}
                className="atelier-btn-primary px-4 py-3 text-xs sm:text-sm disabled:opacity-40 whitespace-nowrap"
              >
                {t(lang, 'buyNow')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
