import { useEffect, useState, type FormEvent } from 'react';
import { CreditCard, ShieldAlert, ShieldCheck, Wallet } from 'lucide-react';
import type { Language, PaymentMethod, PaymentMethodSetting, SiteCMSConfig } from '../../lib/commerce';
import { fetchGatewayHealthStatus } from '../../lib/supabaseService';

interface AdminPaymentsSectionProps {
  lang: Language;
  cms: SiteCMSConfig;
  setCms: (next: SiteCMSConfig) => void;
  onSaveCms: (e: FormEvent) => Promise<void>;
}

const METHOD_KEYS: { key: PaymentMethod; label: string; hasAccountNumber: boolean }[] = [
  { key: 'cod', label: 'Cash on Delivery (COD)', hasAccountNumber: false },
  { key: 'bkash', label: 'bKash', hasAccountNumber: true },
  { key: 'nagad', label: 'Nagad', hasAccountNumber: true },
  { key: 'rocket', label: 'Rocket (DBBL)', hasAccountNumber: true },
  { key: 'card', label: 'Card / Online Gateway (SSLCommerz / Visa / MC)', hasAccountNumber: true },
];

export function AdminPaymentsSection({
  lang,
  cms,
  setCms,
  onSaveCms,
}: AdminPaymentsSectionProps) {
  const [serverGateway, setServerGateway] = useState<{
    configured: boolean;
    sandbox: boolean;
    baseUrl: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void fetchGatewayHealthStatus().then((h) => {
      if (active && h?.sslcommerz) {
        setServerGateway(h.sslcommerz);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  function updateMethod(key: PaymentMethod, patch: Partial<PaymentMethodSetting>) {
    const current = cms.paymentConfig.methods[key];
    const updatedMethod: PaymentMethodSetting = { ...current, ...patch };
    const nextPaymentConfig = {
      ...cms.paymentConfig,
      methods: {
        ...cms.paymentConfig.methods,
        [key]: updatedMethod,
      },
    };
    if (key === 'cod' && patch.enabled !== undefined) {
      nextPaymentConfig.codEnabled = patch.enabled;
    }
    if (key === 'bkash') {
      if (patch.enabled !== undefined) nextPaymentConfig.bkashEnabled = patch.enabled;
      if (patch.accountNumber !== undefined) nextPaymentConfig.bkashNumber = patch.accountNumber;
    }
    if (key === 'nagad') {
      if (patch.enabled !== undefined) nextPaymentConfig.nagadEnabled = patch.enabled;
      if (patch.accountNumber !== undefined) nextPaymentConfig.nagadNumber = patch.accountNumber;
    }
    if (key === 'rocket') {
      if (patch.enabled !== undefined) nextPaymentConfig.rocketEnabled = patch.enabled;
      if (patch.accountNumber !== undefined) nextPaymentConfig.rocketNumber = patch.accountNumber;
    }
    if (key === 'card' && patch.enabled !== undefined) {
      nextPaymentConfig.cardEnabled = patch.enabled;
    }

    setCms({
      ...cms,
      paymentConfig: nextPaymentConfig,
    });
  }

  return (
    <form onSubmit={onSaveCms} className="space-y-6">
      <div className="atelier-panel border-dp-accent/45 p-5 sm:p-6 flex items-start gap-3.5">
        <ShieldAlert className="w-5 h-5 text-dp-accent-deep shrink-0 mt-0.5" />
        <div className="text-xs text-dp-ink-soft leading-relaxed space-y-1.5">
          <div className="font-semibold text-sm text-dp-ink">
            {lang === 'bn'
              ? 'পেমেন্ট গেটওয়ে ও ম্যানুয়াল ভেরিফিকেশন নীতি'
              : 'Payment Gateway & Manual Verification Transparency'}
          </div>
          <p>
            {lang === 'bn'
              ? 'কোনো ভুয়া গেটওয়ে ক্রেডেনশিয়াল বা নম্বর এখানে আগে থেকে সেট করা হয়নি। বিকাশ, নগদ ও রকেট নম্বর এখান থেকে সেট করলে চেকআউটে ম্যানুয়াল TrxID ভেরিফিকেশন হিসেবে কাজ করবে। কার্ড বা মার্চেন্ট API পেমেন্টের জন্য প্রোডাকশন .env-এ আসল API কী প্রয়োজন।'
              : 'No placeholder merchant numbers or fake gateway credentials are pre-filled. Configuring bKash, Nagad, or Rocket account numbers enables transparent manual Transaction ID collection at checkout. Live Merchant API verification (SSLCommerz / bKash Merchant / Nagad API) requires real server environment credentials.'}
          </p>
        </div>
      </div>

      <div className="atelier-panel p-5 sm:p-6 space-y-3 border-dp-ink/15">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-dp-ink">
            <ShieldCheck className="w-4 h-4 text-dp-accent-deep" />
            <span>SSLCommerz Server Runtime Status</span>
          </div>
          <span
            className={`px-2.5 py-1 rounded text-[11px] font-mono-num font-semibold ${
              serverGateway?.configured
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-amber-50 text-amber-900 border border-amber-200'
            }`}
          >
            {serverGateway?.configured
              ? serverGateway.sandbox
                ? 'Configured (Sandbox)'
                : 'Configured (Live)'
              : 'Awaiting Server Env Vars: SSLCZ_STORE_ID, SSLCZ_STORE_PASSWD'}
          </span>
        </div>
        <div className="text-xs text-dp-ink-soft font-mono-num space-y-1">
          <div>
            Callbacks: /api/payments/sslcommerz/success · /api/payments/sslcommerz/fail ·
            /api/payments/sslcommerz/cancel · /api/payments/sslcommerz/ipn
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {METHOD_KEYS.map(({ key, label, hasAccountNumber }) => {
          const m = cms.paymentConfig.methods[key];
          return (
            <div
              key={key}
              className={`atelier-panel p-5 sm:p-6 space-y-4 transition-colors ${
                m.enabled ? 'border-dp-accent/55' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-3 border-b border-dp-ink/10 pb-3.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {key === 'card' ? (
                    <CreditCard className="w-4 h-4 text-dp-accent-deep shrink-0" />
                  ) : (
                    <Wallet className="w-4 h-4 text-dp-accent-deep shrink-0" />
                  )}
                  <h3 className="font-display text-lg font-semibold text-dp-ink truncate">
                    {label}
                  </h3>
                </div>
                <label className="flex items-center gap-2 text-xs text-dp-ink cursor-pointer shrink-0 select-none">
                  <input
                    type="checkbox"
                    checked={m.enabled}
                    onChange={(e) => updateMethod(key, { enabled: e.target.checked })}
                    className="accent-dp-accent"
                  />
                  <span className={m.enabled ? 'text-dp-accent-deep font-semibold' : 'text-dp-ink-soft'}>
                    {m.enabled ? 'Enabled' : 'Disabled'}
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-dp-ink-soft mb-1.5">
                    Display Name (BN)
                  </label>
                  <input
                    value={m.displayNameBn}
                    onChange={(e) => updateMethod(key, { displayNameBn: e.target.value })}
                    className="atelier-input text-xs py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-dp-ink-soft mb-1.5">
                    Display Name (EN)
                  </label>
                  <input
                    value={m.displayNameEn}
                    onChange={(e) => updateMethod(key, { displayNameEn: e.target.value })}
                    className="atelier-input text-xs py-2"
                  />
                </div>
              </div>

              {hasAccountNumber && (
                <div>
                  <label className="block text-[11px] text-dp-ink-soft mb-1.5">
                    {key === 'card'
                      ? 'Merchant Store / Gateway Identifier'
                      : `${key.toUpperCase()} Merchant / Personal Number`}
                  </label>
                  <input
                    value={m.accountNumber || ''}
                    onChange={(e) => updateMethod(key, { accountNumber: e.target.value })}
                    placeholder={
                      key === 'card'
                        ? 'Enter SSLCommerz Store ID when ready'
                        : 'Enter verified 01XXXXXXXXX number'
                    }
                    className="atelier-input text-xs py-2 font-mono-num"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-dp-ink-soft mb-1.5">
                    Checkout Instructions (BN)
                  </label>
                  <textarea
                    rows={2}
                    value={m.instructionsBn}
                    onChange={(e) => updateMethod(key, { instructionsBn: e.target.value })}
                    className="atelier-input text-xs py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-dp-ink-soft mb-1.5">
                    Checkout Instructions (EN)
                  </label>
                  <textarea
                    rows={2}
                    value={m.instructionsEn}
                    onChange={(e) => updateMethod(key, { instructionsEn: e.target.value })}
                    className="atelier-input text-xs py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] text-dp-ink-soft mb-1.5">
                    Integration Mode
                  </label>
                  <select
                    value={m.integrationMode}
                    onChange={(e) => {
                      const mode = e.target.value as 'manual' | 'merchant_api';
                      updateMethod(key, {
                        integrationMode: mode,
                        apiConnectionStatus: mode === 'manual' ? 'manual_only' : 'not_configured',
                      });
                    }}
                    className="atelier-input text-xs py-2"
                  >
                    <option value="manual">Manual Payment / COD</option>
                    <option value="merchant_api">Merchant API (External)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-dp-ink-soft mb-1.5">Environment</label>
                  <select
                    value={m.environmentMode}
                    onChange={(e) =>
                      updateMethod(key, { environmentMode: e.target.value as 'test' | 'live' })
                    }
                    className="atelier-input text-xs py-2"
                  >
                    <option value="test">Test / Sandbox</option>
                    <option value="live">Live Production</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-dp-ink-soft mb-1.5">API Status</label>
                  <div className="px-3 py-2 rounded-lg bg-dp-paper-muted border border-dp-ink/12 text-[11px] font-mono-num text-dp-accent-deep truncate">
                    {m.apiConnectionStatus}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex justify-end">
        <button type="submit" className="atelier-btn-primary px-6 py-3 text-sm">
          {lang === 'bn' ? 'পেমেন্ট সেটিংস সংরক্ষণ করুন' : 'Save Payment Configuration'}
        </button>
      </div>
    </form>
  );
}
