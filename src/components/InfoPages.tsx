import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  Mail,
  MapPin,
  PackageCheck,
  Phone,
  RotateCcw,
  Search,
  Truck,
} from 'lucide-react';
import {
  formatBDT,
  resolveColorHex,
  type Language,
  type OrderTrackingSummary,
  type Product,
  type PromoPage,
  type SiteCMSConfig,
} from '../lib/commerce';
import {
  createSupportTicket,
  downloadOrderInvoicePdf,
  isMockStoreActive,
  trackOrderByNumber,
} from '../lib/supabaseService';
import { t } from '../lib/i18n';
import { trackStoreEvent } from '../lib/metaTracking';
import { MediaImage } from './MediaImage';
import { SectionReveal } from './MotionPrimitives';
import { OrderStatusTimeline } from './OrderStatusTimeline';
import { getTurnstileClientConfig, TurnstileWidget } from './TurnstileWidget';

interface PromoLandingViewProps {
  promoPages: PromoPage[];
  products: Product[];
  lang: Language;
  onOrderPromoProduct: (product: Product, promoPageId?: string) => void;
}

export function PromoLandingView({
  promoPages,
  products,
  lang,
  onOrderPromoProduct,
}: PromoLandingViewProps) {
  if (promoPages.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-24 text-center space-y-3">
        <div className="text-[11px] uppercase tracking-[0.22em] text-dp-accent-deep font-sans-ui font-semibold">
          {lang === 'bn' ? 'প্রমোশনাল কালেকশন' : 'Curated Campaigns'}
        </div>
        <p className="text-sm text-dp-ink-soft">
          {lang === 'bn'
            ? 'বর্তমানে কোনো সক্রিয় প্রমোশনাল ক্যাম্পেইন নেই।'
            : 'No active promotional landing pages published right now.'}
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-14 space-y-12">
      <SectionReveal className="space-y-3 border-b border-dp-ink/12 pb-6">
        <div className="text-[11px] uppercase tracking-[0.22em] text-dp-accent-deep font-sans-ui font-semibold">
          {lang === 'bn' ? 'বিশেষ রিটেইল অফার' : 'Seasonal Spotlight'}
        </div>
        <h1 className="font-display text-3xl md:text-5xl font-semibold text-dp-ink leading-tight">
          {t(lang, 'navPromo')}
        </h1>
      </SectionReveal>

      <div className="space-y-12">
        {promoPages.map((promo) => {
          const linkedProduct = products.find((p) => p.id === promo.productId) || products[0];
          const benefits = lang === 'bn' ? promo.benefitsBn : promo.benefitsEn;
          const discountPercent =
            linkedProduct && linkedProduct.priceBDT > promo.offerPriceBDT
              ? Math.round(
                  ((linkedProduct.priceBDT - promo.offerPriceBDT) / linkedProduct.priceBDT) * 100
                )
              : 0;

          return (
            <SectionReveal key={promo.id}>
              <section className="grid grid-cols-1 lg:grid-cols-12 items-stretch atelier-panel overflow-hidden atelier-card-shadow">
                <div className="lg:col-span-6 relative">
                  <MediaImage
                    src={promo.heroImageUrl}
                    alt={lang === 'bn' ? promo.titleBn : promo.titleEn}
                    aspectClass="aspect-[4/3] lg:h-full"
                    surface="ivory"
                    zoomOnHover
                  />
                </div>
                <div className="lg:col-span-6 p-7 sm:p-10 lg:p-12 flex flex-col justify-between gap-8">
                  <div className="space-y-5">
                    <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.2em] text-dp-accent-deep font-sans-ui font-semibold">
                      <span>{lang === 'bn' ? promo.eyebrowBn : promo.eyebrowEn}</span>
                      <span className="h-px w-8 bg-dp-accent" aria-hidden="true" />
                    </div>

                    <h2 className="font-display text-3xl md:text-4xl font-semibold text-dp-ink leading-[1.15]">
                      {lang === 'bn' ? promo.titleBn : promo.titleEn}
                    </h2>

                    <p className="text-sm text-dp-ink-soft leading-relaxed">
                      {lang === 'bn' ? promo.subtitleBn : promo.subtitleEn}
                    </p>

                    <div className="flex flex-wrap items-baseline gap-3 pt-1">
                      <span className="font-mono-num text-2xl sm:text-3xl font-semibold text-dp-ink">
                        {formatBDT(promo.offerPriceBDT, lang)}
                      </span>
                      {linkedProduct && linkedProduct.priceBDT > promo.offerPriceBDT && (
                        <>
                          <span className="font-mono-num text-sm text-dp-ink-soft line-through">
                            {formatBDT(linkedProduct.priceBDT, lang)}
                          </span>
                          {discountPercent > 0 && (
                            <span className="font-mono-num text-xs font-semibold text-dp-accent-deep">
                              -{discountPercent}%
                            </span>
                          )}
                        </>
                      )}
                    </div>

                    {benefits.length > 0 && (
                      <ul className="space-y-3 pt-2 border-t border-dp-ink/10">
                        {benefits.map((b, i) => (
                          <li key={i} className="flex items-start gap-3 text-sm text-dp-ink">
                            <Check className="w-4 h-4 text-dp-accent-deep shrink-0 mt-0.5" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {linkedProduct && (
                    <div className="pt-5 border-t border-dp-ink/10 flex flex-wrap items-center justify-between gap-4">
                      <div className="text-xs text-dp-ink-soft max-w-xs">
                        {lang === 'bn' ? promo.promoVideoCaptionBn : promo.promoVideoCaptionEn}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onOrderPromoProduct(
                            {
                              ...linkedProduct,
                              priceBDT: promo.offerPriceBDT,
                            },
                            promo.id
                          )
                        }
                        className="atelier-btn-primary px-7 py-3 text-sm whitespace-nowrap"
                      >
                        {t(lang, 'buyNow')}
                      </button>
                    </div>
                  )}
                </div>
              </section>
            </SectionReveal>
          );
        })}
      </div>
    </div>
  );
}

interface StaticInfoPagesProps {
  section:
    | 'about'
    | 'faq'
    | 'contact'
    | 'privacy'
    | 'terms'
    | 'track'
    | 'shipping'
    | 'returns';
  cms: SiteCMSConfig;
  lang: Language;
  customerUid?: string | null;
}

export function StaticInfoPages({ section, cms, lang, customerUid }: StaticInfoPagesProps) {
  const [openFaq, setOpenFaq] = useState<string | null>(cms.pages.faqItems[0]?.id || null);
  const [orderLookup, setOrderLookup] = useState('');
  const [phoneLookup, setPhoneLookup] = useState('');
  const [foundOrder, setFoundOrder] = useState<OrderTrackingSummary | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [paymentRedirectState, setPaymentRedirectState] = useState<string | null>(null);
  const [pdfDownloading, setPdfDownloading] = useState(false);

  const [contactName, setContactName] = useState('');
  const [contactChannel, setContactChannel] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSending, setContactSending] = useState(false);
  const [contactTicketId, setContactTicketId] = useState('');
  const [contactError, setContactError] = useState('');
  const [contactTurnstileToken, setContactTurnstileToken] = useState<string | undefined>(undefined);
  const [contactTurnstileReset, setContactTurnstileReset] = useState(0);

  useEffect(() => {
    if (section !== 'track' || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const qOrder = params.get('order');
    const qPayment = params.get('payment');
    if (qOrder) {
      setOrderLookup(qOrder.trim().toUpperCase());
    }
    if (qPayment) {
      setPaymentRedirectState(qPayment.trim().toLowerCase());
    }
  }, [section]);

  async function handleTrackOrder(e: FormEvent) {
    e.preventDefault();
    setLookupError('');
    setFoundOrder(null);
    const trimmedOrder = orderLookup.trim();
    const trimmedPhone = phoneLookup.trim();
    if (!trimmedOrder || !trimmedPhone) {
      setLookupError(
        lang === 'bn'
          ? 'অর্ডার নম্বর এবং অর্ডারের সময় দেওয়া ফোন নম্বর উভয়ই লিখুন।'
          : 'Please enter both your order number and the phone number used at checkout.'
      );
      return;
    }
    setLookupBusy(true);
    try {
      const summary = await trackOrderByNumber(trimmedOrder, trimmedPhone);
      if (!summary) {
        setLookupError(
          lang === 'bn'
            ? 'অর্ডার নম্বর বা ফোন নম্বর মিলেনি (ফরম্যাট: DP-2026-10421 এবং অর্ডার ফোন নম্বর)।'
            : 'Order not found or phone number did not match (format: DP-2026-10421 or FC-2026-10421).'
        );
      } else {
        setFoundOrder(summary);
      }
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Unable to look up order.');
    } finally {
      setLookupBusy(false);
    }
  }

  async function handleContactSubmit(e: FormEvent) {
    e.preventDefault();
    setContactError('');
    setContactTicketId('');

    const mockActive = isMockStoreActive();
    const { siteKey, missingSiteKeyInProd } = getTurnstileClientConfig();
    if (!mockActive) {
      if (missingSiteKeyInProd) {
        setContactError(
          lang === 'bn'
            ? 'নিরাপত্তা যাচাইকরণ (Turnstile) কনফিগার করা হয়নি।'
            : 'Security verification (Cloudflare Turnstile) is not configured for production.'
        );
        return;
      }
      if (siteKey && !contactTurnstileToken) {
        setContactError(
          lang === 'bn'
            ? 'অনুগ্রহ করে নিচের নিরাপত্তা যাচাইকরণ সম্পন্ন করুন।'
            : 'Please complete the security verification check before submitting.'
        );
        return;
      }
    }

    setContactSending(true);
    try {
      const ticketId = await createSupportTicket({
        source: 'contact_form',
        customerUid: customerUid || null,
        customerName: contactName,
        customerContact: contactChannel,
        question: contactMessage,
        turnstileToken: contactTurnstileToken,
      });
      void trackStoreEvent({
        eventName: 'Lead',
        contentName: 'contact_form_inquiry',
        externalId: customerUid || undefined,
      });
      setContactTicketId(ticketId);
      setContactName('');
      setContactChannel('');
      setContactMessage('');
    } catch (err) {
      setContactError(err instanceof Error ? err.message : 'Could not submit inquiry');
    } finally {
      setContactSending(false);
      setContactTurnstileToken(undefined);
      setContactTurnstileReset((n) => n + 1);
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-6 py-14 space-y-10">
      {section === 'about' && (
        <SectionReveal>
          <section className="space-y-8">
            <div className="space-y-3 border-b border-dp-ink/12 pb-6">
              <div className="text-[11px] uppercase tracking-[0.22em] text-dp-accent-deep font-sans-ui font-semibold">
                {lang === 'bn' ? 'আমাদের ফ্যাক্টরি ও ব্র্যান্ড' : 'The House of DP Fashion'}
              </div>
              <h1 className="font-display text-3xl md:text-5xl font-semibold text-dp-ink">
                {cms.brandNameEn}
              </h1>
            </div>

            <div className="atelier-panel p-7 sm:p-9 space-y-6">
              <p className="text-base text-dp-ink/90 leading-relaxed whitespace-pre-line">
                {lang === 'bn' ? cms.pages.aboutBn : cms.pages.aboutEn}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 border-t border-dp-ink/10">
                <div className="space-y-1.5">
                  <div className="text-[11px] uppercase tracking-wider text-dp-ink-soft">
                    {lang === 'bn' ? 'ফ্যাক্টরি ও স্টুডিও' : 'Factory & Studio'}
                  </div>
                  <div className="text-sm text-dp-ink leading-relaxed">
                    {lang === 'bn' ? cms.pages.contactAddressBn : cms.pages.contactAddressEn}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] uppercase tracking-wider text-dp-ink-soft">
                    {lang === 'bn' ? 'হটলাইন' : 'Hotline'}
                  </div>
                  <div className="font-mono-num text-sm text-dp-accent-deep font-semibold">
                    {cms.pages.contactPhone ||
                      (lang === 'bn' ? 'CMS-এ নির্ধারিত হবে' : 'Configured via Admin CMS')}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] uppercase tracking-wider text-dp-ink-soft">
                    {lang === 'bn' ? 'ইমেইল' : 'Email'}
                  </div>
                  <div className="text-sm text-dp-ink">
                    {cms.pages.contactEmail ||
                      (lang === 'bn' ? 'CMS-এ নির্ধারিত হবে' : 'Configured via Admin CMS')}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </SectionReveal>
      )}

      {section === 'faq' && (
        <SectionReveal>
          <section className="space-y-8">
            <div className="space-y-3 border-b border-dp-ink/12 pb-6">
              <div className="text-[11px] uppercase tracking-[0.22em] text-dp-accent-deep font-sans-ui font-semibold">
                {lang === 'bn' ? 'ক্রেতাদের সাধারণ জিজ্ঞাসা' : 'Client Care'}
              </div>
              <h1 className="font-display text-3xl md:text-4xl font-semibold text-dp-ink">
                {t(lang, 'faqTitle')}
              </h1>
            </div>

            <div className="atelier-panel px-6 divide-y divide-dp-ink/10">
              {cms.pages.faqItems.map((item) => {
                const isOpen = openFaq === item.id;
                return (
                  <div key={item.id} className="py-5">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : item.id)}
                      className="w-full flex items-center justify-between text-left gap-4 text-base font-medium text-dp-ink hover:text-dp-accent-deep transition-colors"
                    >
                      <span>{lang === 'bn' ? item.questionBn : item.questionEn}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-dp-accent-deep transition-transform duration-200 shrink-0 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="pt-3 pr-6">
                        <p className="text-sm text-dp-ink-soft leading-relaxed">
                          {lang === 'bn' ? item.answerBn : item.answerEn}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </SectionReveal>
      )}

      {section === 'contact' && (
        <SectionReveal>
          <section className="space-y-8">
            <div className="space-y-3 border-b border-dp-ink/12 pb-6">
              <div className="text-[11px] uppercase tracking-[0.22em] text-dp-accent-deep font-sans-ui font-semibold">
                {lang === 'bn' ? 'যোগাযোগ ও সহায়তা' : 'DP Fashion Desk'}
              </div>
              <h1 className="font-display text-3xl md:text-4xl font-semibold text-dp-ink">
                {t(lang, 'contactTitle')}
              </h1>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
              <div className="md:col-span-5 space-y-6">
                <p className="text-sm text-dp-ink-soft leading-relaxed">
                  {lang === 'bn'
                    ? 'রিটেইল অর্ডার সহায়তা, ফ্যাব্রিক ও কারুকাজ সংক্রান্ত তথ্য বা ডেলিভারি আপডেটের জন্য সরাসরি আমাদের বার্তা পাঠান।'
                    : 'Reach our support desk for retail order help, fabric details, or delivery guidance.'}
                </p>
                <div className="space-y-4 text-sm pt-2">
                  {cms.pages.contactPhone && (
                    <div className="flex items-center gap-3 text-dp-ink">
                      <div className="w-9 h-9 rounded-lg bg-dp-paper-muted border border-dp-ink/12 flex items-center justify-center shrink-0">
                        <Phone className="w-4 h-4 text-dp-accent-deep" />
                      </div>
                      <span className="font-mono-num">{cms.pages.contactPhone}</span>
                    </div>
                  )}
                  {cms.pages.contactEmail && (
                    <div className="flex items-center gap-3 text-dp-ink">
                      <div className="w-9 h-9 rounded-lg bg-dp-paper-muted border border-dp-ink/12 flex items-center justify-center shrink-0">
                        <Mail className="w-4 h-4 text-dp-accent-deep" />
                      </div>
                      <span>{cms.pages.contactEmail}</span>
                    </div>
                  )}
                  <div className="flex items-start gap-3 text-dp-ink">
                    <div className="w-9 h-9 rounded-lg bg-dp-paper-muted border border-dp-ink/12 flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4 text-dp-accent-deep" />
                    </div>
                    <span className="pt-1.5 text-sm leading-relaxed">
                      {lang === 'bn' ? cms.pages.contactAddressBn : cms.pages.contactAddressEn}
                    </span>
                  </div>
                </div>
              </div>

              <form
                onSubmit={handleContactSubmit}
                className="md:col-span-7 atelier-panel p-6 sm:p-7 space-y-4 atelier-card-shadow"
              >
                {contactTicketId && (
                  <div className="p-3.5 rounded-lg bg-dp-accent/15 border border-dp-accent/50 text-xs text-dp-ink">
                    {lang === 'bn'
                      ? `আপনার সাপোর্ট টিকিট (${contactTicketId}) সংরক্ষিত হয়েছে। শীঘ্রই আমাদের টিম যোগাযোগ করবে।`
                      : `Support ticket ${contactTicketId} received. Our team will respond shortly.`}
                  </div>
                )}
                {contactError && (
                  <div className="p-3.5 rounded-lg bg-red-50 border border-red-300 text-xs text-red-800">
                    {contactError}
                  </div>
                )}
                <div>
                  <label className="block text-xs text-dp-ink-soft mb-1.5" htmlFor="cnt-name">
                    {t(lang, 'fullName')}
                  </label>
                  <input
                    id="cnt-name"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="atelier-input"
                  />
                </div>
                <div>
                  <label className="block text-xs text-dp-ink-soft mb-1.5" htmlFor="cnt-contact">
                    {lang === 'bn' ? 'ফোন বা ইমেইল' : 'Phone or Email'}
                  </label>
                  <input
                    id="cnt-contact"
                    required
                    value={contactChannel}
                    onChange={(e) => setContactChannel(e.target.value)}
                    className="atelier-input"
                  />
                </div>
                <div>
                  <label className="block text-xs text-dp-ink-soft mb-1.5" htmlFor="cnt-msg">
                    {lang === 'bn' ? 'বার্তা' : 'Message'}
                  </label>
                  <textarea
                    id="cnt-msg"
                    rows={4}
                    required
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    className="atelier-input"
                  />
                </div>
                <TurnstileWidget
                  lang={lang}
                  surface="ivory"
                  disabled={isMockStoreActive()}
                  resetSignal={contactTurnstileReset}
                  onTokenChange={setContactTurnstileToken}
                />
                <button
                  type="submit"
                  disabled={contactSending}
                  className="atelier-btn-primary px-6 py-3 text-sm disabled:opacity-50"
                >
                  {contactSending ? '...' : t(lang, 'send')}
                </button>
              </form>
            </div>
          </section>
        </SectionReveal>
      )}

      {section === 'track' && (
        <SectionReveal>
          <section className="space-y-8">
            <div className="space-y-3 border-b border-dp-ink/12 pb-6">
              <div className="text-[11px] uppercase tracking-[0.22em] text-dp-accent-deep font-sans-ui font-semibold">
                {lang === 'bn' ? 'অর্ডার স্ট্যাটাস' : 'Order Status'}
              </div>
              <h1 className="font-display text-3xl md:text-4xl font-semibold text-dp-ink">
                {lang === 'bn' ? 'অর্ডার ট্র্যাকিং' : 'Track Your Order'}
              </h1>
              <p className="text-sm text-dp-ink-soft">
                {lang === 'bn'
                  ? 'নিরাপত্তার জন্য আপনার অর্ডার নম্বর এবং চেকআউটে দেওয়া ফোন নম্বর লিখুন।'
                  : 'Enter your order reference number (e.g. DP-2026-10421 or FC-2026-10421) and checkout phone number to verify and view live progress.'}
              </p>
            </div>

            {paymentRedirectState && (
              <div
                className={`p-4 rounded-lg border text-xs leading-relaxed ${
                  paymentRedirectState === 'success'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}
              >
                {paymentRedirectState === 'success'
                  ? lang === 'bn'
                    ? 'SSLCommerz পেমেন্ট যাচাই সম্পন্ন হয়েছে এবং অর্ডারটি কনফার্ম করা হয়েছে। ইনভয়েস PDF ডাউনলোড ও লাইভ আপডেট দেখতে চেকআউট ফোন নম্বর দিন।'
                    : 'Your SSLCommerz payment has been verified and confirmed. Enter your checkout phone number below to view status and download your PDF invoice.'
                  : paymentRedirectState === 'cancelled'
                    ? lang === 'bn'
                      ? 'অনলাইন পেমেন্ট বাতিল করা হয়েছে। অনুগ্রহ করে অর্ডার স্ট্যাটাস যাচাই করুন অথবা ক্যাশ অন ডেলিভারিতে পুনরায় অর্ডার করুন।'
                      : 'The online payment session was cancelled. Check your order status below or place a new order.'
                    : lang === 'bn'
                      ? 'অনলাইন পেমেন্ট যাচাই সম্পন্ন হয়নি। নিচের অর্ডার নম্বর দিয়ে বর্তমান অবস্থা দেখুন।'
                      : 'The online payment could not be completed or verified. Verify your order status below.'}
              </div>
            )}

            <form onSubmit={handleTrackOrder} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <input
                value={orderLookup}
                onChange={(e) => setOrderLookup(e.target.value)}
                placeholder="e.g. DP-2026-10421"
                aria-label="Order Number"
                required
                className="atelier-input sm:col-span-5 font-mono-num"
              />
              <input
                value={phoneLookup}
                onChange={(e) => setPhoneLookup(e.target.value)}
                placeholder={lang === 'bn' ? 'অর্ডারের ফোন (যেমন 01711000111)' : 'Order Phone (e.g. 01711000111)'}
                aria-label="Checkout Phone Number"
                required
                className="atelier-input sm:col-span-4 font-mono-num"
              />
              <button
                type="submit"
                disabled={lookupBusy}
                className="atelier-btn-primary sm:col-span-3 px-6 py-3 text-sm flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
              >
                <Search className="w-4 h-4" />
                <span>{lookupBusy ? '...' : lang === 'bn' ? 'যাচাই ও খুঁজুন' : 'Verify & Lookup'}</span>
              </button>
            </form>

            {lookupError && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-300 text-xs text-red-800">
                {lookupError}
              </div>
            )}

            {foundOrder && (
              <div className="atelier-panel p-6 sm:p-7 space-y-6 text-sm atelier-card-shadow">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-dp-ink/10">
                  <div className="flex items-center gap-3">
                    <PackageCheck className="w-5 h-5 text-dp-accent-deep" />
                    <span className="font-mono-num text-lg font-semibold text-dp-ink">
                      {foundOrder.orderNumber}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="text-xs font-mono-num uppercase tracking-wider text-dp-ink border border-dp-ink/15 px-3 py-1.5 rounded-md bg-dp-paper-muted">
                      {foundOrder.status} · {foundOrder.paymentMethod}
                    </div>
                    <button
                      type="button"
                      disabled={pdfDownloading}
                      onClick={() => {
                        setPdfDownloading(true);
                        setLookupError('');
                        void downloadOrderInvoicePdf({
                          orderNumber: foundOrder.orderNumber,
                          phone: phoneLookup.trim(),
                        })
                          .catch((err) =>
                            setLookupError(
                              err instanceof Error ? err.message : 'Unable to download PDF invoice.'
                            )
                          )
                          .finally(() => setPdfDownloading(false));
                      }}
                      className="atelier-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5 text-dp-accent-deep" />
                      <span>
                        {pdfDownloading
                          ? '...'
                          : lang === 'bn'
                            ? 'PDF ইনভয়েস'
                            : 'PDF Invoice'}
                      </span>
                    </button>
                  </div>
                </div>

                <OrderStatusTimeline status={foundOrder.status} lang={lang} surface="ivory" />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-dp-ink-soft pt-2">
                  <div>
                    {lang === 'bn' ? 'শহর' : 'City'}:{' '}
                    <span className="text-dp-ink font-medium">{foundOrder.city}</span>
                  </div>
                  <div>
                    {lang === 'bn' ? 'আইটেম সংখ্যা' : 'Items'}:{' '}
                    <span className="font-mono-num text-dp-ink font-medium">
                      {foundOrder.itemCount}
                    </span>
                  </div>
                  <div>
                    {lang === 'bn' ? 'পেমেন্ট অবস্থা' : 'Payment'}:{' '}
                    <span className="text-dp-ink font-medium">
                      {foundOrder.paymentVerificationStatus}
                    </span>
                  </div>
                </div>

                {foundOrder.items && foundOrder.items.length > 0 && (
                  <div className="pt-3 border-t border-dp-ink/10 space-y-2 text-xs">
                    <div className="text-[11px] uppercase tracking-wider text-dp-ink-soft font-semibold">
                      {lang === 'bn' ? 'অর্ডারকৃত পণ্যসমূহ' : 'Ordered Items'}
                    </div>
                    <div className="space-y-1.5">
                      {foundOrder.items.map((it, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center justify-between gap-2 text-dp-ink"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">
                              {lang === 'bn' ? it.titleBn || it.titleEn : it.titleEn || it.titleBn}
                            </span>
                            <span className="text-dp-ink-soft">({it.variantLabel})</span>
                            {it.color && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-dp-paper-muted border border-dp-ink/10 text-dp-ink">
                                <span
                                  className="w-2.5 h-2.5 rounded-full border border-dp-ink/20 inline-block"
                                  style={{
                                    backgroundColor: it.colorHex || resolveColorHex(it.color),
                                  }}
                                />
                                <span>{it.color}</span>
                              </span>
                            )}
                          </div>
                          <span className="font-mono-num text-dp-ink-soft">× {it.quantity}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-dp-ink/10 text-xs text-dp-ink-soft">
                  <span>
                    {t(lang, 'subtotal')}:{' '}
                    <span className="font-mono-num text-dp-ink">
                      {formatBDT(foundOrder.subtotalBDT, lang)}
                    </span>{' '}
                    {foundOrder.discountBDT && foundOrder.discountBDT > 0 ? (
                      <>
                        · {t(lang, 'discount')}:{' '}
                        <span className="font-mono-num text-dp-accent-deep">
                          -{formatBDT(foundOrder.discountBDT, lang)}
                        </span>{' '}
                      </>
                    ) : null}
                    · {t(lang, 'deliveryFee')}:{' '}
                    <span className="font-mono-num text-dp-ink">
                      {formatBDT(foundOrder.deliveryFeeBDT, lang)}
                    </span>
                  </span>
                  <span className="font-mono-num text-base font-semibold text-dp-ink">
                    {t(lang, 'total')}: {formatBDT(foundOrder.totalBDT, lang)}
                  </span>
                </div>
              </div>
            )}
          </section>
        </SectionReveal>
      )}

      {(section === 'privacy' ||
        section === 'terms' ||
        section === 'shipping' ||
        section === 'returns') && (
        <SectionReveal>
          <section className="space-y-6 max-w-3xl">
            <div className="space-y-3 border-b border-dp-ink/12 pb-6">
              <div className="text-[11px] uppercase tracking-[0.22em] text-dp-accent-deep font-sans-ui font-semibold flex items-center gap-2">
                {section === 'shipping' && <Truck className="w-3.5 h-3.5" />}
                {section === 'returns' && <RotateCcw className="w-3.5 h-3.5" />}
                <span>{lang === 'bn' ? 'নীতিমালা' : 'House Policies'}</span>
              </div>
              <h1 className="font-display text-3xl md:text-4xl font-semibold text-dp-ink">
                {section === 'privacy'
                  ? t(lang, 'privacyTitle')
                  : section === 'terms'
                    ? t(lang, 'termsTitle')
                    : section === 'shipping'
                      ? t(lang, 'shippingTitle')
                      : t(lang, 'returnsTitle')}
              </h1>
            </div>
            <div className="atelier-panel p-7 sm:p-8">
              <p className="text-sm text-dp-ink/90 leading-relaxed whitespace-pre-line">
                {section === 'privacy'
                  ? lang === 'bn'
                    ? cms.pages.privacyBn
                    : cms.pages.privacyEn
                  : section === 'terms'
                    ? lang === 'bn'
                      ? cms.pages.termsBn
                      : cms.pages.termsEn
                    : section === 'shipping'
                      ? lang === 'bn'
                        ? cms.pages.shippingPolicyBn
                        : cms.pages.shippingPolicyEn
                      : lang === 'bn'
                        ? cms.pages.returnsPolicyBn
                        : cms.pages.returnsPolicyEn}
              </p>
            </div>
          </section>
        </SectionReveal>
      )}
    </div>
  );
}
