import { useEffect, useRef, useState } from 'react';
import type { Language } from '../lib/commerce';
import { isProductionHostname } from '../lib/mockAccess';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

let turnstileScriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.resolve();
  }
  if (window.turnstile) {
    return Promise.resolve();
  }
  if (turnstileScriptPromise) {
    return turnstileScriptPromise;
  }

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Turnstile.')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      turnstileScriptPromise = null;
      reject(new Error('Failed to load Cloudflare Turnstile script.'));
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

export function getTurnstileClientConfig(): {
  siteKey: string;
  isProductionEnv: boolean;
  missingSiteKeyInProd: boolean;
} {
  const metaEnv =
    typeof import.meta !== 'undefined'
      ? ((import.meta as { env?: Record<string, unknown> }).env ?? {})
      : {};
  const siteKey =
    typeof metaEnv.VITE_TURNSTILE_SITE_KEY === 'string'
      ? metaEnv.VITE_TURNSTILE_SITE_KEY.trim()
      : '';
  const envName =
    typeof metaEnv.VITE_ENVIRONMENT === 'string'
      ? metaEnv.VITE_ENVIRONMENT.trim().toLowerCase()
      : '';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const isProductionEnv = envName === 'production' || isProductionHostname(host);
  return {
    siteKey,
    isProductionEnv,
    missingSiteKeyInProd: isProductionEnv && !siteKey,
  };
}

interface TurnstileWidgetProps {
  lang: Language;
  surface: 'dark' | 'ivory';
  disabled?: boolean;
  resetSignal?: number;
  onTokenChange: (token: string | undefined) => void;
}

export function TurnstileWidget({
  lang,
  surface,
  disabled = false,
  resetSignal = 0,
  onTokenChange,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  onTokenChangeRef.current = onTokenChange;

  const [loadFailed, setLoadFailed] = useState(false);
  const { siteKey, missingSiteKeyInProd } = getTurnstileClientConfig();

  useEffect(() => {
    if (disabled || !siteKey || !containerRef.current) {
      return;
    }

    let cancelled = false;
    setLoadFailed(false);

    void loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        if (widgetIdRef.current) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // ignore removal failures
          }
          widgetIdRef.current = null;
        }
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: surface === 'dark' ? 'dark' : 'light',
          callback: (token: string) => {
            onTokenChangeRef.current(token);
          },
          'expired-callback': () => {
            onTokenChangeRef.current(undefined);
          },
          'error-callback': () => {
            onTokenChangeRef.current(undefined);
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
          onTokenChangeRef.current(undefined);
        }
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore cleanup failures
        }
        widgetIdRef.current = null;
      }
    };
  }, [disabled, siteKey, surface]);

  useEffect(() => {
    if (resetSignal > 0 && widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // ignore reset failures
      }
      onTokenChangeRef.current(undefined);
    }
  }, [resetSignal]);

  if (disabled) {
    return null;
  }

  if (missingSiteKeyInProd) {
    return (
      <div
        className={`p-3 rounded-lg border text-xs ${
          surface === 'dark'
            ? 'bg-red-950/50 border-red-400/35 text-red-200'
            : 'bg-red-50 border-red-300 text-red-800'
        }`}
      >
        {lang === 'bn'
          ? 'নিরাপত্তা যাচাইকরণ (Cloudflare Turnstile) কনফিগার করা হয়নি। অনুগ্রহ করে অ্যাডমিনের সাথে যোগাযোগ করুন।'
          : 'Security verification (Cloudflare Turnstile) is not configured for production.'}
      </div>
    );
  }

  if (!siteKey) {
    return null;
  }

  return (
    <div className="space-y-1.5">
      <div ref={containerRef} />
      {loadFailed && (
        <p className={`text-xs ${surface === 'dark' ? 'text-red-300' : 'text-red-700'}`}>
          {lang === 'bn'
            ? 'সিকিউরিটি চেক লোড করা যায়নি। পেজ রিলোড করে আবার চেষ্টা করুন।'
            : 'Could not load security check. Please reload and try again.'}
        </p>
      )}
    </div>
  );
}
