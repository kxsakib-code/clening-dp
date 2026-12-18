# DP Fashion — Architecture Freeze v1.4

**Status:** Owner-confirmed architecture baseline; implementation not yet authorized  
**Project:** DP Fashion Ecommerce CMS & Storefront  
**Repository:** `dpstudiosoft-hub/DP-studio-store-front`  
**Reference branch:** `main`  
**Reference commit:** `118025cfaa71aa9cebe29d525677420e0f5f9eb5`  
**Document date:** 17 December 2026  
**Document time:** 19:30:45 (UTC+06:00, Bangladesh Standard Time)  
**Authority:** Intended canonical architecture source of truth after owner approval

> **Important:** This document freezes decisions and defines the implementation contract. It does not claim every capability is already implemented or production-verified. It does not authorize repository, database, deployment, or infrastructure changes by itself.

---

## 1. Purpose and authority

This document consolidates and reconciles:

1. Original DP Fashion Repository Audit.
2. Repository Audit Gap Report / Audit Gap & Validation Report.
3. DP Fashion Audit Comparison / Evidence Reconciliation discussion.
4. DP Fashion Architecture Freeze v1.3.
5. Owner decisions recorded during the architecture-finalization discussion.

Once the owner declares this document the source of truth, future implementation work must follow it. If new evidence conflicts with it, stop the affected work, document the conflict, and obtain an owner decision. Do not silently reinterpret or override a confirmed decision.

### 1.1 Governing principle

**Preservation-first, audit-driven evolution.**

The existing application, database records, migration history, UI/UX, workflows, integrations, content, and deployment behavior are the preservation baseline. The objective is to stabilize and evolve the current system—not to perform an uncontrolled rewrite.

### 1.2 Decision labels

| Label | Meaning |
|---|---|
| **CONFIRMED** | Explicitly approved by the owner. |
| **VERIFIED** | Supported by the cited repository or live-service evidence, within the stated audit scope. |
| **RECOMMENDED** | Architecture recommendation; not an owner-approved business rule unless separately confirmed. |
| **UNRESOLVED** | Requires evidence or an owner decision before the affected implementation. |
| **DEFERRED** | Intentionally postponed; do not implement in the current phase. |
| **OUT OF SCOPE** | Explicitly excluded from this architecture/release. |

Do not convert RECOMMENDED, UNRESOLVED, or DEFERRED items into CONFIRMED decisions.

---

## 2. Non-negotiable preservation and change controls

### 2.1 Preserve existing behavior

- Preserve all existing working features unless the owner explicitly approves removal.
- Preserve current storefront and CMS design, visual language, responsive behavior, navigation, page structure, and established workflows.
- Preserve existing manual editing. AI-assisted editing supplements manual control; it does not replace it.
- Preserve existing routes, components, API contracts, database objects, integrations, settings, content, and media references until dependencies and impact are understood.
- A feature omitted from this document is not automatically obsolete or approved for deletion.
- Do not replace a working implementation merely to make the architecture look cleaner.
- Refactor incrementally with behavior parity and regression checks.

### 2.2 No destructive assumptions

- Never reset, drop, truncate, or rebuild the production database as a shortcut.
- Never rewrite or delete an already-applied migration.
- Use forward-only migrations for schema and database-function changes.
- Never remove a legacy module solely because it appears unused. Trace imports, runtime routes, build scripts, database references, external callers, and operator workflows first.
- No feature removal, schema redesign, role change, payment replacement, or infrastructure rename without explicit approval and a recovery plan.

### 2.3 Implementation authorization

This document is an architecture specification, not a command to begin implementation. Implementation begins only after the owner explicitly authorizes a bounded phase and approves its scope.

---

## 3. Evidence baseline and known repository state

### 3.1 Audited technical baseline

The audit observed the following source/configuration architecture:

| Layer | Observed baseline | Evidence / qualification |
|---|---|---|
| Frontend | React 19, TypeScript, Vite | Source inventory; runtime browser verification was not completed. |
| Edge/backend | Cloudflare Workers | Worker entry observed at `workers/index.ts`. |
| Static frontend hosting | Workers Static Assets | `wrangler.jsonc` configuration. Preserve; do not migrate to Pages for tidiness. |
| Database | Supabase PostgreSQL | Connected project inspection. |
| Authentication | Supabase Auth plus application authorization | Source/live behavior requires continued verification. |
| Authorization | Database-backed roles and RLS | RLS enabled on all 16 public tables observed during audit. |
| Media storage | Supabase Storage | Existing bucket observed as `fuglu-media`; branding/name migration requires separate impact analysis. |
| AI | Gemini-backed Agent A and Agent B paths | Source presence verified; production behavior not end-to-end verified. |
| Payments | SSLCommerz source integration and manual wallet references | Production credentials, callbacks, and real transaction lifecycle not verified. |
| Development bridge | Root `server.ts` with Express/Vite bridge | Do not confuse with potentially legacy `/server/*` modules. |

These are audit-time observations, not guarantees that the current repository or production environment has remained unchanged. Re-check the target branch and environment before implementation.

