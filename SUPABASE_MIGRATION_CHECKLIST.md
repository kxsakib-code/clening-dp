# DP Fashion — Supabase Migration, RLS & Auth Checklist

**Supabase Project ID:** `tyeebvrgypbjcuivyezz`  
**Storage Bucket:** `fuglu-media` *(technical bucket identifier retained for compatibility)*  
**Primary Super Admin:** `sakib.trisutro@gmail.com`  
*(Complementing `/setup-instructions/01-supabase-configuration.txt` with exact repository migrations `001`–`009`)*

---

## 1. Exact SQL Migration Execution Order

*(Phase 2 Note: Fixed single-dollar `$;` PL/pgSQL `DO $$` closing delimiter syntax errors in migrations `001`, `002`, `004`, `005`, and `006` so all `001`–`009` files use balanced `$$;` delimiters.)*

Run each file sequentially in **Supabase Dashboard -> SQL Editor** (`001` through `009`) if not already applied on the target project:

| Order | File | Purpose | Notes / Compatibility |
|---|---|---|---|
| 1 | `supabase/migrations/001_initial_schema.sql` | Core tables (`admins`, `categories`, `products`, `product_stock`, `promo_pages`, `customers`, `orders`, `order_tracking`, `support_tickets`, `site_settings`), `is_dp_admin()`, `is_dp_super_admin()`, `is_fuglu_admin()`, `place_order_atomic` | Base schema & Realtime on `product_stock` (`$$;` syntax fixed) |
| 2 | `supabase/migrations/002_fuglu_master_enhancements.sql` | Subcategories (`parent_id`, `level`), product color/work/fabric specs, `promo_codes`, `site_analytics_events`, `wishlists`, `cmsVersions` support | Expands storefront & CMS features (`$$;` syntax fixed) |
| 3 | `supabase/migrations/003_security_and_scalability_hardening.sql` | `initialize_first_super_admin(uuid)` (superseded by `009`), `manage_admin_account(...)`, locked `place_order_atomic` (server-authoritative totals/promo), analytics RPCs | Critical security RPC layer |
| 4 | `supabase/migrations/004_fk_constraints_and_indexes.sql` | Foreign keys (`support_tickets`, `promo_pages`, `wishlists`), `product_stock` unique `(product_id, variant_id)`, lookup indexes | Data integrity & query performance (`$$;` syntax fixed) |
| 5 | `supabase/migrations/005_updated_at_triggers_and_integrity.sql` | `updated_at` triggers and DB constraints | Automatic audit timestamps (`$$;` syntax fixed) |
| 6 | `supabase/migrations/006_rls_customer_admin_isolation.sql` | Strict RLS separating anon, customer (`auth.uid()`), and admin (`public.is_dp_admin()`); storage policies for `fuglu-media` | Protects PII & `admin_integrations` (`$$;` syntax fixed) |
| 7 | `supabase/migrations/007_atomic_product_inventory_rpc.sql` | `save_product_atomic(p_product, p_variants)` transactional upsert + orphan variant cleanup | Prevents partial catalog/stock drift |
| 8 | `supabase/migrations/008_production_readiness.sql` | `payment_transactions`, `email_logs`, `media_assets`, `orders` payment gateway columns, `awaiting_gateway` status, `sync_order_tracking_from_orders` trigger | Required for SSLCommerz, Resend logs & media audit |
| 9 | `supabase/migrations/009_super_admin_bootstrap_hardening.sql` | Replaces `initialize_first_super_admin(uuid)` with `initialize_first_super_admin(p_uid uuid, p_expected_email text default null)` | Enforces `exclusive mode` lock on `public.admins`, `email_confirmed_at is not null`, `p_expected_email` verification, and `service_role`-only execution |

---

## 2. Admin UID & RLS Verification (`sakib.trisutro@gmail.com`)

PostgreSQL RLS (`public.is_dp_admin()`, `public.is_dp_super_admin()`, `manage_admin_account`, and `admins_select`) strictly compares `auth.uid() = public.admins.uid`. If `public.admins` is empty or differs from `auth.users.id`, direct Supabase browser RPCs (`fetchCurrentAdminRole`, `manage_admin_account`) return null/forbidden and lock the Admin Roles panel.

Run this **read-only verification query** first in Supabase SQL Editor:

```sql
select
  u.id as auth_uid,
  u.email as auth_email,
  u.email_confirmed_at,
  a.uid as admin_uid,
  a.email as admin_email,
  a.role
from auth.users u
full outer join public.admins a
  on lower(a.email) = lower(u.email)
where lower(coalesce(u.email, a.email)) = 'sakib.trisutro@gmail.com';
```

### Expected Result
- `auth_uid = admin_uid` (non-null matching UUID)
- `email_confirmed_at` is populated (verified email)
- `role = 'super_admin'`

### Safe Initial Bootstrap & Reconciliation
- **Option A — Secure In-App / API One-Time Bootstrap (Preferred):**
  1. Ensure Worker secret `INITIAL_SUPER_ADMIN_EMAIL` is set via `npx wrangler secret put INITIAL_SUPER_ADMIN_EMAIL` (matching the owner email).
  2. Sign up / sign in on `/admin` with that verified email and click **Activate Primary Super Admin** (`POST /api/admin/bootstrap-super-admin`).
- **Option B — SQL Editor Fallback (Only if `public.admins` has 0 rows):**
  ```sql
  select public.initialize_first_super_admin('<AUTH_USERS_UUID>'::uuid, 'sakib.trisutro@gmail.com');
  ```
- If `public.admins` has a row for `sakib.trisutro@gmail.com` with an outdated `uid` (while `auth.users.id` differs), update it atomically inside a transaction (`service_role` / SQL Editor only) so `admins.uid = auth.users.id` without adding duplicate rows. Never remove `sakib.trisutro@gmail.com` super_admin access.

---

## 3. Storage, Auth & Realtime Verification Checklist

- [ ] **Storage Bucket:** Verify bucket `fuglu-media` exists in **Storage** and is set to **Public bucket** (`006_rls_customer_admin_isolation.sql` policies active for admin-only upload/update/delete).
- [ ] **Realtime Publication:** Confirm `public.product_stock` is included in `supabase_realtime`.
- [ ] **Authentication URL Configuration:**
  - Set **Site URL** to `https://dpfashion.com`.
  - Add **Redirect URLs**: `https://dpfashion.com/**`, `https://www.dpfashion.com/**`, `http://localhost:3000/**` *(dev only)*.
  - Do **NOT** add `trisutro.bond` or `mail.trisutro.bond` to Site URL or Redirect URLs.
- [ ] **Auth Providers & Custom SMTP:**
  - Enable **Email** provider (require email confirmation).
  - Configure **Google OAuth** client ID/secret if social sign-in is desired (`https://tyeebvrgypbjcuivyezz.supabase.co/auth/v1/callback`).
  - Configure **Custom SMTP** with Resend (`smtp.resend.com`, port `465` or `587`, username `resend`, password `<RESEND_API_KEY>`, sender email `no-reply@mail.trisutro.bond`, sender name `DP Fashion`).
- [ ] **Rollback Guidance:** Before re-running any DDL migration on a populated live database, take a **Supabase Database Backup / Point-in-Time snapshot**. Never run `DROP TABLE` / `TRUNCATE` on production tables (`orders`, `customers`, `admins`).
