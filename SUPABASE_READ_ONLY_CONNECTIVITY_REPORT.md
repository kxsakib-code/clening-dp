# DP Fashion — Supabase Read-Only Connectivity Remediation Report

## 1. Connection Result & Runtime Inspection

**Status: BLOCKED (Awaiting Owner-Side Credential Provisioning)**

Inspection of the AI Studio server runtime environment (`process.env`) confirms that **no direct PostgreSQL connection string (`DATABASE_URL` or `POSTGRES_URL`)** is currently configured for the target fresh Supabase project (`clnzmkavnykfqzsrypkz`). 

Per security policy:
- No database credentials have been invented or hardcoded.
- `SUPABASE_SERVICE_ROLE_KEY` is not used as a substitute for a read-only database connection.
- Legacy project `tyeebvrgypbjcuivyezz` is strictly excluded and never referenced.

---

## 2. Dedicated Read-Only Inspection Role Architecture

To satisfy strict least-privilege compliance (Option A / Architecture v1.4), direct inspection must be performed via a dedicated PostgreSQL read-only role rather than the superuser `postgres` account.

### Owner-Side SQL Setup (To be executed in Supabase SQL Editor for `clnzmkavnykfqzsrypkz`):

```sql
-- 1. Create a dedicated read-only inspection auditor role
CREATE ROLE dp_auditor WITH LOGIN PASSWORD 'SECURE_AUDITOR_PASSWORD_HERE';

-- 2. Grant connection rights to the database
GRANT CONNECT ON DATABASE postgres TO dp_auditor;

-- 3. Grant schema usage
GRANT USAGE ON SCHEMA public TO dp_auditor;

-- 4. Grant SELECT on all existing and future tables in public schema
GRANT SELECT ON ALL TABLES IN SCHEMA public TO dp_auditor;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO dp_auditor;

-- 5. Grant SELECT on routines/functions metadata (if required)
GRANT USAGE ON SCHEMA information_schema, pg_catalog TO dp_auditor;
GRANT SELECT ON ALL TABLES IN SCHEMA information_schema TO dp_auditor;
```

---

## 3. Read-Only Enforcement Verification Plan

Once `DATABASE_URL` is configured in the server environment using the `dp_auditor` role:

1. **Verify Effective Role:**
   ```sql
   SELECT current_user, current_database(), inet_server_addr();
   ```
2. **Verify Privilege Limitations (Negative Test):**
   ```sql
   -- Must fail with permission denied (read-only enforcement)
   CREATE TABLE public.unauthorized_test (id int);
   DROP TABLE public.unauthorized_test;
   ```
3. **Inspect Catalog Metadata:**
   - Schemas, tables, columns, constraints, foreign keys, indexes, extensions, functions, triggers, and RLS policies via `pg_catalog` and `information_schema`.

---

## 4. Exact Owner-Side Configuration Instructions

To enable direct read-only inspection connectivity in AI Studio:

1. Open the Supabase Dashboard for project `clnzmkavnykfqzsrypkz`.
2. Navigate to **SQL Editor** and execute the role creation script above.
3. Retrieve the direct connection string or session pooler string:
   - Host: `db.clnzmkavnykfqzsrypkz.supabase.co` (or Supabase session pooler host).
   - Port: `5432` (Direct) or `6543` (Pooler).
   - User: `dp_auditor`
   - Password: [The secure password assigned above]
4. Provide the resulting connection string as the server environment secret `DATABASE_URL` (or configure via AI Studio runtime settings).

---

## 5. Remaining Blockers

- Awaiting execution of the read-only role setup script in the Supabase Dashboard for `clnzmkavnykfqzsrypkz`.
- Awaiting provisioning of the `DATABASE_URL` environment secret in the server runtime.

---

## 6. Recommended Next Step

The project owner provisions the `dp_auditor` role in Supabase (`clnzmkavnykfqzsrypkz`) and sets `DATABASE_URL` in the server environment. Once provided, the AI Studio runtime will connect under strict read-only privileges to extract the catalog inventory.