### 3.2 Audit evidence limitations

The repository audit was read-only and inspected commit `118025cfaa71aa9cebe29d525677420e0f5f9eb5` on `main`. It did not run a fresh local build/test suite, execute CI, or complete a production browser end-to-end session.

Therefore:
- Source presence is not proof of runtime success.
- A configured route is not proof of a working external integration.
- A database object observed in source is not proof it matches the live database.
- A downgraded/unverified feature is not a removal candidate by default.

### 3.3 Critical verified or reported risks to resolve

1. **Supabase migration drift:** live migration history included an applied migration not represented by a matching SQL file in the inspected repository migration directory; repository migration `009` was not applied in the inspected live project.
2. **Super Admin bootstrap RPC mismatch:** Worker code called a two-argument `initialize_first_super_admin` RPC while the live database exposed a one-argument signature. This is a latent first-admin/bootstrap path failure, not evidence that existing admin login is failing.
3. **Storage guardrails:** Worker upload validation exists, but the observed bucket had no configured MIME-type or file-size restriction. Direct Storage API access may bypass Worker validation depending on policy.
4. **Database advisor findings:** no critical-severity findings were returned in the audit, but SECURITY DEFINER, RLS policy-performance, permissive-policy, unused-index, and password-protection findings require individual review. An advisor warning alone is not proof of exploitability.
5. **Repository governance:** no GitHub Actions workflow or branch protection was observed at the audited point; no current CI result was available.
6. **External integrations:** payment, email, Turnstile, AI, and analytics source paths were present, but live configuration and end-to-end behavior were not established.
7. **Maintainability:** several central files are unusually large. Modularization should be incremental and behavior-preserving.
8. **Browser quality:** visual, accessibility, responsive, Lighthouse, and full customer/admin workflow verification were not completed.

---

## 4. Target architecture and system boundaries

### 4.1 Preserve the current deployment topology

**CONFIRMED direction:** retain Cloudflare Workers + Static Assets for the current application.

- React/Vite frontend builds to `dist`.
- Cloudflare Worker remains the backend/API runtime.
- Keep logical frontend/backend/module boundaries in code.
- Do not migrate to Cloudflare Pages unless evidence demonstrates a material need and the owner approves it.
- Do not rename the Worker or other infrastructure resources casually.
- Keep the root `server.ts` development bridge until its usage is proven unnecessary.
- Classify `/server/*` legacy candidates separately; do not assume they are the same as the root development bridge.

### 4.2 Database as the Single Source of Truth

**CONFIRMED architecture rule:**

- Supabase PostgreSQL is authoritative for persistent business records, identity-to-role mapping, order/payment state, and authorization decisions.
- Frontend state is presentation state, not an alternate business database.
- No duplicate/shadow tables, parallel role stores, or competing order/payment records without an approved requirement.
- Enforce constraints and critical business rules in trusted server/database layers, not only in the UI.
- Keep migrations, policies, functions, triggers, indexes, and schema changes version-controlled.
- Separate Development, Staging, and Production environments and their credentials/callback URLs.
- Never weaken RLS to work around an application bug.

### 4.3 Modular boundaries

The implementation should use cohesive modules with explicit contracts. Expected domains include:

- Authentication and authorization
- Products, categories, variants, and product attributes
- Customers and CRM
- Cart, checkout, orders, and order tracking
- Payment orchestration and provider adapters
- Media and storage
- CMS content/settings
- AI providers and agents
- Notifications/email
- Analytics and tracking
- Logs/audit events
- Backup and recovery

These are logical boundaries. They do not mandate one deployment per module, a microservice architecture, or duplicate databases. Keep the current deployment model unless a concrete constraint requires otherwise.

---

## 5. Database integrity, clean-environment recovery, and migration governance

**Priority: P0 before major database-dependent implementation.**

The repeated database/function breakage must be resolved through reproducible schema governance, not by repeatedly patching individual errors or resetting production.

### 5.1 Mandatory recovery sequence

1. **Freeze destructive operations.** Do not reset or modify the current production database during diagnosis.
2. Capture the current live schema, functions, triggers, constraints, policies, grants, extensions, and migration history.
3. Reconcile every applied migration with its exact SQL source and resulting database objects.
4. Identify the extra applied migration and determine how its SQL can be safely represented in version control without pretending it was never applied.
5. Compare migration `009` with the live `initialize_first_super_admin` function signature, grants, and Worker call contract.
6. Establish a clean, isolated Development/Staging database from the reconciled migration chain.
7. Apply migrations sequentially in that isolated environment and verify that all expected tables, constraints, indexes, functions, triggers, grants, and RLS policies exist.
8. Run clean-database provisioning tests, including first Super Admin bootstrap and normal admin/customer authorization paths.
9. Compare the clean environment with the current live schema. Record drift and prepare forward-only corrective migrations.
10. Test those migrations against a disposable copy/staging environment, including data-preservation and rollback/recovery procedures.
11. Only after review and explicit approval, schedule any production migration. Never use a production reset as the normal deployment strategy.

