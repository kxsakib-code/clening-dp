# DP Fashion — External Integration & Credentials Setup Checklist

This checklist separates **implemented code** from **external provider onboarding, DNS verification, and live credential testing** across every third-party integration in **DP Fashion**.

*(See `EMAIL_CONFIGURATION.md` and `/setup-instructions/03-meta-pixel-and-capi-configuration.txt` for detailed step-by-step walkthroughs.)*

---

## 1. Resend Email & Supabase Auth Custom SMTP

- **Implemented in Code (`workers/emailService.ts`):** Sends order confirmation, payment confirmation, status update, and cancellation emails via Resend (`https://api.resend.com/emails`) using configurable `EMAIL_FROM`, `EMAIL_SENDER_NAME`, and `APP_URL`, logging delivery status to `email_logs`.
- **External Setup Required (Not Executed Here):**
  - [ ] Purchase/connect custom domain and add it in **Resend -> Domains**.
  - [ ] Publish exact Resend **SPF** (`TXT`) and **DKIM** (`CNAME`) DNS records generated for your Resend account (never invent DNS strings).
  - [ ] Publish initial safe **DMARC** monitoring record (`v=DMARC1; p=none; rua=mailto:dmarc@<your-domain>; pct=100`), escalating to `p=quarantine` / `p=reject` only after alignment passes.
  - [ ] Update `EMAIL_FROM` in `wrangler.jsonc` / Worker env to `orders@<your-verified-domain>` and set `RESEND_API_KEY` via `wrangler secret put RESEND_API_KEY`.
  - [ ] Enable **Custom SMTP** in **Supabase -> Authentication -> SMTP Settings** (`smtp.resend.com`, port `465`/`587`, username `resend`, password `<RESEND_API_KEY>`, verified sender email) for signup confirmation and password reset emails.
  - [ ] Verify end-to-end inbox receipt with a real test signup and order (`NOT VERIFIED LIVE` in local container).

---

## 2. SSLCommerz Payment Gateway (Sandbox -> Live)

- **Implemented in Code (`workers/sslcommerz.ts`, `workers/index.ts`):** Initiates server-side sessions (`awaiting_gateway`), validates IPN/callback transactions via SSLCommerz Validation API, updates `orders` & `payment_transactions` idempotently, and prevents delayed cancel/fail callbacks from downgrading verified paid orders.
- **External Setup Required:**
  - [ ] Register merchant account at SSLCommerz and configure callback/IPN URLs:
    - `https://<your-domain>/api/payments/sslcommerz/success`
    - `https://<your-domain>/api/payments/sslcommerz/fail`
    - `https://<your-domain>/api/payments/sslcommerz/cancel`
    - `https://<your-domain>/api/payments/sslcommerz/ipn`
  - [ ] Bind `SSLCZ_STORE_ID` and `SSLCZ_STORE_PASSWD` as Worker secrets, starting with `SSLCZ_SANDBOX="true"`.
  - [ ] Complete sandbox card/MFS test checkout and verify IPN transitions status from `awaiting_gateway` -> `verified`.
  - [ ] Switch `SSLCZ_SANDBOX="false"` and swap to live SSLCommerz credentials for production launch.
  - [ ] Configure manual bKash / Nagad / Rocket numbers in **Admin Portal -> Payments** if accepting manual MFS verification alongside COD.

---

## 3. Cloudflare Turnstile Bot Protection

- **Implemented in Code (`src/components/TurnstileWidget.tsx`, `workers/index.ts`):** Enforces server verification on `POST /api/orders/place` and `POST /api/support/ticket` when in production.
- **External Setup Required:**
  - [ ] Create a Turnstile widget in Cloudflare Dashboard covering your custom domain and staging hostname.
  - [ ] Set `VITE_TURNSTILE_SITE_KEY` in frontend build env and `TURNSTILE_SECRET_KEY` via `wrangler secret put TURNSTILE_SECRET_KEY`.

---

## 4. Meta Business Portfolio, Pixel & Conversions API (CAPI)

- **Implemented in Code (`src/lib/metaTracking.ts`, `workers/metaCapi.ts`):** Consent-gated browser `fbq` + server CAPI relay sharing deterministic/unique `event_id` deduplication, reading authoritative DB `total_bdt` for `Purchase` events, and blocking duplicates (`capi_purchase_sent_at`).
- **External Setup Required:**
  - [ ] Enter `Meta Business ID` and `Meta Pixel ID` in **Admin Portal -> Integrations** (or `VITE_META_PIXEL_ID` + `META_PIXEL_ID`).
  - [ ] Generate a Conversions API access token in Meta Events Manager and bind via `wrangler secret put META_CAPI_ACCESS_TOKEN`.
  - [ ] Temporarily set `META_TEST_EVENT_CODE` via `wrangler secret put META_TEST_EVENT_CODE`, verify deduplicated browser + server events (`ViewContent`, `AddToCart`, `InitiateCheckout`, `Purchase`) in Meta Test Events, then **delete `META_TEST_EVENT_CODE`** before production campaigns.

---

## 5. Google Tag Manager (GTM), GA4, Stape Server-Side GTM & TikTok Pixel

- **Implemented in Code (`src/lib/metaTracking.ts`, `src/components/AdminPortal.tsx`):**
  - Consent-gated GTM (`GTM-*`), GA4 (`G-*`), and TikTok Pixel (`ttq` -> `ViewContent`, `AddToCart`, `InitiateCheckout`, `CompletePayment`, `Search`, `SubmitForm`).
  - Consent-gated HTTPS Stape server-side GTM relay (`normalizeStapeRelayUrl` enforces `https://` public hosts, sharing `event_id` with `dataLayer` and Meta/TikTok pixels).
- **External Setup Required:**
  - [ ] Configure `gtmContainerId`, `ga4MeasurementId`, `tiktokPixelId` + `tiktokAdsEnabled`, and HTTPS `stapeServerUrl` inside **Admin Portal -> Integrations**.
  - [ ] Verify Stape sGTM container receives `event_id` deduplication payloads and forwards server-side events in GTM Preview mode.

---

## 6. Storefront CMS Contact & Social Media Cleanup (Before Launch)

Replace placeholder default values seeded in `src/lib/defaultSeed.ts` via **Admin Portal -> Site CMS**:

- [ ] Replace `facebookUrl` placeholder (`https://www.facebook.com/`) with the official DP Fashion Facebook page URL.
- [ ] Replace `instagramUrl` placeholder (`https://www.instagram.com/`) with the official DP Fashion Instagram handle URL.
- [ ] Replace `whatsappNumber` placeholder (`+8801700000000`) with the real DP Fashion retail/wholesale WhatsApp number.
- [ ] Replace `contactEmail` (`hello@dpfashion.example`) and `contactPhone` (`+880 1700-000000`) with real verified business contact details.
