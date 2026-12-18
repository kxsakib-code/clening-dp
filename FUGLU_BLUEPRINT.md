# FUGLU COLLECTION — CANONICAL PROJECT BLUEPRINT & GOVERNANCE

> **Status:** Single Source of Truth · Updated after Visual Design, UX & Admin CMS Studio Upgrade  
> **Brand:** ফুগলু কালেকশন / Fuglu Collection  
> **Market:** Bangladesh Premium Fashion, Footwear & Beauty E-Commerce

---

## A. Project Identity & Confirmed Business Rules

| Rule / Attribute | Canonical Specification |
| --- | --- |
| **Brand Name** | **Fuglu Collection (ফুগলু কালেকশন)** |
| **Business Independence** | Completely independent from Digital Point Fashion (brand, catalog, CMS, auth, database, and UI). |
| **Target Market & Currency** | Bangladesh online luxury shopper market · Primary currency **BDT (`৳` / `BDT`)** formatted with `tabular-nums`. |
| **Primary Product Categories (Fixed Core)** | 1. **Unstitched Dress / Three-Piece** (`cat-unstitched`) — combined single category<br>2. **Footwear** (`cat-footwear`)<br>3. **Cosmetics** (`cat-cosmetics`) |
| **Category Expandability** | Admin CMS supports adding, editing, reordering, and deleting additional categories dynamically while preserving the three core categories. |
| **Language Support** | Bilingual **Bengali (`bn`, default)** and **English (`en`)** switcher across storefront, checkout, customer portal, info pages, and admin tools. |
| **Authentication Separation** | Dedicated Customer Auth (`CustomerPortal`, `fuglu_customer_session` cookie / JWT) strictly separated from Dedicated Admin CMS Auth (`AdminPortal`, `fuglu_admin_session` cookie / JWT / `ADMIN_PASSCODE`). |
| **Official Brand Mark** | Preserved `BrandLogoMark` circular monogram (`FU` / CMS-configured logo upload via `/api/admin/upload`). |
| **Truthful Storefront Policy** | No fabricated customer reviews, ratings, testimonials, artificial urgency timers, sales volume claims, or fake payment/delivery guarantees. |

---

## B. Approved Design Blueprint

1. **Aesthetic Direction:** **Nocturnal Luxury Atelier** — deep obsidian slate surfaces, warm silk ivory editorial typography, and burnished rose-copper accents crafted for Bangladeshi luxury fashion, artisan footwear, and cosmetics.
2. **Color Architecture (60-30-10):**
   - **60% Deep Canvas:** `#0B1211` (`--bg-canvas`) with radial ambient header/hero glow.
   - **30% Elevated Atelier Surfaces:** `#121C1A` (`--bg-surface`), `#172422` (`--bg-surface-elevated`), hairline `#F4EFE6/12` borders (`--border-hairline`).
   - **10% Burnished Rose-Copper Accent:** `#CE8B73` (hover `#DF9E87`, border `#CE8B73/35`) reserved for primary CTAs, active navigation markers, pricing highlights, and campaign eyebrows.
   - **Typography Ink:** `#F4EFE6` primary Silk Ivory, `#A9A297` Warm Stone secondary metadata.
3. **Typography & Bilingual Harmony:**
   - Display Headings: `Cormorant Garamond` (Latin) paired with `Hind Siliguri` (Bengali) with balanced `line-height: 1.24` (`html[lang="bn"] h1, h2, h3, .font-display`) so Bengali vowel marks (*matras*) never clip.
   - UI / Body: `Plus Jakarta Sans` + `Hind Siliguri`.
   - Prices, SKUs, Orders, Metrics: `JetBrains Mono` / `tabular-nums` (`.font-mono-num`).