### 5.2 Migration rules

- One authoritative migration history per environment.
- Never edit an already-applied migration to change historical meaning.
- Never mark a migration applied without verifying its effects.
- Never assume a migration is safe merely because it succeeds on an empty database.
- Test both clean installation and upgrade from the current live schema.
- Database function signatures, grants, `search_path`, RLS behavior, and application RPC arguments must be tested as one contract.
- Maintain a schema/migration manifest or equivalent repeatable verification so repository and database drift is detectable.
- Data backfill or destructive transformations require a separate plan, backup, verification, and owner approval.

### 5.3 Super Admin bootstrap

- Reconcile the Worker RPC call and deployed SQL function signature before relying on bootstrap.
- Test fresh-database first-admin creation, duplicate invocation, unauthorized invocation, and normal login separately.
- Do not infer that current admin login is broken solely from the bootstrap mismatch.
- Preserve the owner's Super Admin governance rules in Section 6.

---

## 6. Authentication, roles, and privileged governance

### 6.1 Identity and role source

- Supabase Auth UUID is the identity key.
- Resolve role and permissions from trusted database/backend logic.
- Never trust client-supplied role claims or user-editable metadata for privileged authorization.
- Enforce authorization in backend APIs and RLS; hiding a UI button is not security.
- Admin creation is invitation-only; no public admin registration.
- Invitation records/flows should support intended recipient, role, inviter, expiry, acceptance, status, revocation, and single-use behavior, subject to reconciliation with existing implementation.

### 6.2 Roles

Known role concepts:
- Super Admin
- Admin
- Manager
- Customer

### 6.3 Super Admin protection — CONFIRMED

- CMS must not expose an action to demote or delete a Super Admin.
- A Super Admin cannot change their own role through the CMS.
- Backend APIs must enforce the same restrictions.
- Only the Database Owner may directly change or delete a Super Admin role assignment through database administration.
- The Database Owner must remain able to create another Super Admin.
- Do not add a database trigger/constraint that blocks the Database Owner from making that direct change.
- Do not add a “last Super Admin” database rule that blocks the Database Owner.
- Admin and Manager permissions must not automatically include Super Admin governance or secret-management privileges.
- MFA for privileged accounts is RECOMMENDED.

### 6.4 Permission matrix

**UNRESOLVED:** exact Admin/Manager/Customer permission matrix.

Do not invent or implement detailed permissions based only on role names. First map existing permissions and business workflows, then obtain owner approval for the final matrix. Until then, preserve existing verified permissions and avoid privilege expansion.

---

## 7. Storefront, CMS, and customer experience

### 7.1 UI/UX preservation

- Preserve current storefront and CMS visual design, navigation, page layout, responsive behavior, components, forms, tables, filters, modals, drawers, and established workflows.
- Do not force every management page into dashboard cards.
- Map routes, tabs, nested pages, modals, drawers, and actions before any navigation change.
- Preserve bilingual Bengali/English support.
- AI editing remains additive; manual editing remains available.

### 7.2 Existing commerce features to preserve

The audit found source implementations for the following; deployed operation is not implied:

- Product catalog and categories
- Product variants and stock-related fields
- Cart and wishlist
- Checkout and order creation
- Customer authentication and portal
- Order tracking
- Invoice/PDF generation
- Wholesale inquiry
- Promotional pages and promo-code-related functionality
- Existing CMS areas and controls

Do not remove or replace any item solely because it is not repeated in a new feature specification.

### 7.3 Product and stock scope

**CONFIRMED: no full Inventory Management module.**

- Preserve existing product/category/collection/variant fields, custom attributes, and stock-related behavior.
- Do not introduce a new full inventory system, stock reservation engine, or quantity-based inventory module as part of this architecture.
- Preserve existing product attributes such as Color, Size, Length, Fabric Details, and current custom fields.
- Preserve multiple colors and color-specific images where supported by the existing model.
- Where per-color availability exists or is approved: keep out-of-stock colors visible but unselectable/unpurchasable; available colors remain selectable.
- Audit current stock deduction/availability behavior before changing it. Do not create a duplicate stock source.

---

## 8. Customer management and CRM

A Customers area should integrate with existing customer and order records rather than create a parallel customer database.

Expected capabilities, subject to existing-feature mapping and phased approval:

- Customer list and profile
- Name, phone, email, and necessary contact information
- Purchase history, total spend, order count/frequency, and last purchase
- Customer-linked payment/order history and evidence
- Internal notes and activity history
- Search by name, phone, and email
- Filters based on available purchase/activity data
- Customer-specific offers/coupons where approved
- Future segmentation/campaigns are DEFERRED unless separately approved

Apply data minimization. Do not add unnecessary sensitive customer fields.

### 8.1 Payment evidence in customer history — CONFIRMED

For manual wallet payments:

