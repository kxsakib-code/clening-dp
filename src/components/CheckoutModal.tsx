import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Download, Printer, Tag, X } from 'lucide-react';
import {
  calculateCartTotals,
  formatBDT,
  formatCartItemKey,
  resolveColorHex,
  type CartItem,
  type CustomerPublic,
  type Language,
  type Order,
  type PaymentMethod,
  type Product,
  type PromoValidationResult,
  type ShippingZone,
  type SiteCMSConfig,
} from '../lib/commerce';
import type { AppAuthUser } from '../lib/supabaseClient';
import {
  downloadOrderInvoicePdf,
  fetchGatewayHealthStatus,
  isMockStoreActive,
  placeOrderInSupabase,
  validatePromoCodeForCheckout,
} from '../lib/supabaseService';
import { t } from '../lib/i18n';
import { trackStoreEvent } from '../lib/metaTracking';
import { OrderStatusTimeline } from './OrderStatusTimeline';
import { getTurnstileClientConfig, TurnstileWidget } from './TurnstileWidget';

interface CheckoutModalProps {
  open: boolean;
  items: CartItem[];
  products: Product[];
  cms: SiteCMSConfig;
  lang: Language;
  customer: CustomerPublic | null;
  authUser: AppAuthUser | null;
  onClose: () => void;
  onOrderSuccess: (order: Order) => void;
}

function parseErrorMessage(err: unknown): string {
  if (!(err instanceof Error)) return 'Order failed. Please try again.';
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    if (parsed?.error) return parsed.error;
  } catch {
    // plain string
  }
  return err.message || 'Order failed. Please try again.';
}

