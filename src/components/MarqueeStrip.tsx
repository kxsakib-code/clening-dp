import type { AppLang } from '../lib/i18n';

interface MarqueeStripProps {
  lang: AppLang;
}

const ITEMS_EN = [
  'Pakistani-Inspired Unstitched Three Piece',
  'Georgette Embroidery',
  'Digital Printed Swiss Lawn',
  'Combed Cotton Chikankari',
  'Own Garment Factory in Bangladesh',
  'Fixed Retail Pricing',
  'Wholesale Inquiries Direct',
  'Quality Checked Before Dispatch',
];

const ITEMS_BN = [
  'পাকিস্তানি অনুপ্রাণিত আনস্টিচড থ্রি-পিস',
  'জর্জেট এমব্রয়ডারি',
  'ডিজিটাল প্রিন্টেড সুইস লন',
  'কম্বড কটন চিকনকারি',
  'বাংলাদেশে নিজস্ব গার্মেন্টস কারখানা',
  'ফিক্সড ফ্যাক্টরি রিটেল মূল্য',
  'পাইকারি অনুসন্ধানের সরাসরি ব্যবস্থা',
  'ডিসপ্যাচের আগে শতভাগ মান যাচাই',
];

export function MarqueeStrip({ lang }: MarqueeStripProps) {
  const items = lang === 'bn' ? ITEMS_BN : ITEMS_EN;

  const renderSequence = (prefix: string) =>
    items.map((text, idx) => (
      <span
        key={`${prefix}-${idx}`}
        className="inline-flex items-center gap-6 px-5 text-xs font-sans-ui uppercase tracking-[0.2em] text-dp-ink-soft whitespace-nowrap"
      >
        <span>{text}</span>
        <span className="w-1.5 h-1.5 rounded-full bg-dp-accent shrink-0" aria-hidden="true" />
      </span>
    ));

  return (
    <div
      className="dp-marquee-wrap bg-dp-paper-muted border-y border-dp-ink/10 py-3.5 overflow-hidden select-none"
      aria-label="DP Fashion textile craft highlights"
    >
      <div className="dp-marquee-track">
        <div className="flex items-center">{renderSequence('a')}</div>
        <div className="flex items-center" aria-hidden="true">
          {renderSequence('b')}
        </div>
      </div>
    </div>
  );
}