- The submitted TrxID must be retained and linked to the relevant customer and order.
- The customer profile/history must allow authorized staff to find the payment reference and cross-check it later.
- Keep the canonical payment evidence in the payment/order transaction record and expose it through the customer history. Do not create an unnecessary duplicate customer-data store or copy the same payment data into unrelated profile fields.
- Retain submission time, payment method/provider, verification state, and the staff member/time for any manual verification action, subject to the final schema review.
- Screenshot evidence, when supplied, must be stored securely and linked to the same payment/order/customer context.
- Apply access controls and retention rules; do not expose payment evidence publicly.

---

## 9. Orders, fulfillment, and status integrity

- Preserve existing order workflows and records.
- Order state and payment state must be distinct concepts. A payment status must not be inferred from an order's fulfillment status, or vice versa.
- Database state is authoritative; UI movement alone does not change an order.
- Every consequential status transition must be authorized and recorded with actor and timestamp.
- Use idempotency for operations/events that may be retried.
- Order detail should expose relevant customer, product/quantity, date/time, address, payment state, notes, status history, and next action, using existing UI patterns.
- Synchronize authorized order updates with customer tracking and Customer Support where applicable.
- Validate required shipping/delivery data before relevant fulfillment transitions.

A Kanban-style Order Pipeline (for example New, Processing, Shipped, Delivered, with exception states) is a proposed UI capability, not permission to replace existing statuses before mapping them.

**UNRESOLVED:** exact return/refund workflow, courier integrations, and final order-status taxonomy. Preserve existing behavior until these are audited and approved.

---

## 10. Payments and checkout

### 10.1 Payment architecture — CONFIRMED

The architecture must support three independently configurable online payment choices:

1. **Manual Payment**
2. **Direct Merchant API**
3. **SSLCommerz**

**Cash on Delivery (COD) remains a separate existing/required checkout method and must be preserved.** Do not remove COD when implementing the three online-payment choices.

Bank Transfer is **not enabled in the initial checkout release**. Keep the architecture extensible for a future addition, but do not display or activate it initially.

Each client/merchant deployment may enable only the payment methods it has configured and approved. Do not show an unconfigured gateway in checkout.

### 10.2 Checkout UI behavior — CONFIRMED

- Present the available methods as clear selectable sections/cards consistent with the existing design system.
- When a user selects a method, expand that method's content and collapse the others, with a restrained transition/animation.
- Show only the fields and instructions relevant to the selected method.
- Preserve accessibility, keyboard interaction, validation, and mobile usability.
- Do not redesign unrelated checkout UI.

### 10.3 Manual Payment — CONFIRMED

Supported wallet choices:
- bKash
- Nagad
- Rocket

Flow:
1. Customer selects Manual Payment and then the relevant wallet/provider.
2. Display the merchant's configured recipient number and clear provider-specific payment instructions.
3. Explain in plain language that the customer should send the money using their own wallet/account and must enter the transaction reference after payment.
4. **TrxID is mandatory.** Do not allow manual-payment order submission without a TrxID.
5. Provide a screenshot upload control.
6. **Screenshot is optional.** A customer must be able to complete the order without uploading a screenshot.
7. If supplied, attach the screenshot to the payment/order/customer record. If omitted, the order still proceeds into the manual-payment verification-pending state.
8. Authorized staff independently checks the payment against the provider/merchant account and submitted reference.
9. Staff manually marks the payment as Paid only after verification.
10. If no screenshot was supplied, staff must complete the payment confirmation before the order is released for dispatch/delivery. Do not treat the TrxID alone as proof of settlement.

Customer-facing copy must explain what a TrxID is and where to find it. Do not assume customers understand the abbreviation.

### 10.4 Manual-payment data and verification

Conceptual information to preserve (not a claim that these exact columns already exist):

- Customer reference
- Order reference
- Payment method/provider
- Submitted TrxID
- Submission timestamp
- Optional screenshot object reference
- Payment verification status
- Verifier identity and verification timestamp
- Rejection/exception reason where applicable

Use the existing payment transaction model if suitable; extend it through reviewed migrations rather than creating a competing payment system.

TrxID must be queryable from authorized customer history/order/payment views for future cross-checks. Avoid logging full payment evidence in general application logs.

### 10.5 Direct Merchant API — CONFIRMED direction

- Integrate bKash, Nagad, and Rocket through each provider's own merchant API when the merchant obtains the required credentials and provider access.
- Keep each provider adapter isolated from other providers.
- A verified server-side success event may mark the payment Paid automatically.
- Validate callback authenticity and/or query provider transaction status according to the provider's documented contract.
- Never trust client-side success screens or client-supplied payment status.
- Handle retries, duplicate callbacks, delayed events, and out-of-order events idempotently.
- Keep credentials server-side and out of source control, frontend bundles, prompts, and logs.

The architecture must not claim these direct integrations are already implemented. Provider access, credentials, API contracts, and production tests remain prerequisites.

### 10.6 SSLCommerz — CONFIRMED direction

