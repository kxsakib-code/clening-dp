import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Factory,
  Layers,
  MessageCircle,
  Phone,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { SiteCMSConfig } from '../lib/commerce';
import type { AppLang } from '../lib/i18n';
import { createSupportTicket, isMockStoreActive } from '../lib/supabaseService';
import { MediaImage } from './MediaImage';
import { getTurnstileClientConfig, TurnstileWidget } from './TurnstileWidget';

interface WholesalePageProps {
  lang: AppLang;
  cms: SiteCMSConfig;
  onNavigateShop: () => void;
}

export function WholesalePage({ lang, cms, onNavigateShop }: WholesalePageProps) {
  const [businessName, setBusinessName] = useState('');
  const [contactPhoneOrEmail, setContactPhoneOrEmail] = useState('');
  const [city, setCity] = useState('');
  const [fabricInterest, setFabricInterest] = useState('Georgette & Embroidery');
  const [estimatedSets, setEstimatedSets] = useState('25 - 50 Sets');
  const [notes, setNotes] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | undefined>(undefined);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submittedTicketId, setSubmittedTicketId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const whatsappNumClean = (cms.socialLinks?.whatsappNumber || '').replace(/[^\d]/g, '');
  const whatsappUrl = whatsappNumClean
    ? `https://wa.me/${whatsappNumClean}?text=${encodeURIComponent(
        'Assalamu Alaikum DP Fashion, I would like to inquire about wholesale unstitched three-piece pricing and stock.'
      )}`
    : '';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (businessName.trim().length < 2 || contactPhoneOrEmail.trim().length < 5) {
      setErrorMsg(
        lang === 'bn'
          ? 'অনুগ্রহ করে আপনার নাম/প্রতিষ্ঠানের নাম এবং ফোন বা ইমেইল সঠিকভাবে লিখুন।'
          : 'Please enter your name or boutique name and a valid phone number or email.'
      );
      return;
    }

    const mockActive = isMockStoreActive();
    const { siteKey, missingSiteKeyInProd } = getTurnstileClientConfig();
    if (!mockActive) {
      if (missingSiteKeyInProd) {
        setErrorMsg(
          lang === 'bn'
            ? 'নিরাপত্তা যাচাইকরণ (Turnstile) কনফিগার করা হয়নি।'
            : 'Security verification (Cloudflare Turnstile) is not configured for production.'
        );
        return;
      }
      if (siteKey && !turnstileToken) {
        setErrorMsg(
          lang === 'bn'
            ? 'অনুগ্রহ করে নিচের নিরাপত্তা যাচাইকরণ সম্পন্ন করুন।'
            : 'Please complete the security verification check before submitting.'
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const compiledQuestion = [
        `Wholesale Inquiry (${estimatedSets})`,
        `Fabric Focus: ${fabricInterest}`,
        city.trim() ? `Location: ${city.trim()}` : '',
        notes.trim() ? `Notes: ${notes.trim()}` : '',
      ]
        .filter(Boolean)
        .join(' | ');

      const ticketId = await createSupportTicket({
        source: 'wholesale_inquiry',
        customerName: businessName.trim(),
        customerContact: contactPhoneOrEmail.trim(),
        question: compiledQuestion,
        turnstileToken: turnstileToken || undefined,
      });
      setSubmittedTicketId(ticketId);
      setBusinessName('');
      setContactPhoneOrEmail('');
      setCity('');
      setNotes('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit wholesale inquiry.');
    } finally {
      setSubmitting(false);
      setTurnstileToken(undefined);
      setTurnstileReset((n) => n + 1);
    }
  };

  const capabilities = [
    {
      titleEn: 'Pakistani-Inspired Georgette',
      titleBn: 'পাকিস্তানি-অনুপ্রাণিত জর্জেট',
      detailEn: 'Multi-head resham, zari, and tonal sequin panels on weightless georgette.',
      detailBn: 'নিজস্ব মাল্টি-হেড মেশিনে রেশম, জারি ও সিকুইন কাজের জর্জেট।',
    },
    {
      titleEn: 'Swiss Lawn Collections',
      titleBn: 'সুইস লন কালেকশন',
      detailEn: 'Colorfast digital print lawn and neckline-embroidered 3-piece sets.',
      detailBn: 'রঙ-পাকা ডিজিটাল প্রিন্ট ও নেকলাইন এমব্রয়ডার্ড লন থ্রি-পিস।',
    },
    {
      titleEn: 'Combed Cotton & Chikankari',
      titleBn: 'কম্বড কটন ও চিকনকারি',
      detailEn: 'Pre-shrunk breathable cotton weaves with delicate tonal chikankari.',
      detailBn: 'প্রি-শ্রাঙ্ক কম্বড কটনের ওপর সূক্ষ্ম টোনাল চিকনকারি।',
    },
  ];

  return (
    <div className="bg-dp-paper text-dp-ink">
      {/* Dark Ink Header Section */}
      <section className="bg-dp-ink text-dp-on-dark py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-sans-ui uppercase tracking-[0.22em] text-dp-accent-dark">
              {lang === 'bn' ? 'নিজস্ব কারখানা · হোলসেল ডেক্স' : 'Own Garment Factory · Wholesale Direct'}
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-display font-semibold tracking-tight leading-tight">
              {lang === 'bn'
                ? 'শো-রুম ও পাইকারি ক্রেতাদের জন্য সরাসরি কারখানা থেকে সাপ্লাই'
                : 'Factory-Direct Supply for Showrooms & Boutiques'}
            </h1>
            <p className="text-sm sm:text-base text-dp-on-dark/78 leading-relaxed max-w-xl">
              {lang === 'bn'
                ? 'DP Fashion (New Digital Point)-এর মূল শক্তি আমাদের নিজস্ব গার্মেন্টস ও এমব্রয়ডারি কারখানা। এই ওয়েবসাইটটি খুচরা বিক্রির জন্য হলেও পাইকারি ক্রেতারা সরাসরি আমাদের ফ্যাক্টরি ডেস্কের সাথে যোগাযোগ করতে পারেন।'
                : 'While wholesale distribution powers our Bangladesh garment facility, this website serves retail shoppers only. Boutique owners, regional dealers, and showroom buyers can connect directly with our factory desk below.'}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="atelier-btn-primary px-6 py-3 text-sm inline-flex items-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{lang === 'bn' ? 'হোয়াটসঅ্যাপে যোগাযোগ' : 'WhatsApp Factory Desk'}</span>
                </a>
              )}
              <button
                type="button"
                onClick={onNavigateShop}
                className="atelier-btn-secondary-dark px-6 py-3 text-sm"
              >
                {lang === 'bn' ? 'রিটেল ক্যাটালগ দেখুন' : 'Browse Retail Catalog'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-xl overflow-hidden border border-dp-on-dark/15 aspect-[16/10] bg-dp-ink-input">
              <MediaImage
                src="/src/assets/images/dp_garment_factory_1796980746181.jpg"
                alt="DP Fashion garment manufacturing and embroidery floor in Bangladesh"
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities + Notice + Inquiry Form on Paper Surface */}
      <section className="py-14 sm:py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
        <div className="grid md:grid-cols-3 gap-6">
          {capabilities.map((cap, i) => (
            <div key={cap.titleEn} className="atelier-panel p-6 space-y-3">
              <div className="w-9 h-9 rounded-full bg-dp-ink text-dp-accent-dark flex items-center justify-center">
                {i === 0 ? (
                  <Sparkles className="w-4 h-4" />
                ) : i === 1 ? (
                  <Layers className="w-4 h-4" />
                ) : (
                  <Factory className="w-4 h-4" />
                )}
              </div>
              <h2 className="font-display text-lg font-semibold text-dp-ink">
                {lang === 'bn' ? cap.titleBn : cap.titleEn}
              </h2>
              <p className="text-sm text-dp-ink-soft leading-relaxed">
                {lang === 'bn' ? cap.detailBn : cap.detailEn}
              </p>
            </div>
          ))}
        </div>

        <div className="grid lg:grid-cols-12 gap-8 items-start">
          {/* Left Guidance */}
          <div className="lg:col-span-5 space-y-6">
            <div className="atelier-panel p-6 sm:p-8 space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-sans-ui uppercase tracking-[0.18em] text-dp-accent-deep">
                <ShieldCheck className="w-4 h-4" />
                <span>{lang === 'bn' ? 'রিটেল বনাম হোলসেল' : 'Retail vs Wholesale Policy'}</span>
              </div>
              <h2 className="font-display text-2xl font-semibold text-dp-ink">
                {lang === 'bn' ? 'সরাসরি বিজনেস ইনকোয়ারি' : 'Direct Business Contact Only'}
              </h2>
              <p className="text-sm text-dp-ink-soft leading-relaxed">
                {lang === 'bn'
                  ? 'অনলাইন শপিং কার্ট ও চেকআউট শুধুমাত্র একক খুচরা অর্ডারের জন্য। পাইকারি রেট, কারখানার ন্যূনতম অর্ডার পরিমাণ (MOQ) এবং নতুন ডিজাইনের স্যাম্পল সেট সম্পর্কে জানতে পাশে ফর্মটি পূরণ করুন।'
                  : 'We do not operate a self-serve wholesale portal or bulk cart pricing online. Wholesale buyers receive tailored lot quotes, seasonal lookbooks, and factory sample previews directly from our production manager.'}
              </p>

              <div className="pt-4 border-t border-dp-ink/10 space-y-3 text-sm">
                {cms.pages?.contactPhone && (
                  <div className="flex items-center gap-3 text-dp-ink">
                    <Phone className="w-4 h-4 text-dp-accent-deep" />
                    <span className="font-mono-num">{cms.pages.contactPhone}</span>
                  </div>
                )}
                {cms.pages?.contactAddressEn && (
                  <p className="text-xs text-dp-ink-soft">
                    {lang === 'bn' ? cms.pages.contactAddressBn : cms.pages.contactAddressEn}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Right Form */}
          <div className="lg:col-span-7 atelier-panel p-6 sm:p-8">
            <h2 className="font-display text-2xl font-semibold text-dp-ink">
              {lang === 'bn' ? 'হোলসেল ইনকোয়ারি ফর্ম' : 'Submit Wholesale Inquiry'}
            </h2>
            <p className="text-sm text-dp-ink-soft mt-1 mb-6">
              {lang === 'bn'
                ? 'আমাদের প্রোডাকশন টিম ২৪ কর্মঘণ্টার মধ্যে আপনার সাথে যোগাযোগ করবে।'
                : 'Our factory sales coordinator will follow up within 1 business day.'}
            </p>

            {submittedTicketId ? (
              <div className="p-6 rounded-lg bg-dp-paper-muted border border-dp-accent/40 space-y-3">
                <div className="flex items-center gap-2 text-dp-ink font-semibold">
                  <CheckCircle2 className="w-5 h-5 text-dp-accent-deep" />
                  <span>
                    {lang === 'bn' ? 'আপনার হোলসেল অনুসন্ধান গৃহীত হয়েছে' : 'Wholesale Inquiry Received'}
                  </span>
                </div>
                <p className="text-sm text-dp-ink-soft">
                  {lang === 'bn' ? 'রেফারেন্স নম্বর:' : 'Reference ID:'}{' '}
                  <span className="font-mono-num font-semibold text-dp-ink">{submittedTicketId}</span>
                </p>
                <button
                  type="button"
                  onClick={() => setSubmittedTicketId(null)}
                  className="atelier-btn-secondary px-4 py-2 text-xs"
                >
                  {lang === 'bn' ? 'আরেকটি ইনকোয়ারি পাঠান' : 'Send Another Inquiry'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-sans-ui font-semibold uppercase tracking-wider text-dp-ink-soft mb-1.5">
                      {lang === 'bn' ? 'শো-রুম / ক্রেতার নাম *' : 'Boutique / Buyer Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder={lang === 'bn' ? 'উদা: আরিফিন টেক্সটাইল' : 'e.g. Arefin Textiles'}
                      className="atelier-input text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-sans-ui font-semibold uppercase tracking-wider text-dp-ink-soft mb-1.5">
                      {lang === 'bn' ? 'ফোন / হোয়াটসঅ্যাপ *' : 'Phone / WhatsApp *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={contactPhoneOrEmail}
                      onChange={(e) => setContactPhoneOrEmail(e.target.value)}
                      placeholder="017XXXXXXXX"
                      className="atelier-input text-sm"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-sans-ui font-semibold uppercase tracking-wider text-dp-ink-soft mb-1.5">
                      {lang === 'bn' ? 'শহর / জেলা' : 'City / District'}
                    </label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Dhaka / Narayanganj"
                      className="atelier-input text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-sans-ui font-semibold uppercase tracking-wider text-dp-ink-soft mb-1.5">
                      {lang === 'bn' ? 'পছন্দের ফ্যাব্রিক' : 'Primary Fabric'}
                    </label>
                    <select
                      value={fabricInterest}
                      onChange={(e) => setFabricInterest(e.target.value)}
                      className="atelier-input text-sm"
                    >
                      <option value="Georgette & Embroidery">Georgette & Embroidery</option>
                      <option value="Swiss Lawn (Printed / Embroidered)">Swiss Lawn</option>
                      <option value="Combed Cotton & Chikankari">Cotton & Chikankari</option>
                      <option value="Mixed Three-Piece Assortment">Mixed 3-Piece Assortment</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-sans-ui font-semibold uppercase tracking-wider text-dp-ink-soft mb-1.5">
                      {lang === 'bn' ? 'সম্ভাব্য পরিমাণ' : 'Estimated Quantity'}
                    </label>
                    <select
                      value={estimatedSets}
                      onChange={(e) => setEstimatedSets(e.target.value)}
                      className="atelier-input text-sm"
                    >
                      <option value="15 - 25 Sets">15 – 25 Sets</option>
                      <option value="25 - 50 Sets">25 – 50 Sets</option>
                      <option value="50 - 150 Sets">50 – 150 Sets</option>
                      <option value="150+ Sets (Distributor)">150+ Sets (Distributor)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-sans-ui font-semibold uppercase tracking-wider text-dp-ink-soft mb-1.5">
                    {lang === 'bn' ? 'বিস্তারিত বার্তা' : 'Requirements / Notes'}
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'আপনার শো-রুম লোকেশন ও প্রয়োজনীয় ডিজাইনের ধরন লিখুন...'
                        : 'Share preferred fabrics, embroidery styles, or delivery timeline...'
                    }
                    className="atelier-input text-sm"
                  />
                </div>

                <TurnstileWidget
                  lang={lang}
                  surface="ivory"
                  disabled={isMockStoreActive()}
                  resetSignal={turnstileReset}
                  onTokenChange={setTurnstileToken}
                />

                {errorMsg && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="atelier-btn-primary px-7 py-3 text-sm inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {submitting
                      ? lang === 'bn'
                        ? 'পাঠানো হচ্ছে...'
                        : 'Submitting...'
                      : lang === 'bn'
                        ? 'হোলসেল ইনকোয়ারি পাঠান'
                        : 'Send Wholesale Inquiry'}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
