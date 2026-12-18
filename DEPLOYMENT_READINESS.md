# DP Fashion — Deployment Readiness & Launch Gate Report

**Project:** DP Fashion (`New Digital Point`)  
**Worker Name:** `dp-studio-store-front` (`wrangler.jsonc`)  
**Supabase Project Reference:** `tyeebvrgypbjcuivyezz`  
**Designated Initial Super Admin:** `sakib.trisutro@gmail.com`  
**Status Snapshot:** Codebase verified locally; external Cloudflare, Supabase SQL, DNS, and payment/ad credentials remain unapplied/unverified in this container.

---

## 1. Executive Launch Gate Summary

| Readiness Category | Status | Summary |
|---|---|---|
| Frontend Build & TypeScript | **READY IN CODE** | `npm run lint` (`0` errors) and `npm run build` (`vite build`) pass cleanly. |
| Automated Test Suite | **READY IN CODE** | `npm test` runs **72 unit/integration tests** (`72 pass, 0 fail`) using mocked Supabase/provider responses. |
| Dependency Security | **READY IN CODE** | `bun audit` reports `0` known vulnerabilities across lockfile packages. |
| Mock Mode Fail-Closed Guard | **READY IN CODE** | `ENVIRONMENT=production` + `ENABLE_MOCK_FALLBACK=false` blocks all demo tokens, mock seeds, and `setTestSupabaseClient()` overrides. |
| Supabase Migrations & RLS | **REQUIRES MANUAL DB OPS** | Migrations `001`–`009` are authored and hardened (`009_super_admin_bootstrap_hardening.sql` secures one-time Super Admin bootstrap), but live DB schema execution and `public.admins.uid` alignment must be verified in Supabase SQL Editor. |
| Cloudflare Worker & Deployment Config | **READY FOR STAGE 2 DEPLOY** | `wrangler.jsonc` preserves `APP_URL="https://dpfashion.com"`, configures `EMAIL_FROM="no-reply@mail.trisutro.bond"` / `EMAIL_SENDER_NAME="DP Fashion"`, removes redundant `run_worker_first` routes, and validates with `npx wrangler deploy --dry-run`. |
| Resend & Supabase Auth SMTP | **REQUIRES EXTERNAL CREDENTIALS & DNS** | Resend REST integration (`workers/emailService.ts`) emits `DP Fashion <no-reply@mail.trisutro.bond>`; DNS verification for `mail.trisutro.bond` (SPF/DKIM/DMARC), `RESEND_API_KEY`, and Supabase Custom SMTP (`smtp.resend.com`) require live dashboard setup. |
| SSLCommerz Card / Gateway | **IMPLEMENTED — NOT VERIFIED LIVE** | Server session + IPN validation (`workers/sslcommerz.ts`) is wired; sandbox/live store credentials and live IPN callbacks are untested externally. |
| Tracking (Meta CAPI / GTM / GA4 / TikTok / Stape) | **READY IN CODE — REQUIRES IDS** | Consent-gated scripts and server relays are implemented (browser `Purchase` `event_id` aligned to `fc-purchase-<orderNumber>` for CAPI deduplication); requires verified Meta Pixel/CAPI tokens, GTM/GA4 IDs, TikTok Pixel ID, and HTTPS Stape container URL. |
| Placeholder Storefront Contact & Social Data | **ACTION REQUIRED BEFORE GO-LIVE** | Default CMS seed contains placeholder values (`https://www.facebook.com/`, `https://www.instagram.com/`, `+8801700000000`, `hello@dpfashion.example`) that should be replaced via Admin CMS before public traffic. |

---

## 2. Hard Launch Blockers (Must Complete Before Switching Custom Domain DNS)

1. **Apply & Verify Migrations `001`–`009` in Supabase (`tyeebvrgypbjcuivyezz`):** Confirm `initialize_first_super_admin(uuid, text)`, `save_product_atomic`, `place_order_atomic`, `order_tracking`, `email_logs`, `payment_transactions`, and `fuglu-media` storage bucket + RLS policies are active (see `SUPABASE_MIGRATION_CHECKLIST.md`).
2. **Verify `public.admins` UID Alignment & Bootstrap Secret:** Set `INITIAL_SUPER_ADMIN_EMAIL` (`sakib.trisutro@gmail.com`) via `wrangler secret put`, confirm `sakib.trisutro@gmail.com` exists with verified email in `auth.users`, and activate primary Super Admin via `/admin` (`POST /api/admin/bootstrap-super-admin`) so `public.admins.uid = auth.users.id`.
3. **Verify Resend DNS (`mail.trisutro.bond`) & Supabase Custom SMTP:** Publish Resend SPF/DKIM/DMARC records on `trisutro.bond`, confirm `mail.trisutro.bond` is Verified in Resend, and enable Custom SMTP (`smtp.resend.com`, sender `no-reply@mail.trisutro.bond`, name `DP Fashion`) in Supabase Auth.
4. **Provision Cloudflare Worker Secrets (`wrangler secret put`):** Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `INITIAL_SUPER_ADMIN_EMAIL`, `GEMINI_API_KEY`, `TURNSTILE_SECRET_KEY`, `RESEND_API_KEY`, `SSLCZ_STORE_ID`, `SSLCZ_STORE_PASSWD`, `META_CAPI_ACCESS_TOKEN`.
5. **Confirm Production Origin & Env Config (`wrangler.jsonc`):** Keep `APP_URL="https://dpfashion.com"`, `ALLOWED_ORIGINS="https://dpfashion.com,https://www.dpfashion.com"`, `STAGING_HOSTNAMES=""`, `EMAIL_FROM="no-reply@mail.trisutro.bond"`, `EMAIL_SENDER_NAME="DP Fashion"`, `ENVIRONMENT="production"`, `ENABLE_MOCK_FALLBACK="false"`.
6. **Replace Placeholder CMS Business Links:** Log in to `/admin` -> **Site CMS** and update official Facebook URL, Instagram URL, WhatsApp number, contact email, bKash/Nagad/Rocket merchant numbers (if enabled), and factory address.
7. **Confirm Cloudflare `RATE_LIMITER` Binding:** Verify namespace `1001` rate limiter is active in Cloudflare dashboard (production auth/checkout/bootstrap endpoints fail closed with HTTP 503 if `RATE_LIMITER` is missing).

---

## 3. Non-Blocking Caveats & Architecture Notes

- **Staging & Preview Crawl Protection:** Staging hosts (`*.pages.dev`, `*.workers.dev`, `*.run.app`, `localhost`) automatically emit `noindex, nofollow` and `Disallow: /` in `/robots.txt` so staging deployments do not pollute search indexes.
- **Edge Worker & Node SSR SEO Injection:** Both Cloudflare Worker (`workers/index.ts` via `wrangler.jsonc` `run_worker_first` with static-asset exclusions) and Node SSR (`server.ts`) run `renderDynamicSeoHtml` (`workers/seoHtml.ts`) on HTML document routes to serve per-route `<title>`, `<meta name="description">`, `<link rel="canonical">`, OpenGraph, JSON-LD, staging `noindex, nofollow`, and HTTP `404` before client hydration.
- **Legacy Unused Folder (`/server`):** A legacy `/server` directory remains in the repository tree for reference only and is not imported by `src/`, `workers/`, `server.ts`, or `package.json` scripts.
- **Bundle Size Optimization Opportunity:** `dist/assets/index-*.js` builds at ~910 kB (~251 kB gzipped). Build succeeds cleanly; additional manual chunk splitting can be added post-launch if desired.
