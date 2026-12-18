# FUGLU COLLECTION — MASTER ARCHITECTURE & IMPLEMENTATION BLUEPRINT

> **Status:** Finalized Production Architecture (Cloudflare + Supabase + Meta Pixel/CAPI)  
> **Brand:** Fuglu Collection (ফুগলু কালেকশন)  
> **Market & Currency:** Bangladesh Luxury Fashion, Footwear & Cosmetics · BDT (`৳`) · Bilingual Bengali (`bn`) & English (`en`)  
> **Design System:** Nocturnal Luxury Atelier (`#0B1211` canvas, `#121C1A` surface, `#F4EFE6` silk ivory ink, `#CE8B73` burnished rose-copper accent)

---

## 1. System Overview & Finalized Architecture

Fuglu Collection runs on a **zero-cost, globally distributed serverless e-commerce + dual-AI automation stack** powered by **Cloudflare Pages**, **Cloudflare Workers**, **Supabase**, and **Meta Pixel & Conversions API (CAPI)**:

- **Frontend & Edge CDN (Cloudflare Pages):**
  - React 19 + TypeScript + Vite + Tailwind CSS v4 Single Page Application with SPA fallback routing (`public/_redirects`).
  - Finalized storefront features: Editorial Home Hero, Showcase Categories (3 core + expandable dynamic categories), Shop with live search/filtering/sorting, Product Detail Modal with bilingual variations & live stock badges, Slide-over Cart Drawer with free-delivery threshold bar, Guest & Authenticated Checkout (COD + modular bKash/Nagad/SSLCommerz hooks), Public Order Tracking (`/track`), Customer Account Portal (`/account`), Promotional Landing Funnels (`/promo`), Info/Legal Pages (`/about`, `/faq`, `/contact`, `/privacy`, `/terms`), and Bilingual BN/EN toggle.
- **Database, Auth, Realtime & Media Storage (Supabase Free Tier):**
  - **Supabase PostgreSQL + RLS:** Relational persistence with Row-Level Security across `categories`, `products`, `product_stock`, `promo_pages`, `orders`, `order_tracking`, `customers`, `support_tickets`, `site_settings`, and `admins`.
  - **Atomic Inventory Control (`place_order_atomic` RPC):** PL/pgSQL transaction with `FOR UPDATE` row-level locks on `product_stock` ensuring overselling is impossible and `orders` + `order_tracking` are written atomically.
  - **Supabase Realtime:** Live PostgreSQL change subscriptions keeping storefront categories, products, variant stock, promo funnels, and CMS settings synchronized.
  - **Supabase Auth (RBAC):** Dedicated Google OAuth and Email/Password authentication for customers (`/account`) and role-gated administrators (`/admin` verified against `admins` table & bootstrap admin email `kawam.zahin@gmail.com`).
  - **Supabase Storage (`fuglu-media` bucket):** Public CDN delivery with admin-restricted upload policies for products, categories, brand logos, and campaign hero assets.
- **Serverless AI Agents & Tracking Relay (Cloudflare Workers):**
  - **Agent A (`POST /api/agent-a`) — Finalized:** Admin-only Gemini (`gemini-4-hydrogen`) CMS & catalog automation agent. Authenticates Supabase JWT via `GET /auth/v1/user` and checks `admins` RBAC, generates bilingual SEO product packs, and executes natural-language catalog commands (`create_product`, `update_price`, `update_stock`, `toggle_featured`, `update_seo`, `delete_product`) through Supabase PostgREST under RLS.
  - **Agent B (`POST /api/agent-b`) — Finalized:** Public 24/7 customer concierge powered by `gemini-4-hydrogen`. Reads live Supabase catalog, variant stock, delivery settings, and sanitized `order_tracking` status, and escalates unresolved inquiries into `support_tickets`.
  - **Meta CAPI Relay (`POST /api/tracking/meta-capi`) — Finalized:** Server-side Meta Conversions API dispatcher paired with browser Meta Pixel & GTM dataLayer (`PageView`, `ViewContent`, `AddToCart`, `InitiateCheckout`, `Purchase`) using shared `event_id` deduplication and SHA-256 PII hashing.
