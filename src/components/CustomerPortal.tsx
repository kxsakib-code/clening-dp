import { useEffect, useState, type FormEvent } from 'react';
import { Download, Heart, LogOut, Package, Save, ShieldCheck, User as UserIcon } from 'lucide-react';
import {
  formatBDT,
  resolveColorHex,
  type CustomerPublic,
  type Language,
  type Order,
  type Product,
} from '../lib/commerce';
import {
  requestSupabasePasswordReset,
  resendSupabaseSignupConfirmation,
  signInWithSupabaseEmailPassword,
  signInWithSupabaseGoogle,
  signUpWithSupabaseEmailPassword,
  updateSupabasePassword,
  type AppAuthUser,
} from '../lib/supabaseClient';
import {
  downloadOrderInvoicePdf,
  isLocalMockModeEnabled,
  updateCustomerProfile,
} from '../lib/supabaseService';
import { t } from '../lib/i18n';
// TODO: REMOVE BEFORE PRODUCTION
import { setMockSessionRole } from '../lib/mockStore';
import { SectionReveal } from './MotionPrimitives';
import { OrderStatusTimeline } from './OrderStatusTimeline';
import { MediaImage } from './MediaImage';

interface CustomerPortalProps {
  lang: Language;
  customer: CustomerPublic | null;
  authUser: AppAuthUser | null;
  customerOrders: Order[];
  wishlistProducts?: Product[];
  passwordRecoveryActive?: boolean;
  onClearPasswordRecovery?: () => void;
  onOpenProduct?: (product: Product) => void;
  onToggleWishlist?: (productId: string) => void;
  onProfileUpdated: (customer: CustomerPublic) => void;
  onLogout: () => Promise<void> | void;
}

