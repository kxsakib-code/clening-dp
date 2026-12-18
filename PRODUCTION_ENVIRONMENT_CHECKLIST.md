# DP Fashion — Environment Variable & Secret Inventory

Configure secrets strictly inside **Cloudflare Workers Secrets**, public runtime vars inside **`wrangler.jsonc` (`vars`)**, and public frontend build flags inside **Vite build environment (`VITE_*`)**. Never place backend secrets into `VITE_*` variables or Git commits.

---

## 1. Complete Variable & Secret Inventory

| Variable Name | Purpose | Required | Runtime | Scope | Provider | Where Configured | Verification Method |
|---|---|---|---|---|---|---|---|
| `VITE_ENVIRONMENT` | Enables/locks client preview/mock UI gates (`production` disables mock) | Yes | Frontend (build) | Public | Cloudflare / Vite | Build env / `.env` | `grep` built bundle confirms production behavior |
| `VITE_ENABLE_MOCK_FALLBACK` | Client mock store toggle (must be `false` in production) | Yes | Frontend (build) | Public | Cloudflare / Vite | Build env / `.env` | Unit tests (`mockSecurity.test.ts`) + login screen check |
| `VITE_APPROVED_PREVIEW_HOSTS` | Optional staging host override allowlist | Optional | Frontend (build) | Public | Cloudflare / Vite | Preview build env only | Empty in production |
| `VITE_STAGING_HOSTNAMES` | Optional custom staging hostnames for client `noindex` tag sync (leave empty `""` in production) | Optional | Frontend (build) | Public | Cloudflare / Vite | Build env / `.env` | Empty (`""`) in production |
| `VITE_SUPABASE_URL` | Supabase REST/Auth endpoint (`https://tyeebvrgypbjcuivyezz.supabase.co`) | Yes | Frontend (build) | Public | Supabase | Build env / `.env` | Network panel `/auth/v1/*` requests |
| `VITE_SUPABASE_ANON_KEY` | Supabase public anonymous key enforced by RLS | Yes | Frontend (build) | Public | Supabase | Build env / `.env` | Supabase Auth sign-in succeeds |
| `VITE_TURNSTILE_SITE_KEY` | Cloudflare Turnstile widget site key | Yes (prod) | Frontend (build) | Public | Cloudflare | Build env / `.env` | Checkout/contact Turnstile widget renders |
| `VITE_META_PIXEL_ID` | Default Meta Pixel ID fallback | Optional | Frontend (build) | Public | Meta | Build env / Admin Integrations | Consent-gated pixel loads |
| `VITE_GTM_CONTAINER_ID` | Default GTM container fallback | Optional | Frontend (build) | Public | Google | Build env / Admin Integrations | Consent-gated `gtm.js` loads |
| `ENVIRONMENT` | Enforces fail-closed prod rate limiter, HTTPS checks & zero mock fallback | Yes | Worker (runtime) | Non-secret var | Cloudflare Worker | `wrangler.jsonc` `vars` | `productionReadiness.test.ts` & staging header/503 checks |
| `ENABLE_MOCK_FALLBACK` | Disables Worker mock seeds when `"false"` | Yes | Worker (runtime) | Non-secret var | Cloudflare Worker | `wrangler.jsonc` `vars` | Must equal `"false"` in `wrangler.jsonc` |
| `APP_URL` | Canonical storefront origin (`https://dpfashion.com`) — never set to `trisutro.bond` | Yes | Worker (runtime) | Non-secret var | Cloudflare Worker | `wrangler.jsonc` `vars` | Preserved at `https://dpfashion.com` |
| `STAGING_HOSTNAMES` | Comma-separated custom staging hostnames forced to `noindex` / `Disallow: /` (empty `""` for prod) | Optional | Worker (runtime) | Non-secret var | Cloudflare Worker | `wrangler.jsonc` `vars` | `GET /robots.txt` + `<meta name="robots">` |
| `ALLOWED_ORIGINS` | Comma-separated strict CORS allowlist (`https://dpfashion.com,https://www.dpfashion.com`) | Recommended | Worker (runtime) | Non-secret var | Cloudflare Worker | `wrangler.jsonc` `vars` | Cross-origin preflight test |
| `EMAIL_FROM` | Verified Resend sender (`no-reply@mail.trisutro.bond`) | Yes | Worker (runtime) | Non-secret var | Resend | `wrangler.jsonc` `vars` | `formatResendFromHeader()` & `GET /api/health` |
| `EMAIL_SENDER_NAME` | Email From display name (`DP Fashion`) | Yes | Worker (runtime) | Non-secret var | Resend | `wrangler.jsonc` `vars` | Emits `DP Fashion <no-reply@mail.trisutro.bond>` |
| `GEMINI_MODEL` | Override Gemini model (defaults to `gemini-4-hydrogen`) | Optional | Worker (runtime) | Non-secret var | Google Gemini | `wrangler.jsonc` `vars` | `GET /api/health` (`geminiModel`) |
| `SSLCZ_SANDBOX` | `"true"` for SSLCommerz sandbox, `"false"` for live gateway | Yes | Worker (runtime) | Non-secret var | SSLCommerz | `wrangler.jsonc` `vars` / Dashboard | `GET /api/health` (`sslcommerz.sandbox`) |
| `APPROVED_PREVIEW_HOSTS` | Server preview host allowlist (never set custom prod domain here) | Optional | Worker (runtime) | Var / Secret | Cloudflare Worker | Staging preview only | Leave unset in production |
| `SUPABASE_URL` | Server-side Supabase REST/Auth URL | Yes | Worker (runtime) | Secret | Supabase | `wrangler secret put` | `/api/storefront` live catalog read |
| `SUPABASE_ANON_KEY` | Server-side Supabase anon key for JWT verification | Yes | Worker (runtime) | Secret | Supabase | `wrangler secret put` | `/api/admin/*` JWT auth verification |
| `SUPABASE_SERVICE_ROLE_KEY` | Privileged Supabase service-role key (RPCs, orders, CAPI, logs, Super Admin bootstrap) | Yes | Worker (runtime) | **Secret** | Supabase | `wrangler secret put` | Checkout + Super Admin bootstrap validation |
| `INITIAL_SUPER_ADMIN_EMAIL` | Exact verified email permitted for one-time Super Admin bootstrap when `public.admins` is empty (`sakib.trisutro@gmail.com`) | Yes (bootstrap) | Worker (runtime) | **Secret** | DP Fashion Auth | `wrangler secret put` | `POST /api/admin/bootstrap-super-admin` |
| `GEMINI_API_KEY` | Google AI Studio key for Agent A & Agent B | Yes | Worker (runtime) | **Secret** | Google Gemini | `wrangler secret put` | Agent A `test_connection` / Agent B chat |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile server verification secret | Yes (prod) | Worker (runtime) | **Secret** | Cloudflare | `wrangler secret put` | Checkout fails closed without valid token |
| `RESEND_API_KEY` | Resend transactional email API key | Yes | Worker (runtime) | **Secret** | Resend | `wrangler secret put` | `GET /api/health` (`emailConfigured: true`) |
| `SSLCZ_STORE_ID` | SSLCommerz merchant store ID | Yes (card) | Worker (runtime) | **Secret** | SSLCommerz | `wrangler secret put` | `GET /api/health` (`sslcommerz.configured`) |
| `SSLCZ_STORE_PASSWD` | SSLCommerz merchant store password | Yes (card) | Worker (runtime) | **Secret** | SSLCommerz | `wrangler secret put` | Server validation IPN check |
| `META_PIXEL_ID` | Server-side Meta Dataset / Pixel ID | Yes (ads) | Worker (runtime) | Var / Secret | Meta | `wrangler secret put` | Server CAPI event relay |
| `META_CAPI_ACCESS_TOKEN` | Meta System User / Conversions API token | Yes (ads) | Worker (runtime) | **Secret** | Meta | `wrangler secret put` | Meta Events Manager Test/Live feed |
| `META_TEST_EVENT_CODE` | Temporary Meta test event code (**delete before live traffic**) | Temporary | Worker (runtime) | Secret | Meta | `wrangler secret put` | Verify `npx wrangler secret delete META_TEST_EVENT_CODE` |
| `POSTMARK_SERVER_TOKEN` | Optional fallback email provider token | Optional | Worker (runtime) | **Secret** | Postmark | `wrangler secret put` | Leave unset when using Resend |
| `EMAIL_WEBHOOK_URL` | Optional webhook fallback for transactional email | Optional | Worker (runtime) | **Secret** | Custom | `wrangler secret put` | Leave unset when using Resend |

---

## 2. Environment Boundary & Lockfile Security Checklist

- [ ] `.env` is ignored by `.gitignore` and never tracked in Git.
- [ ] `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `RESEND_API_KEY`, `SSLCZ_STORE_PASSWD`, `TURNSTILE_SECRET_KEY`, and `META_CAPI_ACCESS_TOKEN` appear **zero** times in `src/` or `dist/`.
- [ ] Client-side test hook `setTestSupabaseClient()` throws outside Node.js test environments and never runs in browser bundles.
- [ ] Bun `postinstall` warning for `esbuild` on Cloudflare Builds is expected and non-blocking; do **not** add `trustedDependencies` blindly.