- **Local Development & Temporary Test Mode Fallbacks:**
  - `server.ts` mounts Vite middleware alongside the identical Worker handlers (`/api/agent-a`, `/api/agent-b`, `/api/tracking/meta-capi`).
  - Temporary Test Mode fallbacks (`src/lib/mockStore.ts`, `workers/mockFallback.ts`, marked with `// TODO: REMOVE BEFORE PRODUCTION`) allow full offline testing inside Google AI Studio before production credentials are applied (see `setup-instructions/04-go-live-checklist.txt`).

```text
+-----------------------------------------------------------------------------------+
|                        CLIENT BROWSER (Desktop / Tablet / Mobile)                 |
|  React 19 + TypeScript + Vite SPA (Bilingual BN/EN, Nocturnal Atelier Theme)      |
|  - Pages: Home, Shop, Product Details & Variations, Cart, Checkout (COD/Modular), |
|           Order Tracking, Customer Account, Promo Funnels, Legal, Admin CMS       |
|  - Client Tracking: Google Tag Manager (GTM) + Meta Pixel (shared event_id)       |
+-------------------+-----------------------------------+---------------------------+
                    |                                   |
        @supabase/supabase-js (Anon Key +   HTTPS JSON + Bearer Supabase Access Token
        PostgreSQL, Auth, Realtime, Storage)(/api/agent-a, /api/agent-b, /api/tracking/meta-capi)
                    |                                   |
                    v                                   v
+---------------------------------------+   +---------------------------------------+
|       SUPABASE (FREE TIER)            |   |    CLOUDFLARE WORKERS (EDGE API)      |
|---------------------------------------|   |---------------------------------------|
| 1. Supabase Auth (Google + Email/Pass)|   | 1. POST /api/agent-a (Admin-Only)     |
|    - Customers vs Admins (admins tbl) |   |    - Verifies Supabase JWT & RBAC     |
|                                       |   |    - Calls Gemini `gemini-4-hydrogen` |
| 2. PostgreSQL + RLS + Realtime        |   |    - SEO copy + Supabase REST CRUD    |
|    - categories (3 core + expandable) |<->|                                       |
|    - products + product_stock         |   | 2. POST /api/agent-b (Public Chat)    |
|    - orders + order_tracking          |   |    - Reads live stock, CMS & tracking |
|    - place_order_atomic() RPC (lock)  |   |    - Calls Gemini `gemini-4-hydrogen` |
|    - customers (PII isolated)         |   |    - Logs unresolved to               |
|    - support_tickets & site_settings  |   |      `support_tickets`                |
|                                       |   |                                       |
| 3. Supabase Storage (`fuglu-media`)   |   | 3. POST /api/tracking/meta-capi       |
|    - Product, Banner & Logo Media     |   |    - SHA-256 PII + Event Deduplication|
+---------------------------------------+   |    - Relays to Meta Graph API         |
                                            +-------------------+-------------------+
                                                                |
                                            +-------------------+-------------------+
                                            |      EXTERNAL APIS (SERVER-SIDE)      |
                                            | - Google Gemini API (Free Tier)       |
                                            | - Meta Conversions API (Graph API)    |
                                            +---------------------------------------+
```

---

## 2. Finalized Project Directory Structure