export function CustomerPortal({
  lang,
  customer,
  authUser,
  customerOrders,
  wishlistProducts = [],
  passwordRecoveryActive = false,
  onClearPasswordRecovery,
  onOpenProduct,
  onToggleWishlist,
  onProfileUpdated,
  onLogout,
}: CustomerPortalProps) {
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  const [emailMode, setEmailMode] = useState<'none' | 'login' | 'signup' | 'forgot'>('none');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authFullName, setAuthFullName] = useState('');
  const [newRecoveryPassword, setNewRecoveryPassword] = useState('');
  const [recoveryNotice, setRecoveryNotice] = useState('');
  const [recoveryError, setRecoveryError] = useState('');
  const [canResendConfirmation, setCanResendConfirmation] = useState(false);

  const [editName, setEditName] = useState(customer?.name || '');
  const [editPhone, setEditPhone] = useState(customer?.phone || '');
  const [editCity, setEditCity] = useState(customer?.defaultCity || 'Dhaka');
  const [editAddress, setEditAddress] = useState(customer?.defaultAddress || '');
  const [profileNotice, setProfileNotice] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [downloadingOrderNum, setDownloadingOrderNum] = useState<string | null>(null);
  const [invoiceError, setInvoiceError] = useState('');

  useEffect(() => {
    if (customer) {
      setEditName(customer.name || '');
      setEditPhone(customer.phone || '');
      setEditCity(customer.defaultCity || 'Dhaka');
      setEditAddress(customer.defaultAddress || '');
    }
  }, [customer]);

  async function handleGoogleSignIn() {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await signInWithSupabaseGoogle('/account');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google sign-in via Supabase failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleEmailAuth(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setCanResendConfirmation(false);
    setLoading(true);
    try {
      if (emailMode === 'forgot') {
        await requestSupabasePasswordReset(authEmail, '/account');
        setNotice(
          lang === 'bn'
            ? 'পাসওয়ার্ড রিসেট লিংক আপনার ইমেইলে পাঠানো হয়েছে।'
            : 'Password reset link sent to your email. Please check your inbox.'
        );
        setEmailMode('login');
      } else if (emailMode === 'signup') {
        const res = await signUpWithSupabaseEmailPassword(
          authEmail,
          authPassword,
          authFullName,
          '/account'
        );
        if (res.needsEmailConfirmation) {
          setNotice(
            lang === 'bn'
              ? 'আপনার ইমেইলে ভেরিফিকেশন লিংক পাঠানো হয়েছে। কনফার্ম করে লগইন করুন।'
              : 'Confirmation link sent to your email. Please verify before signing in.'
          );
          setCanResendConfirmation(true);
          setEmailMode('login');
        }
      } else {
        await signInWithSupabaseEmailPassword(authEmail, authPassword);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setError(msg);
      if (msg.toLowerCase().includes('confirm') && authEmail.trim()) {
        setCanResendConfirmation(true);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleResendConfirmation() {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await resendSupabaseSignupConfirmation(authEmail, '/account');
      setNotice(
        lang === 'bn'
          ? 'ভেরিফিকেশন ইমেইল আবার পাঠানো হয়েছে।'
          : 'Verification email re-sent. Please check your inbox and spam folder.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend verification email.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCompletePasswordRecovery(e: FormEvent) {
    e.preventDefault();
    setRecoveryError('');
    setRecoveryNotice('');
    setLoading(true);
    try {
      await updateSupabasePassword(newRecoveryPassword);
      setNewRecoveryPassword('');
      setRecoveryNotice(
        lang === 'bn'
          ? 'নতুন পাসওয়ার্ড সফলভাবে সংরক্ষিত হয়েছে।'
          : 'Your password has been updated successfully.'
      );
      onClearPasswordRecovery?.();
    } catch (err) {
      setRecoveryError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdateProfile(e: FormEvent) {
    e.preventDefault();
    if (!authUser || !customer) return;
    setSavingProfile(true);
    setProfileNotice('');
    try {
      await updateCustomerProfile(authUser.uid, {
        name: editName || customer.name,
        phone: editPhone,
        defaultCity: editCity,
        defaultAddress: editAddress,
      });
      onProfileUpdated({
        ...customer,
        name: editName || customer.name,
        phone: editPhone,
        defaultCity: editCity,
        defaultAddress: editAddress,
      });
      setProfileNotice(lang === 'bn' ? 'প্রোফাইল তথ্য সংরক্ষিত হয়েছে।' : 'Profile details saved.');
    } catch (err) {
      setProfileNotice(err instanceof Error ? err.message : 'Unable to save profile');
    } finally {
      setSavingProfile(false);
    }
  }

  if (customer && authUser) {
    return (
      <div className="max-w-5xl mx-auto px-6 py-14 space-y-10">
        <SectionReveal>
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-dp-ink/12">
            <div className="flex items-center gap-4">
              {authUser.photoURL ? (
                <img
                  src={authUser.photoURL}
                  alt={customer.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-full border border-dp-accent object-cover"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-dp-ink border border-dp-accent flex items-center justify-center text-dp-accent-dark">
                  <UserIcon className="w-5 h-5" />
                </div>
              )}
              <div>
                <div className="text-[11px] uppercase tracking-[0.2em] text-dp-accent-deep font-sans-ui font-semibold">
                  {t(lang, 'customerPortal')}
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold text-dp-ink">
                  {customer.name}
                </h1>
                <p className="text-xs text-dp-ink-soft font-mono-num mt-0.5">
                  {customer.email} · {customer.phone || '—'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="atelier-btn-secondary px-4 py-2 text-xs flex items-center gap-2"
            >
              <LogOut className="w-3.5 h-3.5 text-dp-accent-deep" />
              <span>{t(lang, 'logout')}</span>
            </button>
          </div>
        </SectionReveal>

        {passwordRecoveryActive && (
          <SectionReveal>
            <form
              onSubmit={handleCompletePasswordRecovery}
              className="atelier-panel border-dp-accent/50 p-6 space-y-4 atelier-card-shadow"
            >
              <h2 className="font-display text-xl font-semibold text-dp-ink">
                {lang === 'bn' ? 'নতুন পাসওয়ার্ড সেট করুন' : 'Complete Password Reset'}
              </h2>
              {recoveryError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-300 text-xs text-red-800">
                  {recoveryError}
                </div>
              )}
              {recoveryNotice && (
                <div className="p-3 rounded-lg bg-dp-accent/15 border border-dp-accent/45 text-xs text-dp-ink">
                  {recoveryNotice}
                </div>
              )}
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newRecoveryPassword}
                  onChange={(e) => setNewRecoveryPassword(e.target.value)}
                  placeholder={lang === 'bn' ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)' : 'New password (min 6 chars)'}
                  className="atelier-input text-xs py-2 flex-1"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="atelier-btn-primary px-5 py-2 text-xs disabled:opacity-50"
                >
                  {lang === 'bn' ? 'পাসওয়ার্ড আপডেট' : 'Update Password'}
                </button>
              </div>
            </form>
          </SectionReveal>
        )}

        {/* Profile Management */}
        <SectionReveal delay={0.04}>
          <form
            onSubmit={handleUpdateProfile}
            className="atelier-panel p-6 sm:p-7 space-y-5 atelier-card-shadow"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dp-ink/10 pb-3">
              <h2 className="font-display text-xl font-semibold text-dp-ink">
                {lang === 'bn' ? 'ডেলিভারি প্রোফাইল ও ঠিকানা' : 'Saved Delivery Profile'}
              </h2>
              {profileNotice && <span className="text-xs text-dp-accent-deep font-medium">{profileNotice}</span>}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
              <div>
                <label className="block text-xs text-dp-ink-soft mb-1.5" htmlFor="prof-name">
                  {t(lang, 'fullName')}
                </label>
                <input
                  id="prof-name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="atelier-input"
                />
              </div>
              <div>
                <label className="block text-xs text-dp-ink-soft mb-1.5" htmlFor="prof-phone">
                  {t(lang, 'phone')}
                </label>
                <input
                  id="prof-phone"
                  value={editPhone}
                  placeholder="01XXXXXXXXX"
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="atelier-input font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs text-dp-ink-soft mb-1.5" htmlFor="prof-city">
                  {t(lang, 'city')}
                </label>
                <input
                  id="prof-city"
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                  className="atelier-input"
                />
              </div>
              <div>
                <label className="block text-xs text-dp-ink-soft mb-1.5" htmlFor="prof-addr">
                  {t(lang, 'address')}
                </label>
                <input
                  id="prof-addr"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="atelier-input"
                />
              </div>
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={savingProfile}
                className="atelier-btn-primary px-5 py-2.5 text-xs flex items-center gap-2 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'প্রোফাইল আপডেট করুন' : 'Save Profile'}</span>
              </button>
            </div>
          </form>
        </SectionReveal>

        {/* Synced Wishlist Section */}
        {wishlistProducts.length > 0 && (
          <SectionReveal delay={0.07}>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-semibold text-dp-ink flex items-center gap-2.5">
                  <Heart className="w-5 h-5 text-dp-accent-deep" />
                  <span>{t(lang, 'wishlistTitle')}</span>
                </h2>
                <span className="font-mono-num text-xs text-dp-ink-soft">
                  {wishlistProducts.length}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {wishlistProducts.map((item) => (
                  <div
                    key={item.id}
                    className="atelier-panel p-4 flex gap-3.5 items-center justify-between"
                  >
                    <div
                      className="flex gap-3 items-center min-w-0 cursor-pointer"
                      onClick={() => onOpenProduct?.(item)}
                    >
                      <MediaImage
                        src={item.images[0]}
                        alt={lang === 'bn' ? item.titleBn : item.titleEn}
                        aspectClass="w-16 h-20 rounded-lg shrink-0"
                        surface="ivory"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-dp-ink truncate">
                          {lang === 'bn' ? item.titleBn : item.titleEn}
                        </div>
                        <div className="font-mono-num text-xs font-semibold text-dp-accent-deep mt-1">
                          {formatBDT(item.priceBDT, lang)}
                        </div>
                      </div>
                    </div>
                    {onToggleWishlist && (
                      <button
                        type="button"
                        onClick={() => onToggleWishlist(item.id)}
                        aria-label={t(lang, 'removeFromWishlist')}
                        className="text-xs text-dp-ink-soft hover:text-red-700 px-2 py-1 shrink-0"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </SectionReveal>
        )}

        {/* Order History with Visual Timeline */}
        <SectionReveal delay={0.1}>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-dp-ink flex items-center gap-2.5">
                <Package className="w-5 h-5 text-dp-accent-deep" />
                <span>{t(lang, 'trackOrders')}</span>
              </h2>
              <span className="font-mono-num text-xs text-dp-ink-soft">
                {customerOrders.length} {lang === 'bn' ? 'অর্ডার' : 'orders'}
              </span>
            </div>

            {invoiceError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-300 text-xs text-red-800">
                {invoiceError}
              </div>
            )}

            {customerOrders.length === 0 ? (
              <div className="p-10 atelier-panel text-center text-sm text-dp-ink-soft">
                {lang === 'bn'
                  ? 'আপনার অ্যাকাউন্টে এখনো কোনো অর্ডার নেই।'
                  : 'No orders placed under this customer account yet.'}
              </div>
            ) : (
              <div className="space-y-4">
                {customerOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="atelier-panel p-5 sm:p-6 space-y-4 hover:border-dp-accent transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <div className="font-mono-num text-base font-semibold text-dp-ink">
                        {ord.orderNumber}
                      </div>
                      <div className="text-xs text-dp-ink-soft flex items-center gap-2">
                        <span className="font-mono-num">
                          {new Date(ord.createdAt).toLocaleDateString()}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase tracking-wider text-dp-ink border border-dp-ink/15 px-2.5 py-0.5 rounded bg-dp-paper-muted">
                          {ord.status}
                        </span>
                      </div>
                    </div>

                    <OrderStatusTimeline status={ord.status} lang={lang} surface="ivory" />

                    <div className="space-y-1.5 text-xs text-dp-ink-soft">
                      {ord.items.map((it, idx) => (
                        <div key={idx} className="flex flex-wrap items-center gap-2 leading-relaxed">
                          <span className="text-dp-ink font-medium">
                            {lang === 'bn' ? it.titleBn : it.titleEn}
                          </span>
                          <span>({it.variantLabel})</span>
                          {it.color && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-dp-paper-muted border border-dp-ink/10 text-dp-ink">
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-dp-ink/20 inline-block"
                                style={{
                                  backgroundColor: it.colorHex || resolveColorHex(it.color),
                                }}
                              />
                              <span>{lang === 'bn' && it.colorBn ? it.colorBn : it.color}</span>
                            </span>
                          )}
                          <span className="font-mono-num">× {it.quantity}</span>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-dp-ink/10 text-sm">
                      <span className="text-xs text-dp-ink-soft uppercase font-mono-num">
                        {ord.paymentMethod} ({ord.paymentVerificationStatus || 'pending'})
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          disabled={downloadingOrderNum === ord.orderNumber}
                          onClick={() => {
                            setDownloadingOrderNum(ord.orderNumber);
                            setInvoiceError('');
                            void downloadOrderInvoicePdf({
                              orderNumber: ord.orderNumber,
                              phone: ord.customerPhone || customer.phone,
                              mockOrder: ord,
                            })
                              .catch((err) =>
                                setInvoiceError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Unable to download PDF invoice.'
                                )
                              )
                              .finally(() => setDownloadingOrderNum(null));
                          }}
                          className="atelier-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5 text-dp-accent-deep" />
                          <span>
                            {downloadingOrderNum === ord.orderNumber
                              ? '...'
                              : lang === 'bn'
                                ? 'PDF ইনভয়েস'
                                : 'PDF Invoice'}
                          </span>
                        </button>
                        <span className="font-mono-num text-base font-semibold text-dp-ink">
                          {formatBDT(ord.totalBDT, lang)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </SectionReveal>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-6 py-16">
      <SectionReveal>
        <div className="atelier-panel p-7 sm:p-8 space-y-6 atelier-card-shadow">
          <div className="space-y-1.5">
            <div className="text-[11px] uppercase tracking-[0.2em] text-dp-accent-deep font-sans-ui font-semibold">
              {t(lang, 'customerPortal')}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-dp-ink">
              {t(lang, 'customerLogin')}
            </h1>
            <p className="text-xs text-dp-ink-soft leading-relaxed">
              {lang === 'bn'
                ? 'ক্রেতাদের অর্ডার ইতিহাস, উইশলিস্ট, ডেলিভারি ঠিকানা এবং দ্রুত চেকআউটের জন্য Google বা ইমেইল দিয়ে সাইন-ইন করুন।'
                : 'Sign in with Google or email via Supabase Auth to sync wishlist items, saved delivery details, and order history.'}
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-300 text-xs text-red-800">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3 rounded-lg bg-dp-accent/15 border border-dp-accent/45 text-xs text-dp-ink">
              {notice}
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleSignIn}
            className="atelier-btn-primary w-full py-3.5 px-5 text-sm flex items-center justify-center gap-2.5 disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {loading
                ? '...'
                : lang === 'bn'
                  ? 'Google দিয়ে সাইন-ইন / রেজিস্টার করুন'
                  : 'Continue with Google'}
            </span>
          </button>

          {emailMode === 'none' ? (
            <button
              type="button"
              onClick={() => setEmailMode('login')}
              className="w-full text-center text-xs text-dp-ink-soft hover:text-dp-ink underline transition-colors"
            >
              {lang === 'bn' ? 'অথবা ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন' : 'Or sign in with Email & Password'}
            </button>
          ) : (
            <form
              onSubmit={handleEmailAuth}
              className="p-4 rounded-lg bg-dp-paper-muted border border-dp-ink/12 space-y-3 text-xs"
            >
              <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-dp-accent-deep font-semibold">
                <span>
                  {emailMode === 'signup'
                    ? 'Create Account'
                    : emailMode === 'forgot'
                      ? 'Reset Password'
                      : 'Email Sign-In'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setEmailMode(emailMode === 'signup' ? 'login' : 'signup');
                  }}
                  className="text-dp-ink-soft hover:text-dp-ink underline normal-case"
                >
                  {emailMode === 'signup' ? 'Switch to Sign-In' : 'New client? Register'}
                </button>
              </div>
              {emailMode === 'signup' && (
                <input
                  required
                  placeholder={t(lang, 'fullName')}
                  value={authFullName}
                  onChange={(e) => setAuthFullName(e.target.value)}
                  className="atelier-input py-2"
                />
              )}
              <input
                type="email"
                required
                placeholder="Email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                className="atelier-input py-2"
              />
              {emailMode !== 'forgot' && (
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="atelier-input py-2"
                />
              )}
              <button
                type="submit"
                disabled={loading}
                className="atelier-btn-secondary w-full py-2.5 text-xs"
              >
                {emailMode === 'signup'
                  ? 'Create Supabase Account'
                  : emailMode === 'forgot'
                    ? 'Send Password Reset Email'
                    : 'Sign In'}
              </button>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setNotice('');
                    setEmailMode(emailMode === 'forgot' ? 'login' : 'forgot');
                  }}
                  className="text-dp-ink-soft hover:text-dp-ink underline"
                >
                  {emailMode === 'forgot'
                    ? lang === 'bn'
                      ? 'লগইনে ফিরুন'
                      : 'Back to Sign-In'
                    : lang === 'bn'
                      ? 'পাসওয়ার্ড ভুলে গেছেন?'
                      : 'Forgot Password?'}
                </button>
                {canResendConfirmation && authEmail.trim() && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleResendConfirmation}
                    className="text-dp-accent-deep hover:underline disabled:opacity-50"
                  >
                    {lang === 'bn' ? 'ভেরিফিকেশন ইমেইল আবার পাঠান' : 'Resend Confirmation'}
                  </button>
                )}
              </div>
            </form>
          )}

          {/* TODO: REMOVE BEFORE PRODUCTION — Local Test Mode Customer Sign-In */}
          {isLocalMockModeEnabled() && (
            <button
              type="button"
              onClick={() => {
                setError('');
                setMockSessionRole('customer');
              }}
              className="w-full py-3.5 px-4 rounded-full text-xs font-medium flex items-center justify-center gap-2 bg-dp-ink text-dp-on-dark hover:bg-dp-ink/90 border border-dp-accent-dark/45 transition-colors"
            >
              <UserIcon className="w-4 h-4 text-dp-accent-dark" />
              <span>
                {lang === 'bn'
                  ? 'গেস্ট / ডেমো ক্রেতা মোড (পাসওয়ার্ড প্রয়োজন নেই)'
                  : 'Enter Guest / Demo Customer Mode (No Password Needed)'}
              </span>
            </button>
          )}

          <div className="p-3.5 rounded-lg bg-dp-paper-muted border border-dp-ink/10 text-[11px] text-dp-ink-soft leading-relaxed">
            {lang === 'bn'
              ? 'গেস্ট চেকআউটও সচল আছে — অ্যাকাউন্ট ছাড়াই যেকোনো পণ্য সরাসরি অর্ডার করা যাবে।'
              : 'Guest checkout is always open — you can also place Cash on Delivery orders without signing in.'}
          </div>
        </div>
      </SectionReveal>
    </div>
  );
}