- Keep SSLCommerz as an independent checkout option and provider adapter.
- Use the existing integration where it is correct; do not replace it without evidence.
- Verify session creation, success/fail/cancel callbacks, IPN authenticity/signature, transaction/order linkage, amount/currency, and idempotency.
- A verified server-side callback/IPN or provider verification result may mark the payment Paid automatically.
- Sandbox and live credentials/configuration must be separate.
- Production readiness requires a real end-to-end test transaction and reconciliation evidence.

Existing `workers/sslcommerz.ts` source was observed to contain session/callback handling, but this does not establish production end-to-end correctness.

### 10.7 Shared payment contract and isolation

- Use one canonical payment/order transaction model and a shared payment orchestration contract.
- Provider adapters implement provider-specific operations behind that contract.
- Keep Manual, Direct Merchant API, and SSLCommerz isolated so a provider can be disabled or removed without breaking unrelated checkout/order logic.
- Do not create a separate order/payment database per provider.
- Keep payment status separate from order fulfillment status.
- Payment callbacks must be authenticated, validated, and idempotent.
- Preserve transaction history when a provider is disabled or removed.
- Refund APIs/workflows are not automatically included; scope them only after owner approval and provider capability verification.

### 10.8 COD

- Preserve COD as a distinct checkout method.
- COD orders are not marked Paid merely because the order was created.
- Record collection/confirmation through the authorized existing business workflow.
- Do not mix COD collection status with wallet/gateway transaction status.

---

## 11. Media, image processing, and storage

### 11.1 Storage boundaries — CONFIRMED

- Supabase Storage remains the primary storage for product images and website media.
- Supabase PostgreSQL stores references, metadata, and relationships—not image binaries in ordinary business rows.
- Cloudflare R2 is for system backup/archive only, not primary storefront media.
- Preserve existing media URLs and references unless a migration plan proves a safe change.

### 11.2 Upload hardening

- Retain server-side upload validation.
- Add storage-level file-size and MIME restrictions as defense in depth after reviewing current access policies and legitimate media types.
- Verify direct Storage API paths cannot bypass required validation.
- Do not change public/private bucket visibility until the content stored there is classified.
- Preserve image upload, crop, compression, preview, and media-management workflows.

### 11.3 Image processing

Automatic image optimization/compression is a target capability, but implementation must be reconciled with the existing pipeline. Preserve visual quality and original references.

**UNRESOLVED:** original-image retention policy. Do not permanently delete originals or add an expensive archival policy without owner approval.

Normal video upload/playback may be preserved if present and required. Video generation is excluded under Section 13.

---

## 12. AI providers and agents

### 12.1 Existing agents

Preserve and reconcile existing:
- Agent A — CMS Operations
- Agent B — Customer Support

Do not create duplicate agents if the existing agents can be extended. Customer Support serves the website; CMS configures, monitors, and tests it. CMS Operations has an authorized CMS interaction surface.

### 12.2 Provider configuration

Target capability, integrated with the existing AI/CMS area:

- Multiple providers/models
- Connection tests
- Active/inactive state and priority
- Manual provider switching
- Automatic fallback for transient provider failures
- Global provider settings and per-agent routing
- Bounded retries, timeouts, and circuit-breaker behavior
- Secure server-side credential storage and masked display

Do not fallback on authorization failures, business-rule failures, or invalid user input. Do not expose provider credentials in the frontend.

### 12.3 Allowed AI scope — CONFIRMED

- Authorized CMS operations
- Writing, improving, and editing content
- Customer Support
- CMS Operations
- Existing useful image analysis, where distinct from generation

AI actions must use the acting user's authorization. Consequential operations should require human approval bound to the exact validated action and arguments; do not let an LLM reinterpret a different action at confirmation time.

### 12.4 Prohibited AI scope — CONFIRMED / OUT OF SCOPE

- Image generation
- Video generation
- Audio generation
- Unnecessary image/video/audio generation API integrations
- Unauthorized CMS or database changes

A previously observed Promotional Reel Generator produced `.webm` client-side via canvas. Its actual scope and dependencies must be traced. Remove/disable only confirmed video-generation functionality after explicit approval; preserve ordinary video upload/playback/media capabilities where required.

### 12.5 AI operations and cost control

RECOMMENDED capabilities, after checking for existing equivalents:

- Usage/cost tracking
- Agent execution/error logs
- Failure recovery
- Prompt/configuration versioning
- Human approval queue for consequential actions

Do not create duplicate logs/configuration systems if equivalent capabilities already exist.

---

## 13. Logs, auditability, and monitoring

Preserve existing observability and add missing capabilities without conflating different log types.

Expected categories:
- Error Logs
- Activity Logs
- Audit Logs
- Agent Logs

Where appropriate, record:
- Actor
- Timestamp
- Request/correlation ID
- Module/function
- Severity
- Error code/message
- Execution status

Requirements:
- Authorized search, filtering, and export.
- Do not expose secrets, credentials, tokens, passwords, service keys, or unnecessary PII.
- Separate Cloudflare runtime/observability data from application audit records and business activity.
- Log consequential role, payment, order, and CMS changes.
- Establish logging foundations early; phase the full CMS UI if necessary.
- Do not log raw payment screenshots or unnecessary full payment data.