```text
/
├── blueprint.md                        # Canonical master blueprint (this file)
├── security_spec.md                    # Supabase RLS, RBAC, PII & Edge security matrix
├── wrangler.toml                       # Cloudflare Workers & Pages deployment config
├── .env.example                        # Safe public/worker env var template (no secrets)
├── metadata.json                       # Applet metadata & server-side Gemini capability
├── package.json                        # Dependencies (@supabase/supabase-js, @google/genai, etc.)
├── server.ts                           # Local AI Studio preview server (Vite + Worker handlers)
├── setup-instructions/                 # Plain-English deployment & configuration guides
│   ├── 01-supabase-configuration.txt
│   ├── 02-cloudflare-configuration.txt
│   ├── 03-meta-pixel-and-capi-configuration.txt
│   └── 04-go-live-checklist.txt
├── public/
│   └── _redirects                      # Cloudflare Pages SPA fallback routing (/* /index.html 200)
├── workers/
│   ├── index.ts                        # Cloudflare Worker fetch router & CORS/rate-limit guards
│   ├── supabaseAuth.ts                 # Stateless Supabase JWT verifier & PostgREST helper
│   ├── agentA.ts                       # Agent A (Admin CMS & SEO Copilot via gemini-4-hydrogen)
│   ├── agentB.ts                       # Agent B (24/7 Customer Concierge + support_tickets)
│   ├── metaCapi.ts                     # Server-side Meta Conversions API relay
│   ├── mockFallback.ts                 # // TODO: REMOVE BEFORE PRODUCTION — offline Worker test helper
│   └── mockFallback.test.ts            # Unit tests (node:test)
└── src/
    ├── index.css                       # Nocturnal Luxury Atelier Tailwind v4 tokens & typography
    ├── main.tsx                        # React 19 entry point + ErrorBoundary
    ├── App.tsx                         # Storefront router, navigation, home, shop & footer
    ├── lib/
    │   ├── supabaseClient.ts           # @supabase/supabase-js client & Auth helpers
    │   ├── supabaseService.ts          # PostgreSQL queries, Realtime sync, RPC checkout & CMS CRUD
    │   ├── supabaseStorage.ts          # Supabase Storage (`fuglu-media`) upload helpers
    │   ├── metaTracking.ts             # GTM, Meta Pixel & Meta CAPI deduplicated dispatcher
    │   ├── metaTracking.test.ts        # Unit tests (node:test)
    │   ├── commerce.ts                 # Domain models, validation & BDT calculation primitives
    │   ├── commerce.test.ts            # Unit tests (node:test)
    │   ├── defaultSeed.ts              # Initial luxury catalog & CMS defaults
    │   ├── mockStore.ts                # // TODO: REMOVE BEFORE PRODUCTION — local Test Mode store
    │   ├── mockStore.test.ts           # Unit tests (node:test)
    │   └── i18n.ts                     # Bilingual Bengali (`bn`) & English (`en`) dictionary
    └── components/
        ├── ErrorBoundary.tsx           # Runtime error boundary
        ├── MediaImage.tsx              # 4:5 editorial portrait frame & crossfade media
        ├── MotionPrimitives.tsx        # BrandLogoMark, SectionReveal, Parallax & Tilt primitives
        ├── ProductDetailModal.tsx      # Variation selector, stock badge, sticky mobile bar
        ├── CartDrawer.tsx              # Slide-over shopping bag & free-delivery progress
        ├── CheckoutModal.tsx           # Atomic RPC COD & modular bKash/Nagad/card checkout + invoice
        ├── CustomerPortal.tsx          # Customer Supabase Auth (Google + Email), profile & order history
        ├── InfoPages.tsx               # About, FAQ, Contact, Privacy Policy, Terms, Track & Promo Funnels
        ├── AIConciergeWidget.tsx       # Floating Agent B 24/7 live customer service chat
        ├── AdminPortal.tsx             # Protected Admin CMS Shell (Orders, Tickets, Catalog, CMS, Tracking)
        └── admin/
            ├── AdminPaymentsSection.tsx# Payment toggles & modular gateway readiness config
            └── AdminAgentSection.tsx   # Agent A Command Console, SEO generator & reel studio
```

---

## 3. PostgreSQL Schema & Security Architecture (`01-supabase-configuration.txt`)

1. **`categories`** (`id`, `slug`, `name_bn`, `name_en`, `description_bn`, `description_en`, `image_url`, `sort_order`, `is_active`, `is_core`, timestamps)
   - Three core categories (`cat-unstitched`, `cat-footwear`, `cat-cosmetics`, `is_core = true`) are protected against deletion via RLS while remaining editable; admins may add custom categories at any time.