export function CheckoutModal({
  open,
  items,
  products,
  cms,
  lang,
  customer,
  authUser,
  onClose,
  onOrderSuccess,
}: CheckoutModalProps) {
  const [name, setName] = useState(customer?.name || '');
  const [phone, setPhone] = useState(customer?.phone || '');
  const [email, setEmail] = useState(customer?.email || '');
  const [city, setCity] = useState(customer?.defaultCity || 'Dhaka');
  const [address, setAddress] = useState(customer?.defaultAddress || '');
  const [zone, setZone] = useState<ShippingZone>('dhaka');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [paymentRef, setPaymentRef] = useState('');
  const [notes, setNotes] = useState('');

  // Promo code state
  const [promoInput, setPromoInput] = useState('');
  const [promoChecking, setPromoChecking] = useState(false);
  const [appliedPromo, setAppliedPromo] = useState<PromoValidationResult | null>(null);
  const [promoFeedback, setPromoFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [gatewayHealth, setGatewayHealth] = useState<{ configured: boolean; sandbox: boolean } | null>(
    null
  );
  const [turnstileToken, setTurnstileToken] = useState<string | undefined>(undefined);
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const idempotencyKeyRef = useRef<string>(
    `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  );
  const cartSignature = items
    .map((i) => `${i.productId}:${i.variantId}:${i.color || ''}:${i.quantity}`)
    .join('|');

  useEffect(() => {
    if (open) {
      idempotencyKeyRef.current = `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      let active = true;
      void fetchGatewayHealthStatus().then((h) => {
        if (active && h?.sslcommerz) {
          setGatewayHealth({
            configured: Boolean(h.sslcommerz.configured),
            sandbox: Boolean(h.sslcommerz.sandbox),
          });
        }
      });
      return () => {
        active = false;
      };
    }
  }, [open, cartSignature, zone, paymentMethod, appliedPromo?.code]);

  useEffect(() => {
    if (!open) {
      setTurnstileToken(undefined);
      setTurnstileResetSignal((n) => n + 1);
    }
  }, [open]);

  useEffect(() => {
    const clearPrintClass = () => {
      document.body.classList.remove('printing-checkout-invoice');
    };
    window.addEventListener('afterprint', clearPrintClass);
    return () => {
      window.removeEventListener('afterprint', clearPrintClass);
      clearPrintClass();
    };
  }, []);

  useEffect(() => {
    if (customer) {
      setName((prev) => prev || customer.name || '');
      setPhone((prev) => prev || customer.phone || '');
      setEmail((prev) => prev || customer.email || '');
      setCity((prev) => (prev === 'Dhaka' && customer.defaultCity ? customer.defaultCity : prev));
      setAddress((prev) => prev || customer.defaultAddress || '');
    }
  }, [customer, open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setConfirmedOrder(null);
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Re-evaluate applied promo code whenever cart subtotal changes
  const rawSubtotal = items.reduce((s, it) => s + it.unitPriceBDT * it.quantity, 0);
  useEffect(() => {
    if (!appliedPromo?.code) return;
    let cancelled = false;
    void validatePromoCodeForCheckout(appliedPromo.code, rawSubtotal).then((res) => {
      if (cancelled) return;
      if (res.valid) {
        setAppliedPromo(res);
        setPromoFeedback({ ok: true, text: lang === 'bn' ? res.messageBn : res.messageEn });
      } else {
        setAppliedPromo(null);
        setPromoFeedback({ ok: false, text: lang === 'bn' ? res.messageBn : res.messageEn });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [rawSubtotal, appliedPromo?.code, lang]);

  if (!open) return null;

  const methods = cms.paymentConfig.methods;
  const cardGatewayReady =
    methods?.card?.apiConnectionStatus === 'configured' || Boolean(gatewayHealth?.configured);
  const availableMethods: PaymentMethod[] = (['cod', 'bkash', 'nagad', 'rocket', 'card'] as PaymentMethod[]).filter(
    (m) => methods?.[m]?.enabled || (m === 'card' && cardGatewayReady)
  );

  const totals = calculateCartTotals(
    items,
    zone,
    cms.freeShippingThreshold,
    cms.dhakaDeliveryFee,
    cms.outsideDhakaDeliveryFee,
    appliedPromo?.valid ? appliedPromo.discountBDT : 0
  );

  async function handleApplyPromo() {
    const clean = promoInput.trim().toUpperCase();
    if (!clean) return;
    setPromoChecking(true);
    setPromoFeedback(null);
    try {
      const result = await validatePromoCodeForCheckout(clean, rawSubtotal);
      if (result.valid) {
        setAppliedPromo(result);
        setPromoFeedback({
          ok: true,
          text: lang === 'bn' ? result.messageBn : result.messageEn,
        });
      } else {
        setAppliedPromo(null);
        setPromoFeedback({
          ok: false,
          text: lang === 'bn' ? result.messageBn : result.messageEn,
        });
      }
    } finally {
      setPromoChecking(false);
    }
  }

  function handleRemovePromo() {
    setAppliedPromo(null);
    setPromoInput('');
    setPromoFeedback(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (paymentMethod === 'card' && !cardGatewayReady) {
      setError(
        lang === 'bn'
          ? 'কার্ড পেমেন্ট গেটওয়ে এখনো কনফিগার করা হয়নি। অনুগ্রহ করে ক্যাশ অন ডেলিভারি বা মোবাইল ওয়ালেট নির্বাচন করুন।'
          : 'Online card payment gateway is not configured yet. Please select Cash on Delivery or a Mobile Wallet.'
      );
      return;
    }
    if (
      (paymentMethod === 'bkash' || paymentMethod === 'nagad' || paymentMethod === 'rocket') &&
      paymentRef.trim().length < 4
    ) {
      setError(
        lang === 'bn'
          ? 'মোবাইল পেমেন্টের ট্রানজেকশন আইডি অথবা শেষ ৪ ডিজিট লিখুন।'
          : 'Please enter the Transaction ID or last 4 digits for manual verification.'
      );
      return;
    }

    const mockActive = isMockStoreActive();
    const { siteKey, missingSiteKeyInProd } = getTurnstileClientConfig();
    if (!mockActive) {
      if (missingSiteKeyInProd) {
        setError(
          lang === 'bn'
            ? 'নিরাপত্তা যাচাইকরণ (Turnstile) কনফিগার করা হয়নি।'
            : 'Security verification (Cloudflare Turnstile) is not configured for production.'
        );
        return;
      }
      if (siteKey && !turnstileToken) {
        setError(
          lang === 'bn'
            ? 'অনুগ্রহ করে নিচের নিরাপত্তা যাচাইকরণ সম্পন্ন করুন।'
            : 'Please complete the security verification check before placing your order.'
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const order = await placeOrderInSupabase({
        customerUid: authUser?.uid || null,
        customerName: name,
        customerPhone: phone,
        customerEmail: email,
        address,
        city,
        shippingZone: zone,
        paymentMethod,
        paymentReference: paymentRef,
        promoCode: appliedPromo?.valid ? appliedPromo.code : undefined,
        notes,
        idempotencyKey: idempotencyKeyRef.current,
        turnstileToken,
        subtotalBDT: totals.subtotalBDT,
        deliveryFeeBDT: totals.deliveryFeeBDT,
        totalBDT: totals.totalBDT,
        items: items.map((i) => ({
          productId: i.productId,
          variantId: i.variantId,
          ...(i.color ? { color: i.color } : {}),
          quantity: i.quantity,
          ...(i.promoPageId ? { promoPageId: i.promoPageId } : {}),
        })),
        products,
        cms,
      });

      if (order.gatewayUrl) {
        onOrderSuccess(order);
        window.location.assign(order.gatewayUrl);
        return;
      }

      void trackStoreEvent({
        eventName: 'Purchase',
        valueBDT: order.totalBDT,
        orderNumber: order.orderNumber,
        contentIds: order.items.map((i) => i.productId),
        contentName: order.items.map((i) => i.titleEn).join(', '),
        userEmail: email,
        userPhone: phone,
        externalId: authUser?.uid,
      });

      setConfirmedOrder(order);
      setAppliedPromo(null);
      setPromoInput('');
      setPromoFeedback(null);
      onOrderSuccess(order);
    } catch (err) {
      setError(parseErrorMessage(err));
    } finally {
      setSubmitting(false);
      setTurnstileToken(undefined);
      setTurnstileResetSignal((n) => n + 1);
    }
  }

  const activeSetting = methods?.[paymentMethod];

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setConfirmedOrder(null);
          onClose();
        }
      }}
      className="dp-overlay-enter print-modal-wrapper fixed inset-0 z-50 flex items-center justify-center bg-dp-ink/75 backdrop-blur-sm p-2 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'checkoutTitle')}
    >
      <div
        className={`dp-modal-enter relative w-full max-w-3xl atelier-glass-modal-dark rounded-xl border border-dp-on-dark/15 p-5 sm:p-8 my-auto max-h-[94vh] overflow-y-auto shadow-2xl ${
          confirmedOrder ? 'print-sheet-reset' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => {
            setConfirmedOrder(null);
            onClose();
          }}
          aria-label="Close checkout"
          className="no-print absolute top-4 right-4 w-10 h-10 rounded-lg border border-dp-on-dark/18 text-dp-on-dark/70 hover:text-dp-on-dark hover:border-dp-accent-dark flex items-center justify-center transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {confirmedOrder ? (
          <div className="space-y-6">
            <div className="flex items-start gap-3.5 pb-5 border-b border-dp-on-dark/12 pr-10">
              <CheckCircle2 className="w-7 h-7 text-dp-accent-dark shrink-0 mt-0.5" />
              <div>
                <div className="text-[11px] uppercase tracking-[0.16em] text-dp-accent-dark font-sans-ui font-semibold">
                  {lang === 'bn' ? cms.brandNameBn : cms.brandNameEn}
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-dp-on-dark mt-0.5">
                  {t(lang, 'orderConfirmedTitle')}
                </h2>
                <p className="text-xs sm:text-sm text-dp-on-dark/70 mt-1">
                  <span className="font-mono-num text-dp-on-dark font-medium">
                    {confirmedOrder.orderNumber}
                  </span>
                  {' · '}
                  {new Date(confirmedOrder.createdAt).toLocaleString()}
                </p>
              </div>
            </div>

            <div className="bg-dp-ink-input p-4 sm:p-5 rounded-lg border border-dp-on-dark/12">
              <OrderStatusTimeline status={confirmedOrder.status} lang={lang} surface="dark" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm bg-dp-ink-input p-5 rounded-lg border border-dp-on-dark/12">
              <div className="space-y-1">
                <p className="text-[11px] uppercase tracking-wider text-dp-on-dark/65">
                  {lang === 'bn' ? 'ক্রেতার তথ্য' : 'Customer & Delivery'}
                </p>
                <p className="font-medium text-dp-on-dark">{confirmedOrder.customerName}</p>
                <p className="font-mono-num text-xs text-dp-on-dark/70">
                  {confirmedOrder.customerPhone}
                </p>
                <p className="text-xs text-dp-on-dark/70 leading-relaxed">
                  {confirmedOrder.address}, {confirmedOrder.city}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-[11px] uppercase tracking-wider text-dp-on-dark/65">
                  {lang === 'bn' ? 'পেমেন্ট ও ভেরিফিকেশন' : 'Payment & Verification'}
                </p>
                <p className="font-medium uppercase text-dp-accent-dark">
                  {confirmedOrder.paymentMethod}
                </p>
                {confirmedOrder.paymentReference && (
                  <p className="font-mono-num text-xs text-dp-on-dark/70">
                    Ref: {confirmedOrder.paymentReference}
                  </p>
                )}
                <p className="text-xs text-dp-on-dark">
                  Order: {confirmedOrder.status} · Payment:{' '}
                  {confirmedOrder.paymentVerificationStatus || 'pending_cod'}
                </p>
              </div>
            </div>

            <div className="border border-dp-on-dark/12 rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-dp-ink-input text-[11px] uppercase tracking-wider text-dp-on-dark/65">
                  <tr>
                    <th className="text-left px-4 py-3">Item</th>
                    <th className="text-right px-4 py-3">Qty</th>
                    <th className="text-right px-4 py-3">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dp-on-dark/10">
                  {confirmedOrder.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="px-4 py-3">
                        <div className="text-dp-on-dark">
                          {lang === 'bn' ? it.titleBn : it.titleEn}
                        </div>
                        <div className="text-xs text-dp-on-dark/65 flex flex-wrap items-center gap-2 mt-0.5">
                          <span>{it.variantLabel}</span>
                          {it.color && (
                            <span className="inline-flex items-center gap-1 text-dp-accent-dark">
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-dp-on-dark/35 inline-block"
                                style={{
                                  backgroundColor: it.colorHex || resolveColorHex(it.color),
                                }}
                              />
                              <span>{lang === 'bn' && it.colorBn ? it.colorBn : it.color}</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num">{it.quantity}</td>
                      <td className="px-4 py-3 text-right font-mono-num">
                        {formatBDT(it.unitPriceBDT * it.quantity, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="bg-dp-ink-input px-4 py-3.5 border-t border-dp-on-dark/12 flex flex-col items-end gap-1 text-sm">
                <div className="text-dp-on-dark/70 text-xs">
                  {t(lang, 'subtotal')}:{' '}
                  <span className="font-mono-num text-dp-on-dark">
                    {formatBDT(confirmedOrder.subtotalBDT, lang)}
                  </span>
                </div>
                {confirmedOrder.discountBDT && confirmedOrder.discountBDT > 0 ? (
                  <div className="text-dp-accent-dark text-xs">
                    {t(lang, 'discount')}{' '}
                    {confirmedOrder.promoCode ? `(${confirmedOrder.promoCode})` : ''}:{' '}
                    <span className="font-mono-num">
                      -{formatBDT(confirmedOrder.discountBDT, lang)}
                    </span>
                  </div>
                ) : null}
                <div className="text-dp-on-dark/70 text-xs">
                  {t(lang, 'deliveryFee')}:{' '}
                  <span className="font-mono-num text-dp-on-dark">
                    {formatBDT(confirmedOrder.deliveryFeeBDT, lang)}
                  </span>
                </div>
                <div className="text-base font-semibold text-dp-accent-dark pt-1">
                  {t(lang, 'total')}:{' '}
                  <span className="font-mono-num">{formatBDT(confirmedOrder.totalBDT, lang)}</span>
                </div>
              </div>
            </div>

            <div className="no-print flex flex-wrap justify-end gap-3">
              <button
                type="button"
                disabled={pdfBusy}
                onClick={() => {
                  setPdfBusy(true);
                  setError('');
                  void downloadOrderInvoicePdf({
                    orderNumber: confirmedOrder.orderNumber,
                    phone: confirmedOrder.customerPhone,
                    mockOrder: confirmedOrder,
                  })
                    .catch((err) => setError(parseErrorMessage(err)))
                    .finally(() => setPdfBusy(false));
                }}
                className="atelier-btn-secondary-dark px-4 py-2.5 text-sm flex items-center gap-2 disabled:opacity-50"
              >
                <Download className="w-4 h-4 text-dp-accent-dark" />
                <span>
                  {pdfBusy
                    ? '...'
                    : lang === 'bn'
                      ? 'PDF ইনভয়েস'
                      : 'Download PDF Invoice'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  document.body.classList.add('printing-checkout-invoice');
                  window.print();
                  window.setTimeout(() => {
                    document.body.classList.remove('printing-checkout-invoice');
                  }, 1500);
                }}
                className="atelier-btn-secondary-dark px-4 py-2.5 text-sm flex items-center gap-2"
              >
                <Printer className="w-4 h-4 text-dp-accent-dark" />
                <span>{t(lang, 'printInvoice')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmedOrder(null);
                  onClose();
                }}
                className="atelier-btn-primary px-5 py-2.5 text-sm"
              >
                {t(lang, 'continueShopping')}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="pr-10 border-b border-dp-on-dark/12 pb-4">
              <div className="text-[11px] uppercase tracking-[0.16em] text-dp-accent-dark font-sans-ui font-semibold">
                {lang === 'bn' ? cms.brandNameBn : cms.brandNameEn}
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-dp-on-dark mt-0.5">
                {t(lang, 'checkoutTitle')}
              </h2>
              <p className="text-xs text-dp-on-dark/70 mt-1">
                {lang === 'bn'
                  ? 'ঢাকায় ২৪–৪৮ ঘণ্টায় ও সারাদেশে ২–৪ দিনে রিটেইল ডেলিভারি'
                  : '24–48h Dhaka retail delivery · 2–4 working days nationwide'}
              </p>
            </div>

            {error && (
              <div className="p-3.5 rounded-lg bg-red-950/60 border border-red-400/35 text-sm text-red-200">
                {error}
              </div>
            )}

            {items.length > 0 && (
              <div className="p-4 rounded-lg bg-dp-ink-input border border-dp-on-dark/12 space-y-2">
                <div className="text-[11px] uppercase tracking-wider text-dp-on-dark/65 flex items-center justify-between">
                  <span>{lang === 'bn' ? 'অর্ডার সামারি' : 'Order Items'}</span>
                  <span className="font-mono-num text-dp-accent-dark">{totals.itemCount}</span>
                </div>
                <div className="divide-y divide-dp-on-dark/10 text-xs">
                  {items.map((it) => (
                    <div
                      key={formatCartItemKey(it.productId, it.variantId, it.color)}
                      className="py-1.5 flex items-center justify-between gap-3"
                    >
                      <span className="text-dp-on-dark/90 truncate flex items-center gap-1.5">
                        <span className="truncate">
                          {lang === 'bn' ? it.titleBn : it.titleEn} (
                          {lang === 'bn' ? it.variantLabelBn : it.variantLabelEn})
                        </span>
                        {it.color && (
                          <span className="inline-flex items-center gap-1 text-dp-accent-dark shrink-0">
                            ·
                            <span
                              className="w-2 h-2 rounded-full border border-dp-on-dark/35 inline-block"
                              style={{
                                backgroundColor: it.colorHex || resolveColorHex(it.color),
                              }}
                            />
                            <span>{lang === 'bn' && it.colorBn ? it.colorBn : it.color}</span>
                          </span>
                        )}
                        <span className="shrink-0">× {it.quantity}</span>
                      </span>
                      <span className="font-mono-num text-dp-accent-dark shrink-0">
                        {formatBDT(it.unitPriceBDT * it.quantity, lang)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <div className="text-xs font-medium text-dp-accent-dark">
                01 · {lang === 'bn' ? 'ডেলিভারি তথ্য' : 'Delivery Details'}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-dp-on-dark/70 mb-1.5" htmlFor="chk-name">
                    {t(lang, 'fullName')}
                  </label>
                  <input
                    id="chk-name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="atelier-input-dark w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-dp-on-dark/70 mb-1.5" htmlFor="chk-phone">
                    {t(lang, 'phone')}
                  </label>
                  <input
                    id="chk-phone"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="atelier-input-dark w-full px-3.5 py-2.5 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs text-dp-on-dark/70 mb-1.5" htmlFor="chk-email">
                    {t(lang, 'emailOptional')}
                  </label>
                  <input
                    id="chk-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="atelier-input-dark w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-dp-on-dark/70 mb-1.5" htmlFor="chk-city">
                    {t(lang, 'city')}
                  </label>
                  <input
                    id="chk-city"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="atelier-input-dark w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs text-dp-on-dark/70 mb-1.5" htmlFor="chk-address">
                    {t(lang, 'address')}
                  </label>
                  <input
                    id="chk-address"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="atelier-input-dark w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-medium text-dp-accent-dark">
                02 · {t(lang, 'shippingZone')}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setZone('dhaka')}
                  className={`p-3.5 rounded-lg border text-left text-sm transition-colors ${
                    zone === 'dhaka'
                      ? 'border-dp-accent-dark bg-dp-accent/15 text-dp-on-dark'
                      : 'border-dp-on-dark/15 bg-dp-ink-input text-dp-on-dark/70 hover:text-dp-on-dark'
                  }`}
                >
                  <div className="font-medium">{t(lang, 'dhakaInside')}</div>
                  <div className="font-mono-num text-xs text-dp-accent-dark mt-0.5">
                    {formatBDT(cms.dhakaDeliveryFee, lang)}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setZone('outside_dhaka')}
                  className={`p-3.5 rounded-lg border text-left text-sm transition-colors ${
                    zone === 'outside_dhaka'
                      ? 'border-dp-accent-dark bg-dp-accent/15 text-dp-on-dark'
                      : 'border-dp-on-dark/15 bg-dp-ink-input text-dp-on-dark/70 hover:text-dp-on-dark'
                  }`}
                >
                  <div className="font-medium">{t(lang, 'dhakaOutside')}</div>
                  <div className="font-mono-num text-xs text-dp-accent-dark mt-0.5">
                    {formatBDT(cms.outsideDhakaDeliveryFee, lang)}
                  </div>
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-medium text-dp-accent-dark">
                03 · {t(lang, 'paymentMethod')}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {availableMethods.map((m) => {
                  const s = methods[m];
                  const isUnconfiguredCard = m === 'card' && !cardGatewayReady;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMethod(m)}
                      className={`p-3 rounded-lg border text-xs font-medium transition-colors ${
                        paymentMethod === m
                          ? 'border-dp-accent-dark bg-dp-accent/16 text-dp-on-dark'
                          : 'border-dp-on-dark/15 bg-dp-ink-input text-dp-on-dark/70 hover:text-dp-on-dark'
                      } ${isUnconfiguredCard ? 'opacity-75' : ''}`}
                    >
                      <div>{lang === 'bn' ? s.displayNameBn : s.displayNameEn}</div>
                      {isUnconfiguredCard && (
                        <div className="text-[10px] text-dp-on-dark/60 mt-0.5">
                          {lang === 'bn' ? 'শীঘ্রই আসছে' : 'Gateway Pending'}
                        </div>
                      )}
                      {m === 'card' && cardGatewayReady && (
                        <div className="text-[10px] text-dp-accent-dark mt-0.5">
                          SSLCommerz ({gatewayHealth?.sandbox ? 'Sandbox' : 'Live'})
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {activeSetting && (
                <div className="p-4 rounded-lg bg-dp-ink-input border border-dp-accent-dark/35 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-dp-on-dark/75">
                    <span>
                      {lang === 'bn' ? activeSetting.instructionsBn : activeSetting.instructionsEn}
                    </span>
                    <span className="font-mono-num text-dp-accent-dark">
                      {paymentMethod === 'card' && cardGatewayReady
                        ? `SSLCOMMERZ ${gatewayHealth?.sandbox ? 'SANDBOX' : 'LIVE'}`
                        : activeSetting.apiConnectionStatus === 'manual_only'
                          ? lang === 'bn'
                            ? 'ম্যানুয়াল ভেরিফিকেশন'
                            : 'Manual Verification'
                          : activeSetting.apiConnectionStatus === 'not_configured'
                            ? lang === 'bn'
                              ? 'API সংযুক্ত নয়'
                              : 'API Not Configured'
                            : activeSetting.environmentMode.toUpperCase()}
                    </span>
                  </div>

                  {paymentMethod === 'card' && !cardGatewayReady && (
                    <p className="text-amber-200 bg-amber-950/50 border border-amber-400/30 rounded-lg p-2.5">
                      {lang === 'bn'
                        ? 'কার্ড পেমেন্ট গেটওয়ে এখনো লাইভ নয়। অর্ডার সম্পন্ন করতে ক্যাশ অন ডেলিভারি বা বিকাশ/নগদ/রকেট নির্বাচন করুন।'
                        : 'Online card gateway is not connected yet. Please choose Cash on Delivery or bKash/Nagad/Rocket to place your order.'}
                    </p>
                  )}
                  {paymentMethod === 'card' && cardGatewayReady && (
                    <p className="text-emerald-200 bg-emerald-950/40 border border-emerald-400/30 rounded-lg p-2.5">
                      {lang === 'bn'
                        ? 'অর্ডার কনফার্ম করলে নিরাপদ SSLCommerz পেমেন্ট গেটওয়েতে নিয়ে যাওয়া হবে।'
                        : 'Confirming your order redirects securely to SSLCommerz to complete card, Visa/Mastercard, or mobile wallet payment.'}
                    </p>
                  )}

                  {(paymentMethod === 'bkash' ||
                    paymentMethod === 'nagad' ||
                    paymentMethod === 'rocket') && (
                    <>
                      <p className="text-dp-on-dark">
                        {paymentMethod.toUpperCase()} Account:{' '}
                        <span className="font-mono-num text-dp-accent-dark font-medium">
                          {activeSetting.accountNumber ||
                            (lang === 'bn'
                              ? 'অ্যাডমিন CMS-এ নম্বর সেট করা হয়নি'
                              : 'Account number not configured in Admin CMS')}
                        </span>
                      </p>
                      <div>
                        <label className="block text-dp-on-dark/70 mb-1" htmlFor="chk-payref">
                          {t(lang, 'paymentRefLabel')}
                        </label>
                        <input
                          id="chk-payref"
                          required
                          value={paymentRef}
                          onChange={(e) => setPaymentRef(e.target.value)}
                          placeholder="e.g. TRX8A412K"
                          className="atelier-input-dark w-full px-3 py-2 text-xs font-mono-num"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Promo Code Section */}
            <div className="space-y-2.5 p-4 rounded-lg bg-dp-ink-input border border-dp-on-dark/12">
              <label
                htmlFor="chk-promo"
                className="flex items-center gap-2 text-xs font-medium text-dp-accent-dark"
              >
                <Tag className="w-3.5 h-3.5" />
                <span>{t(lang, 'promoCodeLabel')}</span>
              </label>
              <div className="flex gap-2">
                <input
                  id="chk-promo"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                  placeholder={t(lang, 'promoCodePlaceholder')}
                  disabled={Boolean(appliedPromo?.valid)}
                  className="atelier-input-dark flex-1 px-3 py-2 text-xs font-mono-num uppercase"
                />
                {appliedPromo?.valid ? (
                  <button
                    type="button"
                    onClick={handleRemovePromo}
                    className="atelier-btn-secondary-dark px-4 py-2 text-xs whitespace-nowrap"
                  >
                    {t(lang, 'removePromo')}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={promoChecking || !promoInput.trim()}
                    onClick={handleApplyPromo}
                    className="atelier-btn-secondary-dark px-4 py-2 text-xs disabled:opacity-40 whitespace-nowrap"
                  >
                    {promoChecking ? '...' : t(lang, 'applyPromo')}
                  </button>
                )}
              </div>
              {promoFeedback && (
                <p className={`text-xs ${promoFeedback.ok ? 'text-dp-accent-dark' : 'text-red-300'}`}>
                  {promoFeedback.text}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs text-dp-on-dark/70 mb-1.5" htmlFor="chk-notes">
                {lang === 'bn' ? 'অতিরিক্ত নির্দেশনা (ঐচ্ছিক)' : 'Delivery Notes (Optional)'}
              </label>
              <input
                id="chk-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="atelier-input-dark w-full px-3.5 py-2.5 text-xs"
              />
            </div>

            <TurnstileWidget
              lang={lang}
              surface="dark"
              disabled={isMockStoreActive()}
              resetSignal={turnstileResetSignal}
              onTokenChange={setTurnstileToken}
            />

            <div className="pt-4 border-t border-dp-on-dark/12 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="text-sm space-y-0.5">
                <div className="text-xs text-dp-on-dark/70">
                  {t(lang, 'subtotal')}:{' '}
                  <span className="font-mono-num text-dp-on-dark">
                    {formatBDT(totals.subtotalBDT, lang)}
                  </span>{' '}
                  {totals.discountBDT > 0 && (
                    <>
                      · {t(lang, 'discount')}:{' '}
                      <span className="font-mono-num text-dp-accent-dark">
                        -{formatBDT(totals.discountBDT, lang)}
                      </span>{' '}
                    </>
                  )}
                  · {t(lang, 'deliveryFee')}:{' '}
                  <span className="font-mono-num text-dp-on-dark">
                    {formatBDT(totals.deliveryFeeBDT, lang)}
                  </span>
                </div>
                <div className="text-lg font-semibold text-dp-accent-dark">
                  {t(lang, 'total')}:{' '}
                  <span className="font-mono-num">{formatBDT(totals.totalBDT, lang)}</span>
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting || items.length === 0}
                className="atelier-btn-primary px-7 py-3.5 text-sm disabled:opacity-50 whitespace-nowrap"
              >
                {submitting
                  ? lang === 'bn'
                    ? 'প্রসেসিং হচ্ছে...'
                    : 'Processing...'
                  : t(lang, 'confirmOrder')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