---

## 14. Backup, download, and disaster recovery

### 14.1 Purpose and storage — CONFIRMED

- Backup is a required architecture capability.
- Cloudflare R2 is the optional remote backup destination.
- Supabase Storage remains primary media storage.
- Support both:
  1. R2 cloud backup.
  2. A user-triggered backup archive that can be downloaded to the user's local computer.

### 14.2 Backup contents

The backup plan must account for:
- PostgreSQL database backup, including schema and required data
- Supabase Storage media objects
- Required documents and system-owned files
- Configuration/recovery metadata and dependency information

Do not treat a JSON export as a complete database backup. Do not include plaintext secrets or service-role credentials in the archive.

### 14.3 Execution architecture

- CMS action creates a backup job and displays its state.
- A dedicated external runner performs large database exports and media packaging.
- Preferred runner: controlled VPS scheduled job or another explicitly approved external runner.
- Worker may create/control/query jobs and issue authorized download access; it must not synchronously build a large database/media ZIP inside a Worker request.
- The runner packages a timestamped archive with version/manifest metadata and integrity checks.
- Upload to R2 when configured.
- For local download, the browser downloads the server-generated archive; the browser does not attempt to independently scrape and bundle the full database and Storage contents.
- Show job status, created time, size, destination, and success/failure.
- Encrypt backups at rest/in transit as appropriate and define retention.
- Test restoration regularly; a successful upload alone is not proof of recoverability.

### 14.4 CMS access

**CONFIRMED:** Super Admin, Admin, and Manager should have access to the backup capability.

The exact permission split for initiating, downloading, deleting, and restoring backups must follow the approved role matrix. **RECOMMENDED:** restrict restore/destructive recovery actions to the highest privileged operator with explicit confirmation and a tested recovery procedure.

### 14.5 Deferred operational details

**UNRESOLVED:** backup frequency, retention duration, encryption/key custody, and exact restore authorization. Do not invent production values. Define them before enabling automated production backups.

---

## 15. Branding and Fuglu legacy cleanup

**CONFIRMED objective:** customers and client-facing CMS users must not see the former “Fuglu Collection” identity.

Rules:
- Replace customer-facing Fuglu branding/content with DP Fashion identity.
- Rename technically safe identifiers to DP/neutral names where dependency analysis proves it safe.
- Preserve useful functionality if it can be safely renamed and reused.
- Do not delete useful code simply because it contains a Fuglu name.
- Investigate all references, including content/data files, image paths, cookies/session identifiers, Worker headers, package metadata, database function aliases, migration filenames, and documentation.
- Renaming cookies may invalidate active sessions; plan compatibility/expiration behavior.
- Renaming media paths requires checking database URLs and references.
- Worker/resource names are infrastructure identities; do not rename casually.
- Never rewrite/delete applied migration history. Use forward migrations for database-level naming changes.
- Unknown dependencies must be traced before removal.

Previously identified candidates include:
- `FUGLU_BLUEPRINT.md`
- `data/fuglu-store.json`
- `src/assets/images/fuglu_*`
- `server/auth.ts` cookie names
- `workers/index.ts` legacy response header
- `server/agentTools.ts` fallback references
- `002_fuglu_master_enhancements.sql`
- `is_fuglu_admin()` alias
- `package.json` package name

This list is not a deletion list. Each item requires classification and impact analysis.

---

## 16. Deployment, Git, and environment governance

### 16.1 Branch safety

- `main` remains the production reference branch unless the owner explicitly changes that policy.
- Future implementation must happen on a separate non-production working branch, for example `architecture-refactor` or a purpose-specific database-recovery branch.
- Create that branch from the verified latest `main` only after checking working-tree state and deployment branch rules.
- Confirm Cloudflare branch/deployment configuration so a feature branch cannot accidentally deploy to production.
- Do not force-push, overwrite, or directly experiment on production `main`.
- Use small, reviewable commits and bounded phases.
- Merge only after acceptance and regression testing.
- Verify Google AI Studio Git integration branch behavior before relying on it for implementation.

**Current execution boundary:** no branch has been created as part of this architecture finalization. No repository or deployment changes are authorized by this document alone.

### 16.2 CI and release gates

The audit did not observe a GitHub Actions workflow or branch protection at the inspected point. Establish appropriate CI and branch governance before substantial refactoring.

Where available, run and record:
- Dependency/install reproducibility
- Typecheck
- Lint
- Unit/integration tests
- Production build
- Migration validation against clean and upgrade databases
- Authorization/RLS tests
- Payment callback/idempotency tests
- Media upload/access tests
- Deployment preview smoke tests

Never claim a test passed unless it was actually run. Record skipped/unavailable tests explicitly.

### 16.3 Environment separation

- Separate Development, Staging, and Production Supabase/Cloudflare configuration.
- Verify environment-specific secrets, origins, callbacks, and deployment targets.
- Keep `ENABLE_MOCK_FALLBACK=false` in production.
- Mock data must never silently replace live production data.
- Service-role and provider credentials remain server-side only.
- Do not expose secret values in code, logs, prompts, screenshots, or architecture documents.

