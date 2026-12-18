# DP FASHION — PROJECT CONSTITUTION & FEATURE CONTROL REGISTER

**File:** `DPFASHION_PROJECT_CONSTITUTION.md`  
**Document ID:** DPF-ARCH-001  
**Status:** ACTIVE — Canonical project reference  
**Owner:** DP Fashion project owner  
**Last updated:** 14 December 2026  
**Repository currently reviewed:** `dpstudiosoft-hub/DP-studio-store-front` (`main`)  

---

## 1. Purpose and authority

This document is the single canonical reference for DP Fashion's approved product scope, architecture, feature inventory, implementation status, and change history.

Every future feature request, code change, refactor, deployment, AI-generated implementation task, and audit MUST be checked against this document before work begins and after work is completed.

### Authority rules
1. This file (`DPFASHION_PROJECT_CONSTITUTION.md`) is the canonical DP Fashion project reference at the repository root.
2. Existing Markdown files, blueprints, setup notes, comments, and AI-generated plans are supporting material only.
3. If two sources conflict, follow this document's approved decisions and record the conflict in the Decision Log. If unapproved, mark `PENDING DECISION`.
4. Never treat a visible UI element, placeholder, mock response, local-only behavior, or unverified configuration as a completed feature.

## 2. Project identity and scope boundary
- Active project name: **DP Fashion** (formerly DP Studio / Digital Point Fashion).
- Canonical domain: `dpfashion.com` (**PENDING** owner domain registration/verification; configurable via environment variables).
- Brand Crest Logo: Official embroidered faceted "dp" crest logo (`src/assets/images/dp_fashion_crest_logo.jpg`).
- Scope: One DP Fashion retail website only. Wholesale is inquiry-form only (no B2B portal, bulk cart, or wholesale pricing login).
- **Excluded:** AI-generated product image creation and AI promotional video generation are strictly out of scope.

## 3. Approved technology architecture
| Layer | Approved technology | Responsibility |
|---|---|---|
| Application development | Google AI Studio | Primary environment for building and evolving the application. |
| Frontend/application | TypeScript + React + Vite + Tailwind | Storefront, customer experience, admin interface and client-side workflows. |
| Backend/data/auth | Supabase | PostgreSQL database, authentication, user management, storage and backend data services. |
| Hosting/delivery/infrastructure | Cloudflare | Production hosting/deployment, edge Worker/API delivery, routing, security and rate-limiting. |
| AI services | Google Gemini API (via server-side proxy routes `/api/agent-a` and `/api/agent-b`) | Exactly two AI agents: Customer Service (Agent A) and Website Administration (Agent B). |
| Payments | SSLCommerz + Manual MFS (bKash, Nagad, Rocket) + Manual Bank + COD | Payment initiation, webhook/IPN verification, manual reference verification, and COD state. |
| Marketing/analytics | Meta Pixel/CAPI, TikTok Pixel, GTM, GA4 | Consent-aware analytics and conversion tracking. |

## 4. The Two Approved AI Agents

DP Fashion features **exactly two AI agents** with strict access boundaries:

### Agent A — Customer Service Agent
- **Responsibility:** Answer customer questions about products, stock availability, order status, and business policies in Bengali and English.
- **Access Restrictions:** Read-only access to published public products, categories, CMS, and authenticated customer's own order status. Cannot modify data or execute administrative commands.

### Agent B — Website Administration and Data Management Agent
- **Responsibility:** Assist the owner/admin in managing website content, product catalog, inventory, and merchandising.
- **Permission & Safety Rules:** Must request explicit owner permission before executing any database mutation, content update, or media upload. Server-side role checks (`super_admin` / `admin`) and audit logging are strictly enforced.

## 5. Order Number Format (DEC-10)
- **New Orders:** Must use format `DP-YYYY-NNNNN` (e.g. `DP-2026-10421`).
- **Legacy Compatibility:** Existing historical orders using the `FC-YYYY-NNNNN` prefix remain fully supported across order tracking, invoice generation, Agent B lookup, and webhook callbacks.

## 6. Payment Methods (DEC-02 / DEC-03)
Supported options:
1. SSLCommerz (online gateway).
2. Manual Bank Transfer.
3. Manual bKash.
4. Manual Nagad.
5. Manual Rocket.
6. Cash on Delivery (COD).
*Rule:* Submitting a transaction reference or manual receipt does not automatically mark an order as paid; manual verification by an authorized admin is required.

## 7. Change log
| Date | Change | Evidence / reference |
|---|---|---|
| 2026-12-14 | Updated root Constitution to incorporate final owner decisions: exact 2-agent scope, removal of AI media generation, 6 approved payment options, and `DP-` order number prefix with legacy `FC-` support. | Owner Constitution directives (14 Dec 2026). |
| 2026-12-14 | Replaced brand name and logo across storefront, CMS defaults, HTML headers, metadata, and test assertions to **DP Fashion**, integrating the official embroidered faceted crest logo asset. | Owner branding instruction & new logo asset. |

---
**End of canonical project reference.**