2. **`products`** (`id`, `category_id`, `slug`, `title_bn`, `title_en`, `subtitle_bn`, `subtitle_en`, `description_bn`, `description_en`, `seo_title`, `seo_description`, `tags`, `sku`, `price_bdt`, `compare_at_price_bdt`, `images`, `promo_video_url`, `variants`, `featured`, `is_active`, timestamps)
3. **`product_stock`** (`id` `${product_id}_${variant_id}`, `product_id`, `variant_id`, `stock CHECK (stock >= 0)`, `updated_at`)
   - Locked `FOR UPDATE` inside `place_order_atomic(...)` (`SECURITY DEFINER`) during checkout so concurrent orders cannot oversell stock.
4. **`promo_pages`** (`id`, `slug`, `title_bn`, `title_en`, `eyebrow_bn`, `eyebrow_en`, `subtitle_bn`, `subtitle_en`, `product_id`, `offer_price_bdt`, `benefits_bn`, `benefits_en`, `hero_image_url`, `promo_video_caption_bn`, `promo_video_caption_en`, `is_published`, timestamps)
5. **`orders`** & **`order_tracking`**
   - `orders` stores full customer checkout PII (`customer_name`, `customer_phone`, `customer_email`, `address`) and is readable only by the owning authenticated customer (`customer_uid = auth.uid()`) or admins.
   - `order_tracking` stores strictly PII-free tracking summaries (`order_number`, `status`, `payment_method`, `payment_verification_status`, `city`, `item_count`, totals) for `/track` lookups.
6. **`customers`** (`uid`, `name`, `email`, `phone`, `default_address`, `default_city`, timestamps) — isolated per `auth.uid() = uid || is_fuglu_admin()`.
7. **`support_tickets`** (`id`, `source`, `customer_uid`, `customer_name`, `customer_contact`, `order_number`, `question`, `agent_reply_summary`, `status`, timestamps).
8. **`site_settings`** (`key`, `value JSONB`, `updated_at`)
   - `key = 'public'`: public storefront CMS, shipping fees, payment method flags, public Pixel/GTM IDs, and `agentBEnabled`.
   - `key = 'admin_integrations'`: admin-only full integration settings and AI prompt configuration (blocked from anonymous/customer reads via RLS).
9. **`admins`** (`uid`, `email`, `role`, timestamps) — RBAC table governing admin access across Supabase RLS, Admin CMS (`/admin`), and Worker `/api/agent-a`.

---

## 4. Finalized Implementation Status

- **Storefront & Bilingual E-Commerce Flow:** Finalized (`src/App.tsx`, `src/components/CartDrawer.tsx`, `src/components/ProductDetailModal.tsx`, `src/components/CheckoutModal.tsx`, `src/components/InfoPages.tsx`).
- **Supabase Database, Auth, Realtime & Storage Integration:** Finalized (`src/lib/supabaseClient.ts`, `src/lib/supabaseService.ts`, `src/lib/supabaseStorage.ts`, `src/components/CustomerPortal.tsx`, `src/components/AdminPortal.tsx`).
- **Cloudflare Workers AI Agents (`agentA`, `agentB`) & Auth Middleware:** Finalized (`workers/index.ts`, `workers/supabaseAuth.ts`, `workers/agentA.ts`, `workers/agentB.ts`, `src/components/admin/AdminAgentSection.tsx`, `src/components/AIConciergeWidget.tsx`).
- **Meta Pixel, GTM & Server-Side CAPI Deduplication:** Finalized (`src/lib/metaTracking.ts`, `workers/metaCapi.ts`).
- **Offline Test Mode (Pre-Launch Preview Only):** Active via `src/lib/mockStore.ts` & `workers/mockFallback.ts` (`// TODO: REMOVE BEFORE PRODUCTION`); complete SQL/Cloudflare/Meta setup & removal checklist lives in `setup-instructions/`.