---

## 17. Implementation phases and dependency order

Each phase requires an explicit owner go-ahead, a bounded change list, acceptance criteria, and a recovery plan.

### Phase 0 — Read-only baseline and safety snapshot

- Confirm target branch/commit and working-tree state.
- Verify production/staging deployment mapping.
- Capture current database schema and migration history.
- Inventory current routes, permissions, payment flows, storage policies, and integrations relevant to the phase.
- Preserve backups and uncommitted work.
- No destructive changes.

### Phase 1 — Database and clean-install reliability (P0)

- Reconcile migration history and live schema.
- Resolve bootstrap RPC signature/grant mismatch.
- Build a clean isolated database from the reconciled migration chain.
- Test both clean provisioning and upgrade paths.
- Validate RLS and role resolution.
- Prepare forward-only production migrations only after staging validation.

### Phase 2 — Security and operational foundations (P1)

- Review SECURITY DEFINER functions, `search_path`, execute grants, and caller authorization.
- Review permissive RLS policy combinations and performance findings.
- Configure Storage bucket size/MIME restrictions after confirming legitimate use.
- Add CI/branch protection and deployment isolation.
- Validate production origin/allowlist configuration.

### Phase 3 — Payment reliability and checkout evolution

- Map current checkout/payment schema and UI.
- Implement the shared payment contract and isolated adapters.
- Implement manual TrxID-required/screenshot-optional evidence capture.
- Ensure TrxID is retained in customer-linked payment history.
- Verify Direct Merchant API providers individually when credentials/contracts are available.
- Verify SSLCommerz callbacks/IPN and idempotency.
- Preserve COD and existing order history.
- Test payment/order state separation and dispatch blocking for unverified manual payments.

### Phase 4 — Controlled modularization and branding

- Refactor oversized modules incrementally with behavior parity.
- Trace and safely rebrand Fuglu references.
- Preserve migration history, sessions, media references, and infrastructure identity.
- Remove only explicitly approved, proven-obsolete functionality.

### Phase 5 — Backup, observability, AI and approved CMS extensions

- Implement external backup runner, R2 upload, local archive download, retention, and restore tests.
- Add missing logs/monitoring without duplicating existing observability.
- Extend existing AI agents/provider configuration within the allowed scope.
- Implement approved CRM/follow-up/order-pipeline enhancements after mapping existing capabilities.
- Keep image/video/audio generation excluded.

### Phase 6 — Acceptance and controlled release

- Verify all new acceptance criteria.
- Regression-test existing storefront and CMS features and visual behavior.
- Test roles and RLS for each approved role.
- Verify clean-install and upgrade migrations.
- Test real payment sandbox/live flows as appropriate.
- Test media upload/rendering and backup restoration.
- Verify production build and deployment preview.
- Review exact diff for unintended changes.
- Obtain owner acceptance before merge/release.

---

## 18. Acceptance criteria

A phase is not complete because code was written. It is complete only when its acceptance criteria are demonstrated.

### Database
- A clean isolated database can be provisioned from the authoritative migration chain.
- Upgrade from the current supported schema succeeds without data loss.
- Worker RPC signatures, SQL functions, grants, and RLS policies match.
- First Super Admin bootstrap and normal authentication paths are independently tested.
- No unexplained migration drift remains.

### Security
- Privileged authorization is server/database enforced.
- RLS is tested for each relevant role and customer ownership boundary.
- Storage validation cannot be bypassed through an unintended direct path.
- Secrets are not exposed in client bundles, logs, or repository files.

### Payments
- COD remains available.
- Manual wallet payment requires TrxID and allows order submission without a screenshot.
- Optional screenshot, when uploaded, is stored and linked to the correct customer/order/payment.
- TrxID can be retrieved from authorized customer/payment history for cross-checking.
- Manual payment remains unconfirmed until staff verification.
- Unverified manual payments cannot be released for dispatch/delivery.
- Direct Merchant API and SSLCommerz only mark Paid after trusted server-side verification.
- Duplicate callbacks/retries do not create duplicate payment effects.
- Payment and fulfillment states remain distinct.

### Preservation and UX
- Existing routes, features, CMS controls, data, and workflows remain functional unless specifically approved otherwise.
- Existing visual design and responsive behavior are regression-checked.
- Bengali/English support remains intact.
- Manual content editing remains available.
- No image/video/audio generation capability is introduced.

### Backup and recovery
- Database and required media/documents are included in the backup.
- R2 upload and local archive download both work when configured.
- Secrets are excluded.
- Archive integrity is checked.
- Restore is tested in an isolated environment.

### Delivery
- CI/build/test results are recorded honestly.
- Feature branch cannot deploy unintentionally to production.
- Owner reviews and accepts the exact change set before merge.

---

## 19. Decision register

