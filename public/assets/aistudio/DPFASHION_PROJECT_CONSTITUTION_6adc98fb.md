# DP FASHION — PROJECT CONSTITUTION & FEATURE CONTROL REGISTER

**File:** `DPFASHION_PROJECT_CONSTITUTION.md`  
**Document ID:** DPF-ARCH-001  
**Status:** ACTIVE — Canonical project reference  
**Owner:** DP Fashion project owner  
**Last updated:** 14 December 2026  
**Repository currently reviewed:** `dpstudiosoft-hub/DP-studio-store-front` (`main`)  
**Latest reviewed commit at document creation:** `a36ab97b6a22f2bec3051ed5f9f3399a1c787a44`

---

## 1. Purpose and authority

This document is the single canonical reference for DP Fashion's approved product scope, architecture, feature inventory, implementation status, and change history.

Every future feature request, code change, refactor, deployment, AI-generated implementation task, and audit MUST be checked against this document before work begins and after work is completed.

This file is a control register, not a claim that every listed feature is already implemented. A requirement and its implementation status are separate facts.

### Authority rules

1. This file is the canonical DP Fashion project reference.
2. Existing Markdown files, blueprints, setup notes, comments, and AI-generated plans are supporting material only. They do not override this file automatically.
3. Do not delete or overwrite existing project documentation simply because it is old. First compare it with this file, identify useful unique information, migrate valid information, then archive or update it deliberately.
4. If two sources conflict, follow this document's approved decisions and record the conflict in the Decision Log. If the owner has not approved a decision, mark it `PENDING DECISION` rather than guessing.
5. Never treat a visible UI element, placeholder, mock response, local-only behavior, or unverified configuration as a completed feature.
6. Never claim production readiness based only on source-code presence.

## 2. Project identity and scope boundary

The active project is **DP Fashion** (also referred to in the current repository/UI as **DP Studio / Digital Point Fashion**). The repository has historical Fuglu Collection artifacts. Those artifacts are legacy unless the owner explicitly approves their reuse.

This document governs **one DP Fashion website only**. Do not import requirements from another brand, another website, or the second website mentioned in the historical quotation.

The source quotation used to reconstruct the original commercial scope is `DTech_Creative_Quotation_Fuglu_Collection (1).pdf`, dated 15 November 2026. Its title identifies Fuglu Collection and two e-commerce websites. The owner has instructed that only the single website scope be adapted as the DP Fashion baseline. This adaptation is a project-scope decision; it does not change the historical quotation's original title or legal provenance.

### Out of scope unless explicitly approved

- A second independent e-commerce website.
- Fuglu Collection's brand, catalog, product rules, assets, or customer data.
- A wholesale/B2B portal, wholesale pricing, buyer roles, or wholesale approval system. A basic inquiry/contact channel is not automatically a full wholesale portal.
- New modules or major functionality not listed in the approved feature register.
- Advertising media spend, provider fees, AI API usage charges, payment-provider fees, domain renewals, and paid subscriptions.

## 3. Approved technology architecture

The owner-approved architecture is:

| Layer | Approved technology | Responsibility |
|---|---|---|
| Application development | Google AI Studio | Primary environment for building and evolving the application. It is not the production database or hosting platform. |
| Frontend/application | Existing TypeScript application | Storefront, customer experience, admin interface and client-side workflows. |
| Backend/data/auth | Supabase | PostgreSQL database, authentication, user management, storage and backend data services. |
| Hosting/delivery/infrastructure | Cloudflare | Production hosting/deployment, edge Worker/API delivery, routing, security and related infrastructure. |
| AI services | Approved AI APIs, including Google Gemini where configured | Customer assistance, stock responses, and approved image/video generation workflows. |
| Payments | Selected supported payment provider; current code includes SSLCommerz | Payment initiation, callback/IPN validation and transaction state. Provider approval and credentials are external dependencies. |
| Marketing/analytics | Meta Pixel/CAPI, GTM/GA4 and TikTok tools where approved | Consent-aware analytics, conversion tracking and reporting. Stape use requires an explicit decision. |
| Transactional email | Configured email provider (e.g. Resend/Postmark where selected) | Order and customer notification delivery. |

