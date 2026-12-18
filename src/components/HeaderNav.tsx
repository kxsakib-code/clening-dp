import { useEffect, useState } from 'react';
import {
  Globe,
  Heart,
  Menu,
  Search,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import type { AppLang } from '../lib/i18n';
import type { SiteCMSConfig } from '../lib/commerce';
import { LogoSlot } from './LogoSlot';

export interface HeaderNavProps {
  lang: AppLang;
  onToggleLang: () => void;
  cms: SiteCMSConfig;
  currentPath: string;
  onNavigate: (path: string) => void;
  cartCount: number;
  wishlistCount: number;
  onOpenCart: () => void;
  onOpenSearch?: () => void;
  isAdmin: boolean;
  isSignedIn: boolean;
  customerLabel?: string;
}

export function HeaderNav({
  lang,
  onToggleLang,
  cms,
  currentPath,
  onNavigate,
  cartCount,
  wishlistCount,
  onOpenCart,
  onOpenSearch,
  isAdmin,
  isSignedIn,
  customerLabel,
}: HeaderNavProps) {
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const announcementText = lang === 'bn' ? cms.announcementBn : cms.announcementEn;

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const navItems: Array<{ path: string; labelEn: string; labelBn: string }> = [
    { path: '/', labelEn: 'Home', labelBn: 'হোম' },
    { path: '/shop', labelEn: 'Shop', labelBn: 'শপ' },
    { path: '/collections', labelEn: 'Collections', labelBn: 'কালেকশন' },
    { path: '/wholesale', labelEn: 'Wholesale', labelBn: 'হোলসেল' },
    { path: '/track', labelEn: 'Track Order', labelBn: 'ট্র্যাক' },
    { path: '/about', labelEn: 'Factory', labelBn: 'কারখানা' },
  ];

  const isActive = (path: string) => {
    if (path === '/') return currentPath === '/';
    if (path === '/collections') {
      return currentPath === '/collections' || currentPath.startsWith('/category/');
    }
    return currentPath === path || currentPath.startsWith(`${path}/`);
  };

  const handleLinkClick = (path: string) => {
    setMobileMenuOpen(false);
    onNavigate(path);
  };

  return (
    <>
      {/* 1. Optional Single-Message Announcement Bar */}
      {announcementText && !announcementDismissed && (
        <div className="bg-dp-ink text-dp-on-dark border-b border-dp-accent/25 text-xs font-sans-ui relative z-40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-center gap-3">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-dp-accent-dark shrink-0" aria-hidden="true" />
            <p className="text-center tracking-wide truncate">{announcementText}</p>
            <button
              type="button"
              onClick={() => setAnnouncementDismissed(true)}
              aria-label={lang === 'bn' ? 'বার্তা বন্ধ করুন' : 'Dismiss announcement'}
              className="text-dp-on-dark/60 hover:text-dp-accent-dark transition-colors shrink-0 p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 2. Floating Glass-Morphism Pill Header (glassmorphism used strictly on header pill) */}
      <header className="sticky top-0 z-40 px-3 sm:px-6 lg:px-8 pt-3 pb-2 pointer-events-none">
        <div className="max-w-7xl mx-auto pointer-events-auto">
          <div className="dp-header-pill px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
            {/* Left: Single modular Logo Slot */}
            <button
              type="button"
              onClick={() => handleLinkClick('/')}
              className="text-left focus-visible:outline-none rounded-full pr-1"
              aria-label={cms.brandNameEn || 'DP Fashion Home'}
            >
              <LogoSlot
                logoImageUrl={cms.logoImageUrl}
                brandName={cms.logoText || 'DP FASHION'}
                subline="New Digital Point"
                surface="paper"
                size="sm"
              />
            </button>

            {/* Center: Desktop Navigation Links */}
            <nav className="hidden lg:flex items-center gap-7" aria-label="Main navigation">
              {navItems.map((item) => {
                const active = isActive(item.path);
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => handleLinkClick(item.path)}
                    className={`relative text-[13px] font-sans-ui tracking-[0.06em] uppercase transition-colors py-1 whitespace-nowrap ${
                      active
                        ? 'text-dp-ink font-semibold'
                        : 'text-dp-ink-soft hover:text-dp-ink font-medium'
                    }`}
                  >
                    {lang === 'bn' ? item.labelBn : item.labelEn}
                    {active && (
                      <span
                        className="absolute left-0 right-0 -bottom-0.5 h-[2px] bg-dp-accent rounded-full"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Right: Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              {onOpenSearch && (
                <button
                  type="button"
                  onClick={onOpenSearch}
                  aria-label={lang === 'bn' ? 'খুঁজুন' : 'Search three-piece catalog'}
                  className="p-2 rounded-full text-dp-ink hover:bg-dp-ink/6 transition-colors"
                >
                  <Search className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onToggleLang}
                aria-label="Toggle language"
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-sans-ui font-semibold tracking-wider uppercase text-dp-ink hover:bg-dp-ink/6 transition-colors"
              >
                <Globe className="w-3.5 h-3.5 text-dp-accent-deep" />
                <span>{lang === 'bn' ? 'EN' : 'বাং'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleLinkClick('/wishlist')}
                aria-label={lang === 'bn' ? 'পছন্দের তালিকা' : 'Wishlist'}
                className="relative p-2 rounded-full text-dp-ink hover:bg-dp-ink/6 transition-colors"
              >
                <Heart className={`w-4 h-4 ${wishlistCount > 0 ? 'fill-dp-accent text-dp-accent' : ''}`} />
                {wishlistCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-dp-ink text-dp-on-dark text-[10px] font-mono-num flex items-center justify-center">
                    {wishlistCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleLinkClick(isAdmin ? '/admin' : '/account')}
                aria-label={isAdmin ? 'Admin Console' : 'Customer Account'}
                title={customerLabel || (isSignedIn ? 'Account' : 'Sign In')}
                className="hidden sm:inline-flex p-2 rounded-full text-dp-ink hover:bg-dp-ink/6 transition-colors"
              >
                <User className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onOpenCart}
                aria-label={lang === 'bn' ? 'শপিং ব্যাগ' : 'Open retail bag'}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-dp-ink text-dp-on-dark hover:bg-dp-ink-panel text-xs font-sans-ui font-semibold transition-colors"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-dp-accent-dark" />
                <span className="hidden sm:inline">{lang === 'bn' ? 'ব্যাগ' : 'Bag'}</span>
                <span className="font-mono-num text-dp-accent-dark">{cartCount}</span>
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label={lang === 'bn' ? 'মেনু খুলুন' : 'Open navigation menu'}
                className="lg:hidden p-2 rounded-full text-dp-ink hover:bg-dp-ink/8 transition-colors"
              >
                <Menu className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Full-Screen Editorial Overlay Mobile Menu */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-dp-ink text-dp-on-dark flex flex-col dp-overlay-enter"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div className="px-6 py-5 flex items-center justify-between border-b border-dp-on-dark/12">
            <LogoSlot
              logoImageUrl={cms.logoImageUrl}
              brandName={cms.logoText || 'DP FASHION'}
              subline="New Digital Point"
              surface="ink"
              size="sm"
            />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close menu"
              className="p-2 rounded-full border border-dp-on-dark/20 text-dp-on-dark hover:border-dp-accent-dark hover:text-dp-accent-dark"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-8 flex flex-col justify-between gap-8">
            <nav className="flex flex-col gap-3">
              {navItems.map((item) => {
                const active = isActive(item.path);
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => handleLinkClick(item.path)}
                    className={`text-left py-2.5 text-2xl font-display tracking-tight flex items-center justify-between border-b border-dp-on-dark/10 ${
                      active ? 'text-dp-accent-dark' : 'text-dp-on-dark hover:text-dp-accent-dark'
                    }`}
                  >
                    <span>{lang === 'bn' ? item.labelBn : item.labelEn}</span>
                    {active && <span className="w-2 h-2 rounded-full bg-dp-accent-dark" />}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => handleLinkClick('/account')}
                className="text-left py-2.5 text-xl font-display text-dp-on-dark/85 hover:text-dp-accent-dark border-b border-dp-on-dark/10"
              >
                {lang === 'bn' ? 'কাস্টমার অ্যাকাউন্ট' : 'Customer Account'}
              </button>
              <button
                type="button"
                onClick={() => handleLinkClick('/contact')}
                className="text-left py-2.5 text-xl font-display text-dp-on-dark/85 hover:text-dp-accent-dark border-b border-dp-on-dark/10"
              >
                {lang === 'bn' ? 'যোগাযোগ ও সাপোর্ট' : 'Contact & Support'}
              </button>
            </nav>

            <div className="space-y-4 pt-4">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    onToggleLang();
                    setMobileMenuOpen(false);
                  }}
                  className="atelier-btn-secondary-dark px-4 py-2 text-xs uppercase tracking-wider inline-flex items-center gap-2"
                >
                  <Globe className="w-3.5 h-3.5 text-dp-accent-dark" />
                  <span>{lang === 'bn' ? 'Switch to English' : 'বাংলায় দেখুন'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleLinkClick(isAdmin ? '/admin' : '/admin/login')}
                  className="text-xs font-sans-ui uppercase tracking-widest text-dp-on-dark/60 hover:text-dp-accent-dark"
                >
                  {lang === 'bn' ? 'অ্যাডমিন পোর্টাল' : 'Admin Portal'}
                </button>
              </div>
              <p className="text-xs text-dp-on-dark/60 leading-relaxed">
                {lang === 'bn'
                  ? 'অনলাইন চেকআউট শুধুমাত্র রিটেল ক্রেতাদের জন্য। পাইকারি ও শো-রুম অর্ডারের জন্য হোলসেল পেজ দেখুন।'
                  : 'Online checkout is for retail orders only. Boutique and bulk buyers may submit inquiries on the Wholesale page.'}
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