| ID | Decision / topic | Status | Rule |
|---|---|---|---|
| D01 | Preservation-first evolution | **CONFIRMED** | No rebuild or feature removal without approval. |
| D02 | Existing UI/UX and workflows | **CONFIRMED** | Preserve by default. |
| D03 | Supabase PostgreSQL as business-data source of truth | **CONFIRMED** | No competing data stores. |
| D04 | Cloudflare Workers + Static Assets | **CONFIRMED** | Keep current deployment topology. |
| D05 | Auth UUID and DB-backed authorization | **CONFIRMED** | Never trust client role claims. |
| D06 | Super Admin governance | **CONFIRMED** | Database Owner retains direct DB authority. |
| D07 | Full Inventory Management | **OUT OF SCOPE** | Preserve existing product/variant stock fields and behavior only. |
| D08 | COD | **CONFIRMED** | Preserve as a separate checkout method. |
| D09 | Manual wallet payment | **CONFIRMED** | bKash/Nagad/Rocket; TrxID mandatory; screenshot optional. |
| D10 | Customer-linked payment evidence | **CONFIRMED** | Retain TrxID and optional screenshot reference for cross-checking. |
| D11 | Direct merchant APIs | **CONFIRMED direction** | Isolated provider adapters; implementation awaits provider access and verification. |
| D12 | SSLCommerz | **CONFIRMED direction** | Separate selectable method; verified callbacks only. |
| D13 | Bank Transfer initial checkout | **DEFERRED** | Do not show/enable initially. |
| D14 | Supabase Storage | **CONFIRMED** | Primary media storage. |
| D15 | Cloudflare R2 | **CONFIRMED** | Backup destination only. |
| D16 | Backup local download and R2 | **CONFIRMED** | Support both modes through server-generated archives. |
| D17 | Backup access for Super Admin/Admin/Manager | **CONFIRMED** | Detailed restore/delete permissions follow role matrix. |
| D18 | Fuglu customer-facing identity | **CONFIRMED** | Remove/replace identity; preserve reusable functionality. |
| D19 | AI agents A/B | **CONFIRMED preserve** | Extend existing agents; no duplicate agents. |
| D20 | AI content/CMS/support scope | **CONFIRMED** | Authorized CMS operations, content editing, support. |
| D21 | Image/video/audio generation | **OUT OF SCOPE** | Do not introduce generation features or unnecessary APIs. |
| D22 | Logs and monitoring | **RECOMMENDED / phased** | Reuse existing equivalents; avoid duplicate systems. |
| D23 | Clean DB/migration recovery | **P0 REQUIRED** | Reconcile drift and prove clean-install/upgrade paths before major changes. |
| D24 | Detailed Admin/Manager/Customer permissions | **UNRESOLVED** | Owner approval required. |
| D25 | Original image retention policy | **UNRESOLVED** | Do not delete originals without approval. |
| D26 | Return/refund and courier scope | **UNRESOLVED** | Preserve current behavior; no assumed new integration. |
| D27 | Optional campaigns/abandoned cart/profit analytics | **DEFERRED / owner review** | No automatic scope expansion. |
| D28 | Final CMS navigation | **UNRESOLVED** | Map current routes and controls before changes. |
| D29 | Legacy module deletion | **UNRESOLVED** | Dependency proof and owner approval required. |
| D30 | Backup schedule/retention/key custody | **UNRESOLVED** | Define before production automation. |
| D31 | Production restore permissions | **UNRESOLVED** | Decide through the role matrix; restrict destructive actions. |
| D32 | Branch creation and implementation | **NOT AUTHORIZED YET** | Separate branch is a future implementation step; none created here. |

---

## 20. Risks and explicit non-assumptions

- This architecture does not certify the current production deployment as healthy.
- This architecture does not prove every existing feature is operational.
- This architecture does not authorize a production database reset or destructive rebuild.
- This architecture does not assert that direct bKash/Nagad/Rocket merchant APIs are already implemented or credentials are available.
- This architecture does not assert SSLCommerz production callbacks are fully verified.
- This architecture does not define the final role permission matrix.
- This architecture does not approve deleting legacy code, media originals, old database functions, or migration files.
- This architecture does not authorize a Cloudflare Pages migration or Worker/resource rename.
- This architecture does not authorize image, video, or audio generation.
- This architecture does not authorize code, database, branch, deployment, or configuration changes without a separate implementation approval.

---

## 21. Final implementation gate

Before any implementation phase starts, the implementation agent must:

1. Read this document as the canonical architecture specification.
2. Confirm the target repository, branch, commit, and deployment environment.
3. Identify the exact files, database objects, APIs, and integrations affected.
4. Separate verified facts from assumptions and recommendations.
5. State the phase scope, dependencies, risks, tests, and recovery plan.
6. Obtain explicit owner authorization for that phase.
7. Make only bounded, reviewable changes.
8. Report actual test/build/deployment outcomes without claiming unrun checks passed.
9. Stop and ask the owner if new evidence contradicts a confirmed decision or reveals a destructive/data-integrity risk.

**No implementation is authorized merely by creating, downloading, or declaring this document the source of truth.**

---

**End of DP Fashion Architecture Freeze v1.4**