### Architecture constraints

- WordPress, WooCommerce and CartFlows are historical quotation technologies, not the approved implementation stack.
- Preserve the business capability from the quotation (e-commerce, promotional landing pages, etc.); do not reintroduce WordPress-specific dependencies merely to imitate the old implementation.
- Supabase is the source of truth for persistent business data. Do not silently introduce JSON files, browser local storage, mock stores, or a second database as production data sources.
- Cloudflare is the approved production delivery/hosting layer. Local Express/Vite preview utilities must not become an undocumented production dependency.
- Never expose Supabase service-role keys, payment secrets, AI API keys, email secrets, or tracking access tokens in browser code or committed files.
- Environment-specific configuration must separate local, preview/staging and production.
- Production must not silently fall back to mock data or mock authentication.

## 4. Original client scope — canonical feature register

The following feature groups preserve the capabilities in the original quotation, adapted to one DP Fashion website and the approved technology stack. IDs are stable; do not rename them casually.

### A. E-commerce website

| ID | Required capability | Acceptance evidence |
|---|---|---|
| WEB-01 | Responsive storefront for desktop, tablet and mobile | Tested layouts and core journeys at supported viewport sizes. |
| WEB-02 | Home page | Production page loads real configured content and links work. |
| WEB-03 | Shop/catalogue page | Products load from persistent backend data; pagination/filtering if included in approved design. |
| WEB-04 | Product details page | Correct product data, images, price, stock and selectable variants. |
| WEB-05 | About Us page | Published DP Fashion content. |
| WEB-06 | Contact page | Working contact/inquiry method and correct business details. |
| WEB-07 | FAQ page | Published and maintainable FAQ content. |
| WEB-08 | Cart | Add, remove, update quantity; totals remain correct and quantity cannot exceed valid stock. |
| WEB-09 | Checkout | Validated customer/shipping data, correct totals, durable order creation and clear outcome. |
| WEB-10 | Customer account | Registration/login, authenticated profile and account access. |
| WEB-11 | Privacy Policy | Published policy consistent with actual data and tracking behavior. |
| WEB-12 | Terms & Conditions | Published terms consistent with actual service. |
| WEB-13 | Product catalogue and categories | Admin-managed product/category data persists and appears correctly in storefront. |
| WEB-14 | Product variations | Variant selection and variant-specific price/stock/attributes behave correctly. |
| WEB-15 | Selected supported payment gateway | Payment session, verified callback/IPN, transaction/order state and failure handling work in provider sandbox/live environment. |
| WEB-16 | Order management | Admin can view, search and manage orders and statuses with persistent backend updates. |
| WEB-17 | Invoice generation and printing | Invoice reflects immutable order-time item/price/tax/delivery snapshots and can be printed/downloaded. |
| WEB-18 | Basic sales reports | Admin can view and print basic sales summaries based on persisted order data. |
| WEB-19 | Promotional landing pages | Admin/content workflow can publish promotional landing pages; original CartFlows plugin is not required. |
| WEB-20 | Basic SEO | Editable page titles/descriptions, canonical/indexability basics and crawler-accessible pages. |
| WEB-21 | XML sitemap | Valid sitemap is available in production and contains eligible public pages/products. |
| WEB-22 | Social media links | Configured social links point to official DP Fashion destinations. |
| WEB-23 | Facebook Messenger contact | Working configured Messenger link/widget. |
| WEB-24 | WhatsApp contact | Working configured WhatsApp link/button. |
| WEB-25 | Basic analytics integration | Approved analytics tags/events load only according to consent and configuration. |
| WEB-26 | Essential security/performance configuration | Secure secrets, authorization, input validation, abuse controls and performance checks. |
| WEB-27 | Testing, launch assistance and admin handover | Release checks passed and administrator instructions/credentials handover completed securely. |

### B. Business portfolio, tracking and advertising