4. **2.5D Depth, Tactile Motion & Accessibility:**
   - Controlled hero parallax offset (`ParallaxAtelierFrame`) framing the campaign photography with an offset copper hairline border.
   - Pointer-based subtle 3D showcase card tilt (`TiltShowcaseCard`), automatically disabled on coarse/touch pointers (`pointer: coarse`).
   - Consistent gallery image crossfade (`MediaImage` primary/secondary swap on hover + `zoomOnHover`), smooth `AnimatePresence` modal/drawer/accordion transitions (`ATELIER_EASE: [0.16, 1, 0.3, 1]`), and full `prefers-reduced-motion` parity via `<MotionConfig reducedMotion="user">`.
   - Below-the-fold `SectionReveal` / `StaggerGroup` animations begin visible (`opacity: 0.92`) with subtle upward settle (`10–14px`) so content is never stranded invisible across viewports or scroll jumps.
5. **Zero-Pill Metadata Discipline:** Static metadata (category labels, stock status, discounts, order status) renders as clean inline typographic strings or hairline architectural indices (`01`, `02`, `03`) rather than rounded pill badges.

---

## C. Current Implementation Snapshot

### Frontend Stack (`src/`)
- **Framework:** React `19.0.1`, TypeScript, Vite `8.3.0`, Tailwind CSS `v4.3.3` (`@tailwindcss/vite`), `motion` `12.23.24`, `lucide-react`.
- **Core Modules:**
  - `src/index.css` — CSS custom properties, bilingual Bengali typography rules, `.atelier-panel`, `.atelier-input`, `.atelier-btn-primary`, `.atelier-btn-secondary`, `.atelier-surface-glow`, `.atelier-frame-depth`, print invoice styles.
  - `src/App.tsx` — Top announcement bar, utility strip, sticky header + mobile slide-down menu, editorial hero, 3-category showcase, featured products grid, atelier delivery/payment overview, curated shop filter/search/sort catalog, routing (`home`, `shop`, `promo`, `about`, `faq`, `contact`, `track`, `privacy`, `terms`, `account`, `admin`), footer, modal & cart orchestration.
  - `src/components/MediaImage.tsx` — Portrait `4:5` framing, lazy loading, hover secondary-image crossfade, hover zoom, broken-image fallback handling.
  - `src/components/MotionPrimitives.tsx` — `BrandLogoMark`, `SectionReveal`, `StaggerGroup`, `StaggerItem`, `ParallaxAtelierFrame`, `TiltShowcaseCard`.
  - `src/components/ProductDetailModal.tsx` — Gallery thumbnails + animated crossfade, variant/size/shade switcher (`priceDeltaBDT` + stock), quantity controls, sticky mobile bottom purchase bar, `Escape`/backdrop dismiss.
  - `src/components/CartDrawer.tsx` — Slide-over drawer with animated free-delivery progress bar, thumbnail rows, quantity adjustment, Dhaka/Outside Dhaka summary.
  - `src/components/CheckoutModal.tsx` — Compact itemized summary, numbered steps (`01` Delivery Details, `02` Shipping Zone, `03` Payment Method), bKash/Nagad/Rocket TrxID inputs, printable confirmation invoice.
  - `src/components/InfoPages.tsx` — `PromoLandingView` + `StaticInfoPages` (`about`, `faq` with animated accordion, `contact`, `track`, `privacy`, `terms`).
  - `src/components/CustomerPortal.tsx` — Customer login/register switcher, saved delivery profile editor, order history readout.
  - `src/components/AIConciergeWidget.tsx` — Floating Agent B customer assistant with `AnimatePresence` dialog, optional phone last-4 verification, direct WhatsApp/Messenger/Facebook links.
  - `src/components/AdminPortal.tsx` — Admin Auth Gate + responsive Desktop Sticky Sidebar / Mobile Scrollable Tab Workspace (`Orders & Inbox`, `Site, Logo & FAQ`, `Categories & Products`, `Promo Funnels`, `Payment Config`, `Meta / GTM / TikTok`, `AI & Agents`).
  - `src/components/admin/AdminPaymentsSection.tsx` — Per-method CMS controls (`cod`, `bkash`, `nagad`, `rocket`, `card`) with manual vs merchant API status transparency.
  - `src/components/admin/AdminAgentSection.tsx` — Multi-provider LLM runtime form, **Agent B** Customer Service governance, **Agent A** Website Management 9-permission matrix + console + Pending High-Risk Approvals + Audit Log, and Copy/Reel Studio.

