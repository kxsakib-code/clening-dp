import { ArrowUpRight, Mail, MessageCircle, Phone } from 'lucide-react';
import type { SiteCMSConfig } from '../lib/commerce';
import type { AppLang } from '../lib/i18n';
import { LogoSlot } from './LogoSlot';

interface FooterProps {
  lang: AppLang;
  cms: SiteCMSConfig;
  onNavigate: (path: string) => void;
  isAdmin: boolean;
}

export function Footer({ lang, cms, onNavigate, isAdmin }: FooterProps) {
  const whatsappClean = (cms.socialLinks?.whatsappNumber || '').replace(/[^\d]/g, '');

  return (
    <footer className="bg-dp-ink text-dp-on-dark border-t border-dp-accent/25">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="grid sm:grid-cols-2 lg:grid-cols-12 gap-10">
          {/* Brand Intro Column */}
          <div className="lg:col-span-4 space-y-4">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="text-left focus-visible:outline-none"
            >
              <LogoSlot
                logoImageUrl={cms.logoImageUrl}
                brandName={cms.logoText || 'DP FASHION'}
                subline="New Digital Point"
                surface="ink"
                size="md"
              />
            </button>
            <p className="text-sm text-dp-on-dark/72 leading-relaxed max-w-sm">
              {lang === 'bn' ? cms.footerTaglineBn : cms.footerTaglineEn}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {whatsappClean && (
                <a
                  href={`https://wa.me/${whatsappClean}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-sans-ui uppercase tracking-wider text-dp-accent-dark hover:text-dp-on-dark transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </a>
              )}
              {cms.socialLinks?.facebookUrl && (
                <a
                  href={cms.socialLinks.facebookUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-sans-ui uppercase tracking-wider text-dp-on-dark/75 hover:text-dp-accent-dark transition-colors"
                >
                  <span>Facebook</span>
                  <ArrowUpRight className="w-3 h-3" />
                </a>
              )}
              {cms.socialLinks?.instagramUrl && (
                <a
                  href={cms.socialLinks.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-sans-ui uppercase tracking-wider text-dp-on-dark/75 hover:text-dp-accent-dark transition-colors"
                >
                  <span>Instagram</span>
                  <ArrowUpRight className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>

          {/* Retail Shop Column */}
          <div className="lg:col-span-3 space-y-3">
            <p className="text-[11px] font-sans-ui font-semibold uppercase tracking-[0.2em] text-dp-accent-dark">
              {lang === 'bn' ? 'রিটেল শপ' : 'Retail Collections'}
            </p>
            <ul className="space-y-2 text-sm text-dp-on-dark/75">
              <li>
                <button type="button" onClick={() => onNavigate('/shop')} className="hover:text-dp-accent-dark transition-colors">
                  {lang === 'bn' ? 'সকল থ্রি-পিস' : 'All Unstitched Three Piece'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/category/georgette-festive')} className="hover:text-dp-accent-dark transition-colors">
                  {lang === 'bn' ? 'জর্জেট ও ফেস্টিভ' : 'Georgette & Festive Wear'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/category/premium-lawn')} className="hover:text-dp-accent-dark transition-colors">
                  {lang === 'bn' ? 'প্রিমিয়াম সুইস লন' : 'Premium Swiss Lawn'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/category/cotton-chikankari')} className="hover:text-dp-accent-dark transition-colors">
                  {lang === 'bn' ? 'কটন ও চিকনকারি' : 'Cotton & Chikankari'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/track')} className="hover:text-dp-accent-dark transition-colors">
                  {lang === 'bn' ? 'অর্ডার ট্র্যাক করুন' : 'Track Retail Order'}
                </button>
              </li>
            </ul>
          </div>

          {/* Factory & Policies Column */}
          <div className="lg:col-span-2 space-y-3">
            <p className="text-[11px] font-sans-ui font-semibold uppercase tracking-[0.2em] text-dp-accent-dark">
              {lang === 'bn' ? 'কারখানা ও তথ্য' : 'House & Care'}
            </p>
            <ul className="space-y-2 text-sm text-dp-on-dark/75">
              <li>
                <button type="button" onClick={() => onNavigate('/wholesale')} className="hover:text-dp-accent-dark transition-colors">
                  {lang === 'bn' ? 'হোলসেল ইনকোয়ারি' : 'Wholesale Inquiries'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/about')} className="hover:text-dp-accent-dark transition-colors">
                  {lang === 'bn' ? 'আমাদের কারখানা' : 'Our Factory'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/shipping')} className="hover:text-dp-accent-dark transition-colors">
                  {lang === 'bn' ? 'ডেলিভারি নীতি' : 'Shipping Policy'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/returns')} className="hover:text-dp-accent-dark transition-colors">
                  {lang === 'bn' ? 'এক্সচেঞ্জ নীতি' : '3-Day Exchanges'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/faq')} className="hover:text-dp-accent-dark transition-colors">
                  {lang === 'bn' ? 'সাধারণ জিজ্ঞাসা' : 'FAQ'}
                </button>
              </li>
            </ul>
          </div>

          {/* Direct Contact Column */}
          <div className="lg:col-span-3 space-y-3">
            <p className="text-[11px] font-sans-ui font-semibold uppercase tracking-[0.2em] text-dp-accent-dark">
              {lang === 'bn' ? 'সরাসরি যোগাযোগ' : 'Direct Desk'}
            </p>
            <div className="space-y-2.5 text-sm text-dp-on-dark/78">
              <p className="text-xs leading-relaxed">
                {lang === 'bn' ? cms.pages.contactAddressBn : cms.pages.contactAddressEn}
              </p>
              {cms.pages.contactPhone && (
                <p className="flex items-center gap-2 font-mono-num text-xs">
                  <Phone className="w-3.5 h-3.5 text-dp-accent-dark" />
                  <span>{cms.pages.contactPhone}</span>
                </p>
              )}
              {cms.pages.contactEmail && (
                <p className="flex items-center gap-2 text-xs">
                  <Mail className="w-3.5 h-3.5 text-dp-accent-dark" />
                  <span>{cms.pages.contactEmail}</span>
                </p>
              )}
              <button
                type="button"
                onClick={() => onNavigate('/contact')}
                className="atelier-btn-secondary-dark px-4 py-1.5 text-xs inline-block mt-1"
              >
                {lang === 'bn' ? 'মেসেজ পাঠান' : 'Contact Desk'}
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Copyright & Legal Bar */}
        <div className="mt-12 pt-6 border-t border-dp-on-dark/12 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-dp-on-dark/55">
          <p>
            © {new Date().getFullYear()} {cms.brandNameEn || 'DP Fashion'} (New Digital Point) ·{' '}
            {lang === 'bn' ? 'সর্বস্বত্ব সংরক্ষিত' : 'All Rights Reserved'}
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => onNavigate('/privacy')} className="hover:text-dp-accent-dark">
              {lang === 'bn' ? 'প্রাইভেসি' : 'Privacy'}
            </button>
            <button type="button" onClick={() => onNavigate('/terms')} className="hover:text-dp-accent-dark">
              {lang === 'bn' ? 'শর্তাবলী' : 'Terms'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate(isAdmin ? '/admin' : '/admin/login')}
              className="hover:text-dp-accent-dark"
            >
              {lang === 'bn' ? 'অ্যাডমিন পোর্টাল' : 'Admin Access'}
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