| ID | Required capability | Acceptance evidence |
|---|---|---|
| MKT-01 | Meta Business Portfolio setup/configuration assistance | Correct DP Fashion business assets are connected; external ownership/access confirmed. |
| MKT-02 | Facebook Page and Instagram Business connection | Correct Page/Instagram assets linked and permissions verified. |
| MKT-03 | Advertising account setup assistance | Meta ad account setup/access confirmed. |
| MKT-04 | TikTok business/ads account setup assistance | TikTok business/ad account setup/access confirmed. |
| MKT-05 | Meta Pixel | Correct production Pixel receives expected consented events. |
| MKT-06 | Google Tag Manager | Correct production container installed and verified. |
| MKT-07 | Stape server-side tracking configuration | Only required if owner confirms Stape subscription/architecture; otherwise record approved alternative. |
| MKT-08 | Essential e-commerce events and conversion tracking | Relevant events carry correct event IDs, values/currency and deduplicate browser/server Purchase events. |
| MKT-09 | Initial campaign setup/configuration | Initial campaign configuration completed in the approved advertising accounts; media budget excluded. |
| MKT-10 | Facebook/TikTok reporting and audience insights | Available reporting for top ads, lead campaign results, follower/audience growth and periodic review, limited by API permissions and account data. |

### C. AI features, automation and customer records

| ID | Required capability | Acceptance evidence |
|---|---|---|
| AI-01 | AI-generated customer answers/auto-reply | Real AI API workflow answers customer questions with safe fallback/escalation and no fabricated order facts. |
| AI-02 | Product stock-availability responses | AI/customer support retrieves current stock from the authoritative backend, not guessed or stale context. |
| AI-03 | AI-assisted product image creation and upload | Actual generative image workflow, review/approval, upload to approved storage and product association. Image tagging alone does not qualify. |
| AI-04 | AI-assisted promotional video creation and upload | Actual AI video generation/provider workflow, review/approval, upload and content association. A local canvas slideshow/export alone does not qualify. |
| AI-05 | Required AI/API connections and workflows | Server-side credentials, configured providers, error handling, usage visibility/limits and tested workflows. |
| CRM-01 | Capture customer details from website orders | Validated customer information is stored with appropriate privacy/access controls. |
| CRM-02 | Capture customer details from inquiries | Inquiry details persist and can be accessed by authorized administrators. |
| CRM-03 | Maintain customer records | Admin can access and manage persistent customer records. |
| CRM-04 | Basic customer/order history management | Authorized admin can inspect customer and order history accurately. |

## 5. Explicitly excluded from baseline unless separately approved

The following may be useful enhancements but are not automatically promised by the original quotation. Track them separately and obtain owner approval before treating them as committed scope:

- Full wholesale/B2B portal, wholesale pricing, buyer roles and approval workflows.
- Customer password reset/recovery if not already part of the agreed account scope.
- Related products, wishlists, product sharing and newsletter subscription persistence.
- Order status history timeline, advanced refund automation and gateway refund API integration.
- Advanced SEO schema, Search Console integration, Core Web Vitals targets and advanced accessibility certification.
- TikTok Events API, Stape paid server-side hosting, Meta/TikTok Marketing API dashboards, ROAS/ad spend automation beyond the quotation's available reporting language.
- AI generation provider upgrades, advanced creative editing, bulk generation and scheduled campaigns.
- Automated backups, disaster recovery, error monitoring, uptime alerts and formal restore drills. These are strongly recommended production controls but must be tracked as operational/security requirements, not misrepresented as original quotation line items.

## 6. Feature status model

Every feature ID must have exactly one current status:

- `COMPLETE` — Implemented, integrated, persisted where required, and verified against acceptance criteria in the target environment.
- `PARTIAL` — Some real implementation exists, but acceptance criteria are incomplete.
- `MISSING` — No working implementation exists.
- `BROKEN` — Implementation exists but a reproducible defect prevents the required behavior.
- `NOT VERIFIED` — Evidence is insufficient; production credentials, deployment, external service, or test access is unavailable.
- `PENDING DECISION` — Owner must decide scope/provider/policy before implementation can be judged.
- `NOT APPLICABLE` — Owner-approved exclusion with a recorded reason.