### Backend Stack (`server.ts`, `server/`)
- **Server:** Express `4.21.2` + Vite middleware (`tsx server.ts` on port `3000`).
- **Persistence:** JSON file store (`data/fuglu-store.json`, seeded from `server/seedData.ts` via `server/store.ts`).
- **Security & Auth (`server/auth.ts`, `server/rateLimit.ts`):** Scrypt password hashing, HMAC-signed HTTP-only cookies & Bearer tokens, strict customer vs admin role guards, rate limiters (`authLimiter`, `aiLimiter`, `publicWriteLimiter`), URL SSRF validation (`isValidPublicHttpUrl`, `isSafeMediaUrl`), local media upload (`POST /api/admin/upload` -> `/public/uploads/`).
- **AI & Dual Agents (`server/aiRouter.ts`, `server/agentTools.ts`):**
  - Multi-provider server router supporting Google Gemini (`@google/genai`), Self-Hosted Open-Weight LLMs, OpenAI-Compatible, Anthropic-Compatible, and custom webhooks.
  - **Agent B (Customer Service):** Read-only grounded catalog, FAQ, and verified order lookup (session or Order # + last 4 phone digits).
  - **Agent A (Website Management):** Admin-authenticated permission matrix (`read_only` through `full_approved_website_management`), natural-language command parser, approval queue gating for high-risk actions, and audit log trail.

---

## D. Approved Blueprint vs Current Implementation Comparison

| Area | Approved Blueprint Requirement | Current Implementation Status | Alignment |
| --- | --- | --- | --- |
| **Visual Identity & Dark Palette** | `#0B1211` / `#121C1A` / `#F4EFE6` / `#CE8B73` luxury theme + bilingual BN/EN typography | Implemented in `src/index.css` & all components; Bengali display `line-height: 1.24` applied | **Aligned** |
| **3 Core Categories + Expandable CMS** | Combined Unstitched Dress / Three-Piece, Footwear, Cosmetics + Admin add/edit/delete | Seeded & enforced in UI (`01–03`) + full CRUD in `AdminPortal` & `server.ts` | **Aligned** |
| **Storefront & Shopping Flows** | Editorial Hero, Shop filter/search/sort, 4:5 portrait cards, PDP modal, Cart drawer, Checkout & Invoice | Redesigned in `App.tsx`, `ProductDetailModal`, `CartDrawer`, `CheckoutModal` | **Aligned** |
| **Mobile Experience** | Slide-down nav drawer, `44px+` touch targets, sticky PDP bar, responsive grids | Implemented in Header, PDP sticky bar, Hero index, Admin horizontal tabs | **Aligned** |
| **Admin CMS & Dual Agent Studio** | Sidebar SaaS shell, CMS forms, Multi-variant/image product editor, explicit Agent A vs Agent B separation | Implemented in `AdminPortal.tsx`, `AdminPaymentsSection.tsx`, `AdminAgentSection.tsx` | **Aligned** |
| **Automated Payment Gateways** | Transparent manual TrxID collection now; real SSLCommerz / Merchant API readiness | UI/schema ready; live merchant HTTP verification not wired without production keys | **Partial (Manual Live / API Ready)** |
| **Marketing Tracking Dispatch** | Store real Pixel/CAPI IDs + event log; external CAPI dispatch with tokens | IDs stored + internal audit log active; live external Meta CAPI / Stape server HTTP dispatch pending tokens | **Partial (Config & Log Live / External Dispatch Pending)** |

---

## E. Completed and Verified

> **Verification Scope Notice:** This design upgrade task was strictly scoped to visual design, UX, motion, responsive layout, Admin CMS UI architecture, and Blueprint governance. **No manual functional testing of login, registration, APIs, checkout, payment processing, order creation, inventory math, or agent execution was performed.** The store owner will test all application functions manually.

Verified technically in this phase:
1. **Production Compilation (`compile_applet` / `vite build`):** Succeeded with exit status `0` after all CSS, storefront, supporting page, and Admin CMS updates.
2. **TypeScript Static Type Check (`lint_applet` / `tsc --noEmit`):** Succeeded with zero type or import errors.
3. **Visual Layout Inspection (`playwright-cli` non-functional viewport check on `/`):** Verified rendered desktop (`1440×900` full page) and mobile (`390×844`) visual composition — confirmed dark palette, Bengali typography, 4:5 cards, zero-pill metadata, hero category index legibility without truncation, and zero broken sections.

---

## F. Implemented but Not Live / Requires External Credentials

1. **Card / Live Merchant Payment Gateways (bKash Merchant API, Nagad API, Rocket API, SSLCommerz):**
   - Admin UI (`AdminPaymentsSection`) and schema support `integrationMode`, `environmentMode`, and `apiConnectionStatus`, while checkout currently defaults to COD and transparent manual TrxID collection (when admin configures personal/merchant numbers). Live automated payment callbacks require production merchant credentials and server webhook routes.
2. **External Conversion APIs (Meta CAPI / GTM / Stape / TikTok HTTP Dispatch):**
   - Admin stores real IDs and records events in `trackingEvents`, while real client script injection and server-to-server CAPI POST dispatch require production container URLs and access tokens.
3. **AI Provider Runtime (`GEMINI_API_KEY` or Self-Hosted LLM Secret):**
   - Requires the corresponding server environment variable matching `aiConfig.envSecretVarName` (e.g., `GEMINI_API_KEY`, `SELF_HOSTED_LLM_KEY`) in runtime Secrets / `.env`.
4. **Future Client Rental Subscription Billing:**
   - Entitlement schema exists inside `agentConfig.subscription` with `billingIntegrationStatus: 'not_integrated'`.
5. **Admin Passcode / JWT Secret:**
   - Managed via server environment secrets (`ADMIN_PASSCODE`, `JWT_SECRET`) or first-run Admin setup flow.

---

## G. Future Architecture

1. **Managed Relational Database Migration:** Migrate `server/store.ts` (`data/fuglu-store.json`) to PostgreSQL / Cloud SQL with transactional order & stock locking when concurrent traffic grows beyond single-instance deployment.
2. **Cloud Media & CDN Storage:** Offload `/public/uploads/` local disk uploads to S3 / Cloud Storage + image optimization CDN.
3. **Asynchronous Tracking & Webhook Workers:** Queue Meta CAPI / TikTok Events API calls and Courier (Pathao / Steadfast / RedX) booking webhooks out-of-band.
4. **Multi-Tenant SaaS Activation:** Connect `agentConfig.subscription` to billing webhooks for automated tenant quota enforcement if licensing the platform to external boutiques.

---

## H. Pending / Blocked

| Item | Status | Owner / Dependency |
| --- | --- | --- |
| **Manual End-to-End Functional QA** | Pending | Store Owner (login, registration, cart/checkout, COD/bKash order creation, stock decrement, Admin CRUD, Agent A approvals, Agent B chat) |
| **Brand Contact, Social & Payment Account Population** | Pending | Store Owner via Admin CMS (`contactPhone`, `contactEmail`, `whatsappNumber`, bKash/Nagad/Rocket numbers, logo SVG/PNG upload) |
| **AI Provider API Secret Binding** | Pending | Environment Secrets setup (`GEMINI_API_KEY` or `SELF_HOSTED_LLM_KEY`) |
| **Live Payment Gateway & CAPI Integrations** | Blocked on Credentials | Requires merchant store IDs, API keys, and webhook endpoints |

---

## I. Step-by-Step Development Roadmap

1. **Owner Visual & Functional Walkthrough (Next):** Owner manually verifies storefront navigation, Bengali/English switching, Customer Auth, Cart/Checkout, Admin CMS Gate (`123456` / configured passcode), Catalog CRUD, and Dual AI Agents.
2. **Store Identity Configuration:** Upload official circular logo, enter real hotline/email/address, set bKash/Nagad/Rocket numbers (if enabling mobile payment), and upload genuine product gallery photography via Admin CMS.
3. **Environment & AI Key Binding:** Configure `GEMINI_API_KEY` (or self-hosted LLM URL + secret) in AI Studio Secrets and verify connection in Admin CMS → AI & Agents.
4. **Optional Phase 2 Integrations (With Owner Approval):**
   - Integrate real Bangladesh courier API (Steadfast / Pathao / RedX) inside Admin Order Fulfillment.
   - Wire SSLCommerz / bKash tokenized checkout API + callback verification.
   - Enable real Meta Pixel / GTM script loader + server-side Meta CAPI HTTP dispatch.
5. **Production Persistence Upgrade:** Migrate JSON persistence to PostgreSQL/Cloud SQL prior to high-concurrency marketing campaigns.

---

## J. Design System Specification

### Core Tokens (`src/index.css`)
```css
--bg-canvas: #0B1211;
--bg-surface: #121C1A;
--bg-surface-elevated: #172422;
--bg-card-hover: #172522;
--border-hairline: rgba(244, 239, 230, 0.11);
--border-subtle: rgba(244, 239, 230, 0.16);
--border-accent: rgba(206, 139, 115, 0.38);
--text-primary: #F4EFE6;
--text-secondary: #A9A297;
--accent-copper: #CE8B73;
--accent-copper-light: #DF9E87;
--radius-card: 0.75rem;
--radius-control: 0.5rem;
```

### Reusable Component Utility Classes
- `.atelier-panel`: Elevated obsidian slate container (`#121C1A`), `1px` warm ivory hairline border, `12px` radius.
- `.atelier-input`: `#0B1211` inset surface, hairline border, rose-copper focus ring (`#CE8B73` + `2px` soft halo).
- `.atelier-btn-primary`: Solid `#CE8B73` -> `#DF9E87` hover, `#0B1211` semibold ink, `font-weight: 600`, tactile `1px` press feedback.
- `.atelier-btn-secondary`: Subtle dark surface border, copper hairline hover highlight.
- `.atelier-surface-glow` / `.atelier-frame-depth`: Soft radial copper ambient rim & deep studio elevation shadows.

### Responsive & Media Standards
- **Aspect Ratios:** `aspect-[4/3] sm:aspect-[4/5]` on category & product cards; `w-16 h-20` modal thumbnails; `w-20 h-24` bag thumbnails.
- **Breakpoints:** Mobile `<640px`, Tablet `640px–1023px`, Desktop `>=1024px` (`lg:grid-cols-[248px_1fr]` Admin sidebar shell).
- **Motion Curve:** `ATELIER_EASE = [0.16, 1, 0.3, 1]` with `<MotionConfig reducedMotion="user">`.

---

## K. Change Log

| Date | Phase / Milestone | Summary of Changes |
| --- | --- | --- |
| **Prior Sessions** | Core MVP & Audit Fixes | Built React 19 + Express full-stack storefront, bilingual BN/EN support, separated Customer & Admin auth (`123456` passcode config), catalog/order/stock persistence (`data/fuglu-store.json`), multi-provider AI router, Agent A / Agent B governance, payment transparency fixes. |
| **2026-12-02** | **Premium Visual Design Upgrade & Blueprint Governance** | Upgraded design system tokens & Bengali display typography (`src/index.css`); enhanced portrait 4:5 crossfade media & controlled 2.5D motion (`src/components/MediaImage.tsx`, `src/components/MotionPrimitives.tsx`); redesigned Homepage, Shop catalog & Footer (`src/App.tsx`); upgraded PDP gallery & mobile sticky bar (`src/components/ProductDetailModal.tsx`), Cart progress bar (`src/components/CartDrawer.tsx`), numbered Checkout (`src/components/CheckoutModal.tsx`), Info/Promo pages (`src/components/InfoPages.tsx`), Customer Portal (`src/components/CustomerPortal.tsx`), and AI Concierge transitions (`src/components/AIConciergeWidget.tsx`); redesigned Admin CMS with sticky desktop sidebar + mobile horizontal tabs (`src/components/AdminPortal.tsx`), Payment transparency UI (`src/components/admin/AdminPaymentsSection.tsx`), and explicit Agent A vs Agent B visual separation (`src/components/admin/AdminAgentSection.tsx`); authored canonical `/FUGLU_BLUEPRINT.md`. |
