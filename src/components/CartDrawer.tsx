import { useEffect } from 'react';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import {
  calculateCartTotals,
  formatBDT,
  formatCartItemKey,
  resolveColorHex,
  type CartItem,
  type Language,
  type SiteCMSConfig,
} from '../lib/commerce';
import { t } from '../lib/i18n';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  cms: SiteCMSConfig;
  lang: Language;
  onClose: () => void;
  onUpdateQty: (productId: string, variantId: string, delta: number, color?: string) => void;
  onRemoveItem: (productId: string, variantId: string, color?: string) => void;
  onProceedCheckout: () => void;
}

export function CartDrawer({
  open,
  items,
  cms,
  lang,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onProceedCheckout,
}: CartDrawerProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const totals = calculateCartTotals(
    items,
    'dhaka',
    cms.freeShippingThreshold,
    cms.dhakaDeliveryFee,
    cms.outsideDhakaDeliveryFee
  );
  const remainingForFree = Math.max(0, cms.freeShippingThreshold - totals.subtotalBDT);
  const progressPct =
    cms.freeShippingThreshold > 0
      ? Math.min(100, Math.round((totals.subtotalBDT / cms.freeShippingThreshold) * 100))
      : 100;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="dp-overlay-enter fixed inset-0 z-50 flex justify-end bg-dp-ink/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'yourBag')}
    >
      <div className="dp-drawer-enter w-full max-w-md atelier-glass-modal h-full flex flex-col justify-between shadow-2xl">
        {/* Header */}
        <div className="px-6 py-5 border-b border-dp-ink/10 flex items-center justify-between bg-dp-paper-elevated">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-dp-accent-deep" aria-hidden="true" />
            <h2 className="font-display text-xl font-semibold text-dp-ink">
              {t(lang, 'yourBag')}{' '}
              <span className="font-mono-num text-sm text-dp-ink-soft">({totals.itemCount})</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bag"
            className="w-10 h-10 rounded-lg border border-dp-ink/15 text-dp-ink-soft hover:text-dp-ink hover:border-dp-accent flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Free Delivery Progress */}
        {items.length > 0 && cms.freeShippingThreshold > 0 && (
          <div className="px-6 py-3.5 bg-dp-paper-muted border-b border-dp-ink/10 space-y-2 text-xs text-dp-ink-soft">
            <div className="flex items-center justify-between gap-2">
              {remainingForFree === 0 ? (
                <span className="text-dp-accent-deep font-semibold">
                  {t(lang, 'freeDeliveryUnlocked')}
                </span>
              ) : (
                <span>
                  {lang === 'bn'
                    ? `আরও ${formatBDT(remainingForFree, lang)} যোগ করলে ফ্রি ডেলিভারি পাবেন`
                    : `Add ${formatBDT(remainingForFree, lang)} more for complimentary delivery`}
                </span>
              )}
              <span className="font-mono-num text-[11px] font-semibold text-dp-accent-deep">
                {progressPct}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-dp-ink/10 overflow-hidden">
              <div
                className="h-full bg-dp-accent transition-all duration-500 ease-out"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Item List */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-16 space-y-4">
              <div className="w-14 h-14 rounded-full border border-dp-ink/12 bg-dp-paper-elevated flex items-center justify-center">
                <ShoppingBag className="w-6 h-6 text-dp-accent-deep" />
              </div>
              <div className="space-y-1">
                <p className="font-display text-lg text-dp-ink">{t(lang, 'yourBag')}</p>
                <p className="text-xs text-dp-ink-soft">{t(lang, 'emptyBag')}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="atelier-btn-secondary px-5 py-2.5 text-xs"
              >
                {t(lang, 'continueShopping')}
              </button>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={formatCartItemKey(item.productId, item.variantId, item.color)}
                className="flex gap-4 pb-4 border-b border-dp-ink/10"
              >
                <img
                  src={item.imageUrl}
                  alt={lang === 'bn' ? item.titleBn : item.titleEn}
                  width={80}
                  height={96}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-20 h-24 rounded-lg object-cover bg-dp-paper-muted border border-dp-ink/10 shrink-0"
                />
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-medium text-dp-ink leading-snug">
                        {lang === 'bn' ? item.titleBn : item.titleEn}
                      </h3>
                      <p className="text-xs text-dp-ink-soft mt-0.5">
                        {lang === 'bn' ? item.variantLabelBn : item.variantLabelEn}
                      </p>
                      {item.color && (
                        <div className="flex items-center gap-1.5 text-[11px] text-dp-ink-soft mt-1">
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-dp-ink/25 inline-block shrink-0"
                            style={{
                              backgroundColor: item.colorHex || resolveColorHex(item.color),
                            }}
                          />
                          <span>
                            {t(lang, 'colorLabel')}:{' '}
                            {lang === 'bn' && item.colorBn ? item.colorBn : item.color}
                          </span>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.productId, item.variantId, item.color)}
                      aria-label={`Remove ${item.titleEn}`}
                      className="text-dp-ink-muted hover:text-red-700 p-1.5 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between mt-3">
                    <div className="inline-flex items-center border border-dp-ink/15 rounded-lg bg-dp-paper-elevated">
                      <button
                        type="button"
                        aria-label={`Decrease quantity for ${item.titleEn}`}
                        onClick={() => onUpdateQty(item.productId, item.variantId, -1, item.color)}
                        className="w-8 h-8 flex items-center justify-center text-dp-ink hover:text-dp-accent-deep"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-8 text-center font-mono-num text-xs text-dp-ink">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase quantity for ${item.titleEn}`}
                        onClick={() => onUpdateQty(item.productId, item.variantId, 1, item.color)}
                        className="w-8 h-8 flex items-center justify-center text-dp-ink hover:text-dp-accent-deep"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="font-mono-num text-sm font-semibold text-dp-ink">
                      {formatBDT(item.unitPriceBDT * item.quantity, lang)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Totals */}
        {items.length > 0 && (
          <div className="p-6 border-t border-dp-ink/10 bg-dp-paper-elevated space-y-4">
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-dp-ink-soft">
                <span>{t(lang, 'subtotal')}</span>
                <span className="font-mono-num text-dp-ink font-medium">
                  {formatBDT(totals.subtotalBDT, lang)}
                </span>
              </div>
              <div className="flex justify-between text-dp-ink-soft text-xs">
                <span>
                  {t(lang, 'deliveryFee')} ({t(lang, 'dhakaInside')})
                </span>
                <span className="font-mono-num">
                  {totals.deliveryFeeBDT === 0
                    ? lang === 'bn'
                      ? 'ফ্রি'
                      : 'Free'
                    : formatBDT(totals.deliveryFeeBDT, lang)}
                </span>
              </div>
              <div className="flex justify-between items-baseline pt-2 border-t border-dp-ink/10">
                <span className="text-sm font-semibold text-dp-ink">{t(lang, 'total')}</span>
                <span className="font-mono-num text-base font-semibold text-dp-accent-deep">
                  {formatBDT(totals.totalBDT, lang)}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onProceedCheckout}
              className="atelier-btn-primary w-full py-3.5 text-sm"
            >
              {t(lang, 'checkoutBtn')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