A feature must not be marked `COMPLETE` based only on any of the following: UI presence, button presence, mock data, TODO comments, configuration placeholders, successful TypeScript compilation, a local preview, or an AI agent's assertion.

### Required evidence for status changes

For every status update, record:

1. Feature ID.
2. Previous status → new status.
3. Exact files/functions/database objects/configuration involved.
4. Test performed and result (unit, integration, browser E2E, staging, production, external provider).
5. Environment and date.
6. Remaining limitation or external dependency.

## 7. Known repository findings at document creation

These are inherited findings from the repository review and prior audit material. They are **not assumed to be current forever**. Re-check the current branch and commit before acting on them.

### Reported/observed implementation areas

- TypeScript storefront, bilingual UI, product/cart/checkout, customer portal and admin workspace exist in code.
- Supabase client/service and Worker authentication/data access code exist.
- Cloudflare Worker modules exist for API, AI agents, SSLCommerz, email, media pipeline, Meta CAPI and rate limiting.
- Client tracking code exists for Meta/GTM/GA4; TikTok and Stape completeness requires verification.
- PDF invoice and CSV export code exists.

### High-risk issues previously identified; re-verify before changing

- Repository SQL migrations, RLS policies and required atomic RPCs were reported missing; a prior audit reported one failing test due to a missing SQL migration file.
- Cloudflare Worker configuration/RateLimiter binding manifest was reported missing or not located at repository root.
- Legacy Fuglu identifiers remain in documentation, assets, storage bucket names, cache headers, order/SKU prefixes or fallback code.
- DP-vs-FC order-number generation and validation mismatch was reported in order tracking/invoice/Agent B paths.
- Cart stock-cap enforcement and cart clearing during SSLCommerz redirect were reported as risks.
- Meta browser/server Purchase event ID mismatch was reported; deduplication must be tested with Meta Test Events.
- Production SEO routing, sitemap, robots and HTTP status behavior were reported as inconsistent between local preview and Cloudflare delivery.
- AI product image generation and AI promotional video generation were reported incomplete; image tagging and local canvas video export are not equivalent to generative workflows.
- Automated DB/media backups, restore testing, centralized error monitoring and uptime alerting were reported absent.
- Live Supabase, payment, OAuth, email, Meta/TikTok, Cloudflare deployment and production browser journeys were not verified in the prior audit.

### Baseline caution

A previous AI Studio audit reported 56 checklist items: 6 COMPLETE, 23 PARTIAL, 13 MISSING, 7 BROKEN, 5 NOT VERIFIED, 1 NOT APPLICABLE and 1 PENDING DECISION. This is a historical audit snapshot, not the current status register and not a verified completion percentage. Do not reuse its percentages without a fresh evidence-based audit.

## 8. Mandatory workflow for every future change

Before implementation:

1. Read this file from top to bottom, including the relevant feature IDs and architecture constraints.
2. Identify the exact feature IDs affected.
3. Check the current source code, schema/migrations, API contracts, environment configuration and tests. Do not rely on old audit notes alone.
4. Identify dependencies and possible regressions to existing features.
5. If scope, provider, privacy, payment policy, business data or architecture is unclear, mark `PENDING DECISION` and ask the owner. Do not invent a decision.
6. State which existing features must remain unaffected.

During implementation:

1. Preserve existing working behavior unless a change is explicitly approved.
2. Do not introduce a new framework, database, hosting provider, auth system or parallel architecture without owner approval.
3. Do not use production secrets in source control or browser code.
4. Do not replace real backend behavior with mocks to make tests/UI appear successful.
5. Keep database migrations versioned and safe to apply; do not make undocumented manual schema changes.
6. Add/update tests for the changed behavior and important regression paths.

After implementation:

