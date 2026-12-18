# DP Fashion — Codebase Audit & Security Walkthrough

# Security Summary

**Reviewed Files**: 48 application, worker, SQL migration, and configuration files across `src/`, `workers/`, `supabase/migrations/`, and root configs  
**Issues Resolved**: 5 (across invoice input handling, test-hook exposure, AI command boundaries, tracking endpoint validation, and staging indexing controls)

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Broken Order Prefix & Validation | `workers/index.ts`, `workers/adminApi.ts` | `workers/index.ts:880`, `workers/adminApi.ts:169` | Customer invoice downloads rejected `DP-YYYY-NNNNN` orders with HTTP 400 (accepting only legacy `FC-`), and admin invoice lookup lacked strict order-number format validation before querying. | High | Fixed | Updated both customer and admin invoice endpoints to validate `/^(DP\|FC)-[0-9]{4}-[0-9]{4,8}$/` and standardized PDF filenames to `DP-Fashion-Invoice-<orderNumber>.pdf`. |
| Unrestricted Client Test Hook | `src/lib/supabaseClient.ts` | `42` | `setTestSupabaseClient()` allowed reassigning the exported `supabase` client reference unconditionally without checking runtime environment boundaries. | High | Fixed | Restricted `setTestSupabaseClient()` so it throws an error in browser runtimes (`typeof window !== 'undefined'`), Vite production builds, or any non-test execution context. |
| AI Command & Upload Bounds | `workers/agentA.ts` | `157`, `164`, `263`, `306` | `JSON.parse` on model output threw uncaught HTTP 500 errors on malformed/fenced output; `analyze_product_image` accepted arbitrary image MIME substrings; `cms_command` did not verify model-returned `targetProductId` against fetched catalog rows and updated only `product_stock` on `update_stock`. | High | Fixed | Added fenced JSON parser returning HTTP 502 on invalid model JSON, restricted image analysis to PNG/JPEG/WEBP/GIF <= 5 MB, enforced command allowlists, verified `targetProductId` exists in `productRows`, synced both `product_stock` and `products.variants`, and logged `admin_mutation_audit`. |
| Unvalidated External Relay URL | `src/lib/metaTracking.ts` | `23`, `172` | Stape server tracking configuration accepted any URL string without validating scheme or private-network hosts prior to event relay. | Medium | Fixed | Added `normalizeStapeRelayUrl()` enforcing `https://` public origins and blocking `localhost`, loopback, link-local, and private RFC-1918 IP ranges before forwarding telemetry. |
| Staging Search Crawl Exposure | `src/lib/seo.ts` | `85`, `114`, `449` | Preview and Worker staging hostnames (`*.pages.dev`, `*.workers.dev`, `localhost`) emitted `index, follow` and permissive `robots.txt` directives. | Medium | Fixed | Added `isPreviewOrStagingOrigin()` so preview/staging origins automatically emit `noindex, nofollow` and `User-agent: *\nDisallow: /` while preserving normal indexing on custom production domains. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Server Secrets | `workers/supabaseAuth.ts`, `workers/emailService.ts`, `server.ts`, `.env.example` | `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`, `SSLCZ_STORE_PASSWD`, and `META_CAPI_ACCESS_TOKEN` remain strictly server-side and never appear in `src/` or `dist/`. |
| Checkout & Inventory Integrity | `workers/index.ts`, `supabase/migrations/003_security_and_scalability_hardening.sql` | Order totals, promo discounts, shipping fees, and variant prices are recomputed server-side inside `place_order_atomic` with `FOR UPDATE` row locks; client tampering is rejected with HTTP 400. |
| Admin Access Control & RLS | `workers/supabaseAuth.ts`, `src/lib/supabaseService.ts`, `supabase/migrations/006_rls_customer_admin_isolation.sql` | Protected `/api/admin/*` and `/api/agent-a` endpoints verify Supabase Auth JWTs, enforce confirmed emails on email fallback, reject duplicate matches and unknown roles, and enforce `auth.uid()` Row-Level Security on all admin tables (`admins_insert/update/delete_block`). |
| Payment Callback Integrity | `workers/sslcommerz.ts`, `workers/index.ts`, `supabase/migrations/008_production_readiness.sql` | Gateway callbacks re-verify amounts and transaction status via the SSLCommerz Validation API; delayed cancel/fail webhooks cannot downgrade an already `verified` paid order. |
| Image Upload & SVG Script Blocking | `workers/mediaPipeline.ts` | Validates binary file headers (PNG/JPEG/WebP), extracts width/height safely, rejects spoofed SVG/HTML payloads, and blocks uploads above 5 MB. |

---

## PoC Verification

### 1. Customer Invoice Prefix Mismatch & Admin Path Format Validation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Business Validation / Missing Path Parameter Format Guard |
| Impact | High (Customer invoice downloads for all `DP-` orders failed with HTTP 400; malformed slugs queried PostgREST unnecessarily) |
| Affected Files | `workers/index.ts:880`, `workers/adminApi.ts:169` |
| Test Scenario | `POST /api/orders/invoice` with `{"orderNumber": "DP-2026-10421", "phone": "01711223344"}` and `GET /api/admin/orders/BAD%20ID/invoice` |

