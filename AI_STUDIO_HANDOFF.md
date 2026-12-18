# DP Fashion — AI Studio Handoff

This file records work performed directly on `main` by an external technical architecture assistant. It is intended to be read before AI Studio continues editing this repository.

## Collaboration rules

- Work from the latest `main`; pull before making or pushing further changes.
- Preserve commits already present on `main`. Do not reset, force-push, or overwrite unrelated work.
- Review this handoff and the latest commit history before editing.
- Keep production secrets out of source code, frontend variables, and Git history.
- Do not apply production database migrations without reviewing the exact SQL, verifying migration history, and confirming a recoverable backup.
- Do not disable server-side security checks to make a test pass.

## Verified changes and runtime state (2026-12-15)

- Commit `672cf80cda06a66540b6364c99926e3f5287b5a7` added the Supabase project URL and public publishable key to `wrangler.jsonc` as Worker runtime vars. The service-role key remains a Worker secret and is not stored in this repository.
- Cloudflare Worker `dp-studio-store-front` has a deployed version `62298d4e-ce4d-4858-ac09-205e36592844` receiving 100% traffic. Runtime settings inspection confirmed `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and secret binding `SUPABASE_SERVICE_ROLE_KEY` are present.
- The repository already contains `src/components/TurnstileWidget.tsx`. `CheckoutModal.tsx` renders it, receives a token, and passes `turnstileToken` to `/api/orders/place`. The Worker validates it through Cloudflare Siteverify.
- The Turnstile frontend reads `VITE_TURNSTILE_SITE_KEY`. The Worker expects secret `TURNSTILE_SECRET_KEY`. These are currently absent from the inspected Worker/build configuration; production COD checkout remains blocked until both sides are configured.
- Do not add a new Turnstile component or duplicate the existing integration. First configure the two keys, then test the real checkout flow.
- Supabase project `tyeebvrgypbjcuivyezz` is `ACTIVE_HEALTHY`. Applied migration history currently includes `001` through `008` and `20261215074230_security_hardening_trigger_functions`. Migration `009_super_admin_bootstrap_hardening.sql` is not shown as applied. No migration was run as part of this handoff.

## Owner action required — Cloudflare Turnstile

Create a widget in the Cloudflare account that owns the DP Fashion Worker:

1. Open Cloudflare Dashboard → **Turnstile** → **Add widget**.
2. Widget name: `DP Fashion Production Checkout`.
3. Hostname: `dpfashion.com` (add `www.dpfashion.com` only if the site is actually served there).
4. Mode: **Managed**. Region: **Rest of World**.
5. Create the widget and copy its **Site Key** and **Secret Key**.

Configure the keys separately:

- Add the **Site Key** as build-time variable `VITE_TURNSTILE_SITE_KEY` in the environment that builds the Vite frontend, then rebuild/redeploy the Worker assets.
- Add the **Secret Key** as a Cloudflare Worker runtime Secret named exactly `TURNSTILE_SECRET_KEY` for `dp-studio-store-front`.
- Never commit the Secret Key or put it in a `VITE_*` variable.
- After deployment, test checkout on `https://dpfashion.com`; confirm a Turnstile token is produced, Siteverify accepts it, and a COD order persists in Supabase.

## Current UAT priorities

1. CMS image/text edits persist to Supabase and become visible on the public storefront.
2. COD order creation works end-to-end with Turnstile.
3. Admin order list shows persisted orders and status changes.
4. Customer authentication and Super Admin authorization are verified.
5. Storefront catalogue, product details, search/filter, cart, and wishlist are exercised.

Payment gateways, tracking pixels, GTM/GA4, AI agents, wholesale inquiry, and support tickets are outside the immediate UAT blocker scope unless the owner changes scope.

## Verification discipline

A deployed Worker version is not proof that CMS, authentication, or order flows pass end-to-end. Record each flow as verified only after a real browser test and database read-back. Keep untested features marked unverified.