1. Run the relevant unit/type/build checks.
2. Run integration/browser tests where applicable.
3. Verify database changes and RLS using the intended Supabase environment.
4. Verify payment, email, analytics and AI integrations in their appropriate sandbox/test tools before production.
5. Verify Cloudflare staging/production routing and Worker bindings as applicable.
6. Update this file's feature status and evidence.
7. Add a Change Log entry.
8. Report what changed, what was tested, what failed, what remains unverified, and which feature IDs were affected.

## 9. Regression protection rules

Every implementation task must consider these core journeys, even when the change is in another module:

- Browse catalogue → open product → select valid variant → add to cart.
- Cart quantity changes → stock cap enforced → totals remain correct.
- Checkout → order persisted once → payment initiated → success/failure/cancel handled correctly.
- Verified payment callback → order/payment state updated exactly once.
- Customer login → profile/order history accessible only to that customer.
- Admin login → only authorized admin operations available through server-side checks.
- Order lookup → invoice generation uses the correct accepted order number and immutable order snapshot.
- Product/admin update → storefront and AI stock answers reflect persisted current data.
- Tracking consent → browser/server analytics respect consent and deduplicate events.
- SEO routes → crawler receives correct page metadata, canonical, sitemap/robots and HTTP status.
- AI failure/provider timeout → safe error response; no fabricated stock, order or payment claims.
- Media upload → server validates file content/type/size and stores it in the configured DP Fashion bucket.

## 10. Owner decisions register

Do not silently decide these items. Record the owner's answer and date here when confirmed.

| Decision ID | Question | Current state |
|---|---|---|
| DEC-01 | Which exact public domain is canonical for DP Fashion? | PENDING DECISION / verify owner configuration. |
| DEC-02 | Is SSLCommerz mandatory at launch, and which other payment methods are actually approved? | PENDING DECISION. |
| DEC-03 | Are official bKash/Nagad merchant APIs required, or are manual MFS/COD workflows acceptable? | PENDING DECISION. |
| DEC-04 | Is Stape subscription/server-side GTM required, or is Cloudflare Worker Meta CAPI the approved server-side route? | PENDING DECISION. |
| DEC-05 | Are TikTok Pixel and TikTok Events API required at launch, or is Meta + GA4 sufficient initially? | PENDING DECISION. |
| DEC-06 | Should Meta/TikTok ad spend, ROAS and follower metrics be pulled into Admin via official APIs, or reviewed in platform dashboards? | PENDING DECISION. |
| DEC-07 | What is the approved tracking consent policy and target visitor jurisdiction? | PENDING DECISION. |
| DEC-08 | Are paid AI image and video generation APIs approved, and what monthly usage budget/cap applies? | PENDING DECISION. |
| DEC-09 | What are the approved trade name, business addresses, support contacts, sender domain and return/refund policy? | PENDING OWNER DETAILS. |
| DEC-10 | Should order numbers use only `DP-` or retain compatibility with historical `FC-` orders? | PENDING DECISION; verify whether legacy orders exist. |
| DEC-11 | Is wholesale only an inquiry channel, or is a full wholesale portal approved for a later phase? | PENDING DECISION. |

## 11. Change log

| Date | Change | Evidence / reference |
|---|---|---|
| 2026-12-14 | Created canonical DP Fashion project constitution and feature control register. | Original quotation (15 Nov 2026), owner-approved architecture decisions, repository review and prior audit findings. |

## 12. Required format for future AI implementation prompts

Every implementation prompt generated for this project should include this instruction:

> Treat `DPFASHION_PROJECT_CONSTITUTION.md` as the canonical project authority. Read it before making changes. Identify all affected feature IDs and architecture constraints. Inspect current code, database migrations/schema, API contracts and deployment configuration rather than trusting old documentation. Preserve all existing working features. Do not implement out-of-scope functionality or make unresolved owner decisions. After changes, run relevant tests, perform regression checks, and update the feature statuses, evidence and Change Log in this file. If this file conflicts with code or another document, do not guess: report the conflict and request an owner decision where needed.

---

**End of canonical project reference.**