#### How It Was Fixed
Both handlers now enforce the unified `/^(DP|FC)-[0-9]{4}-[0-9]{4,8}$/` pattern matching `generateOrderNumber()`, returning `400` immediately for malformed identifiers and streaming `DP-Fashion-Invoice-DP-2026-10421.pdf` for authorized `DP-` and `FC-` orders.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/orders/invoice` receives `DP-2026-10421` + phone `01711223344` | Enters `handleOrderInvoicePdf()` at `workers/index.ts:862` |
| 2 | `workers/index.ts:880` checks `/^(DP|FC)-[0-9]{4}-[0-9]{4,8}$/.test(orderNumber)` | Passes validation; queries order & verifies phone match at `909-917` |
| 3 | `GET /api/admin/orders/BAD%20ID/invoice` enters `workers/adminApi.ts:167` | Rejected cleanly at line `170` with HTTP `400` before querying Supabase |

#### Conclusion
**Fix Verified** — Authorized `DP-` and legacy `FC-` customer/admin PDF invoices succeed while malformed order numbers fail early with HTTP `400`.

---

### 2. Client Test Hook Blocked in Browser & Production Contexts

#### Summary
| Field | Value |
|---|---|
| Issue Type | Privileged Test Helper Exposure |
| Impact | High |
| Affected File | `src/lib/supabaseClient.ts:42` |
| Test Scenario | Calling `setTestSupabaseClient(mockClient)` when `globalThis.window` exists or outside Node.js test execution |

#### How It Was Fixed
Added an explicit runtime gate inside `setTestSupabaseClient()` rejecting calls whenever `typeof window !== 'undefined'`, `import.meta.env.PROD` / `VITE_ENVIRONMENT === 'production'`, `ENVIRONMENT === 'production'`, or Node test context markers are absent.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Test executes `setTestSupabaseClient(null)` inside Node `--test` with simulated `window = {}` | Enters `setTestSupabaseClient()` at `src/lib/supabaseClient.ts:42` |
| 2 | `isBrowserRuntime` evaluates `true` at line `43` | Guard fails closed |
| 3 | Throws `Error('setTestSupabaseClient is restricted to Node.js test environments.')` at line `64` | **Handled Safely** |

#### Conclusion
**Fix Verified** — `setTestSupabaseClient()` works in Node.js automated tests and cannot be invoked inside browser sessions or production bundles.

---

### 3. Admin AI Agent Command Verification & SVG Rejection

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated AI Command Target & Unbounded Image MIME Check |
| Impact | High |
| Affected File | `workers/agentA.ts:164-342` |
| Test Scenario | `POST /api/agent-a` with `imageBase64: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="` and `cms_command` returning unknown `targetProductId: "prod-does-not-exist"` or invalid JSON |

#### How It Was Fixed
Added strict MIME allowlisting (`image/png`, `image/jpeg`, `image/webp`, `image/gif`), 5 MB base64 cap, fenced JSON safe parsing (`502` on malformed model output), command allowlisting, catalog membership verification for `targetProductId`, dual-table stock sync (`product_stock` + `products.variants`), and audit logging.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | SVG data URL arrives at `analyze_product_image` (`workers/agentA.ts:160`) | Rejected with HTTP `400` at lines `188-193` |
| 2 | Model returns malformed string `'not valid json {'` | `parseAgentJson` returns `null`; returns HTTP `502` safely |
| 3 | Model emits `targetProductId: "prod-does-not-exist"` for `update_price` | Catalog lookup fails at `workers/agentA.ts:294`; aborts with `executed: false` |
| 4 | Valid `update_stock` runs for `prod-1` | Updates both `product_stock` and `products.variants` and emits `admin_mutation_audit` |

#### Conclusion
**Fix Verified** — Admin AI operations cannot inject SVG payloads, crash on malformed model output, mutate unverified product IDs, or leave stock tables out of sync.

---

### 4. Staging Origin Crawl Protection & Stape HTTPS Validation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Staging Indexing Leakage / Unvalidated Telemetry Relay Target |
| Impact | Medium |
| Affected Files | `src/lib/seo.ts:85-115,449`, `src/lib/metaTracking.ts:23-47` |
| Test Scenario | `injectSeoIntoHtml` / `buildRobotsTxt` against `https://dp-studio-store-front.dpstudio-soft.workers.dev` and `normalizeStapeRelayUrl("https://169.254.169.254/latest")` |

#### How It Was Fixed
`isPreviewOrStagingOrigin()` enforces `noindex, nofollow` and `Disallow: /` across `.workers.dev`, `.pages.dev`, `.run.app`, and `localhost`. `normalizeStapeRelayUrl()` rejects non-HTTPS URLs and loopback/private/link-local hosts.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Staging request for `https://dp-studio-store-front.dpstudio-soft.workers.dev/` arrives at `buildRouteSeo` & `buildRobotsTxt` | Emits `noindex, nofollow` and `User-agent: *\nDisallow: /` |
| 2 | Link-local Stape URL `https://169.254.169.254/latest` passed to `normalizeStapeRelayUrl` | Blocked at `src/lib/metaTracking.ts:41` (returns `""`) |

#### Conclusion
**Fix Verified** — Staging hosts stay hidden from search crawlers and Stape server beacons only target valid public HTTPS origins.
