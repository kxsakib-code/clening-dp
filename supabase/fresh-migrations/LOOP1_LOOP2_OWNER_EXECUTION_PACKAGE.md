# DP Fashion — Loop 1 & Loop 2 Owner Execution Package

**Status:** `READY FOR FINAL OWNER REVIEW — ZERO DATABASE EXECUTION PERFORMED`  
**Authoritative Architecture:** `DP-FASHION-ARCHITECTURE-FREEZE-v1.4.md`  
**Target Fresh Supabase Project:** `clnzmkavnykfqzsrypkz`  
**Prohibited Legacy Supabase Project:** `tyeebvrgypbjcuivyezz` (**STRICTLY PROHIBITED**)  
**Working Directory:** Repository root (`dp-polished` / workspace root containing `supabase/fresh-migrations/`)

---

## 1. Authoritative Migration & Test Hashes

| Artifact | Path | Verified SHA-256 |
| --- | --- | --- |
| Migration 001 (Loop 1) | `supabase/fresh-migrations/001_loop1_auth_rbac_foundation.sql` | `489579640aaa5f3391a12c49268c08966d5af15c4e24fc2e6aed6b4154a34913` |
| Migration 002 (Loop 2) | `supabase/fresh-migrations/002_loop2_admin_bootstrap_and_rbac_rpcs.sql` | `bd0a7bc0f9822763a32d504c6e49b2cad4de5a8a5f4a20d94121604e8b7f6f6b` |
| Security Test Suite | `supabase/fresh-migrations/tests/001_002_rbac_security.sql` | `085a88b539f85a9ea59ce434999c981de83ab7153e67235c8fcf705122446ffa` |

Verify hashes from the repository root before execution:

```bash
sha256sum \
  supabase/fresh-migrations/001_loop1_auth_rbac_foundation.sql \
  supabase/fresh-migrations/002_loop2_admin_bootstrap_and_rbac_rpcs.sql \
  supabase/fresh-migrations/tests/001_002_rbac_security.sql
```

---

## 2. Target Isolation & Credential Rules

- **Never** dump environment variables (`env`, `printenv`), enable `set -x`, or print `FRESH_DATABASE_URL`, passwords, tokens, or full connection URIs to logs or terminals.
- Every execution wrapper below runs inside a self-contained Bash subshell `( ... )` that **defines and invokes** `validate_fresh_target()` in the **same shell process** and enforces:
  1. Single-line `postgres://` or `postgresql://` URI containing `@`.
  2. Case-insensitive rejection of prohibited project `tyeebvrgypbjcuivyezz`.
  3. **Direct connection allowlist:** exact host `db.clnzmkavnykfqzsrypkz.supabase.co` and exact username `postgres`.
  4. **Pooler connection allowlist:** `EXPECTED_SUPABASE_POOLER_HOST` must be set, match `^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$`, equal the URI host, and pair with exact username `postgres.clnzmkavnykfqzsrypkz`.
  5. Logs only `[OK] Target verified: project=clnzmkavnykfqzsrypkz mode=... host=... role=...`.
- **Pipeline exit-code integrity:** Each wrapper uses `set -uo pipefail` with `set +e` scoped around the `psql ... 2>&1 <<'SQL' | tee -a "$LOG"` (or `-f ...`) pipeline, captures both `rc=${PIPESTATUS[0]}` and `tee_rc=${PIPESTATUS[1]}`, appends `psql_exit_code=${rc} tee_exit_code=${tee_rc}`, and returns non-zero if either fails.

---

## 3. Explicit Stage 0 Extension & `pg_default_acl` Rules

### A. Explicit Extension Allowlist (`pg_extension` + `pg_namespace`)
Because no live `clnzmkavnykfqzsrypkz` catalog snapshot has been captured yet, the live extension state of `clnzmkavnykfqzsrypkz` is **`NOT VERIFIED`** until Stage 0 runs. Stage 0 enforces the documented Supabase platform extension allowlist below using **both `extname` and `extnamespace` (`n.nspname`)**:

| Extension (`extname`) | Allowed Schema (`n.nspname`) | Basis |
| --- | --- | --- |
| `plpgsql` | `pg_catalog` | PostgreSQL core procedural language |
| `pgcrypto` | `extensions` *(pre-installed Supabase default schema)* | Supabase Docs — Postgres Extensions (`with schema extensions`); `001` runs `create extension if not exists pgcrypto;` |
| `uuid-ossp` | `extensions` | Supabase Docs — default extension in `extensions` schema |
| `pg_stat_statements` | `extensions` | Standard Supabase observability extension in `extensions` schema |
| `pg_graphql` | `graphql` | Supabase Docs — GraphQL API extension in `graphql` schema |
| `supabase_vault` | `vault` | Supabase Docs — Vault extension in `vault` schema |

- **Reject / Stage 0 FAIL:** Any extension installed in `public` prior to `001`, any extension outside the exact `(extname, n.nspname)` allowlist above, or any missing `pgcrypto` availability in `pg_available_extensions`. If Stage 0 reports an additional Supabase platform-managed extension (e.g., `pg_net` or `index_advisor` in `extensions`), stop and verify whether it is platform-managed before adding it to the allowlist.

### B. Explicit `pg_default_acl` Rules (`<GLOBAL>` and `public`)
Per Supabase platform architecture, `supabase_admin` owns platform-configured `pg_default_acl` rows in `public` (which `postgres` cannot alter because `postgres` is not a member of `supabase_admin`), whereas objects created by `001` and `002` are owned by `postgres` and explicitly execute per-object `REVOKE ALL` / `REVOKE TRUNCATE` / `GRANT SELECT` / `GRANT EXECUTE`.

1. **PROHIBITED (Automatic Stage 0 & Stage 4 FAIL):**
   - **Any** `pg_default_acl` row in `<GLOBAL>` (`n.oid IS NULL`) or `public` granting **any** privilege to **`PUBLIC` (`grantee = 0` / `grantee_name = 'PUBLIC'`)**, regardless of `definer_role`.
   - **Any** `pg_default_acl` row owned by **`postgres`** in `<GLOBAL>` or `public` granting table `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `TRIGGER`, or `REFERENCES`, or function `EXECUTE`, to `anon`, `authenticated`, or `service_role`.
   - **Any** `pg_default_acl` row in `<GLOBAL>` or `public` owned by any role other than `postgres` or `supabase_admin`.
2. **ACCEPTABLE (Stage 0 & Stage 4 PASS):**
   - Zero rows in `pg_default_acl` for `<GLOBAL>` and `public`, **OR**
   - `supabase_admin`-owned `public`-schema platform default rows targeting only `anon`, `authenticated`, or `service_role` (never `PUBLIC`), **provided** Stage 4 Queries 1, 2, and 4 confirm every `001`/`002` table and function has explicit per-object ACLs (`relacl IS NOT NULL`, `proacl IS NOT NULL`, `has_any_public_grant = false`, zero write grants for `anon`/`authenticated`/`service_role`), **OR**
   - `postgres`-owned non-`PUBLIC` default rows that grant no write/truncate/trigger/references on tables and no `EXECUTE` on functions to `anon`, `authenticated`, or `service_role`.

---

## 4. Self-Contained Execution Sequence (Run From Repository Root)

### Stage 0 — Pre-Flight Identity, Emptiness, Extension & Default-ACL Check (Read-Only)

```bash
(
  set -uo pipefail

  validate_fresh_target() {
    local raw="${FRESH_DATABASE_URL:-}"
    local lower="${raw,,}"
    if [[ -z "$raw" || "$raw" == *$'\n'* || "$raw" == *$'\r'* || "$raw" == *" "* ]]; then
      echo "ABORT: FRESH_DATABASE_URL is missing or malformed." >&2; return 1
    fi
    if [[ "$lower" == *"tyeebvrgypbjcuivyezz"* ]]; then
      echo "ABORT: Prohibited legacy project tyeebvrgypbjcuivyezz detected." >&2; return 1
    fi
    if [[ ! "$raw" =~ ^postgres(ql)?://[^/@]+@[^/]+/[^?]+ ]]; then
      echo "ABORT: FRESH_DATABASE_URL is not a valid postgres URI." >&2; return 1
    fi
    local no_scheme="${raw#*://}"
    local userinfo="${no_scheme%@*}"
    local host_and_path="${no_scheme##*@}"
    local authority="${host_and_path%%/*}"
    authority="${authority%%\?*}"
    local host="${authority%%:*}"
    local db_user="${userinfo%%:*}"
    local mode=""

    if [[ "$host" == "db.clnzmkavnykfqzsrypkz.supabase.co" ]]; then
      [[ "$db_user" == "postgres" ]] || { echo "ABORT: Direct mode requires user postgres (found ${db_user})." >&2; return 1; }
      mode="direct"
    else
      local expected_pooler="${EXPECTED_SUPABASE_POOLER_HOST:-}"
      if [[ -z "$expected_pooler" || ! "$expected_pooler" =~ ^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$ ]]; then
        echo "ABORT: Pooler host rejected; set verified EXPECTED_SUPABASE_POOLER_HOST=aws-<n>-<region>.pooler.supabase.com." >&2; return 1
      fi
      [[ "$host" == "$expected_pooler" ]] || { echo "ABORT: Host ${host} does not match allowlisted ${expected_pooler}." >&2; return 1; }
      [[ "$db_user" == "postgres.clnzmkavnykfqzsrypkz" ]] || { echo "ABORT: Pooler mode requires user postgres.clnzmkavnykfqzsrypkz (found ${db_user})." >&2; return 1; }
      mode="pooler"
    fi
    echo "[OK] Target verified: project=clnzmkavnykfqzsrypkz mode=${mode} host=${host} role=${db_user}"
  }

  LOG="evidence_stage0_preflight_$(date -u +%Y%m%dT%H%M%SZ).log"
  validate_fresh_target > "$LOG" || exit 1
  set +e
  psql "$FRESH_DATABASE_URL" -v ON_ERROR_STOP=1 -X 2>&1 <<'SQL' | tee -a "$LOG"
-- 0.1 SQL session identity
select
  current_database() as db_name,
  current_user as effective_user,
  session_user as session_user,
  version() as pg_version,
  now() as checked_at_utc;

-- 0.2 Required Supabase platform prerequisites & roles
select
  (to_regclass('auth.users') is not null) as has_auth_users,
  (to_regprocedure('auth.uid()') is not null) as has_auth_uid,
  exists (select 1 from pg_available_extensions where name = 'pgcrypto') as pgcrypto_available,
  exists (select 1 from pg_roles where rolname = 'anon') as has_role_anon,
  exists (select 1 from pg_roles where rolname = 'authenticated') as has_role_authenticated,
  exists (select 1 from pg_roles where rolname = 'service_role') as has_role_service_role,
  exists (select 1 from pg_roles where rolname = 'authenticator') as has_role_authenticator;

-- 0.3 Non-extension application object inventory in public (all non_extension_count MUST be 0)
select
  'public_relations_and_views' as inventory_category,
  count(*) filter (where dep.objid is null) as non_extension_count,
  count(*) filter (where dep.objid is not null) as extension_owned_count,
  coalesce(string_agg(c.relname || '(' || c.relkind || ')', ', ' order by c.relname) filter (where dep.objid is null), '<NONE>') as non_extension_objects
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_depend dep
  on dep.classid = 'pg_class'::regclass and dep.objid = c.oid and dep.deptype = 'e'
where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
union all
select
  'public_functions_and_procedures' as inventory_category,
  count(*) filter (where dep.objid is null) as non_extension_count,
  count(*) filter (where dep.objid is not null) as extension_owned_count,
  coalesce(string_agg(p.proname || '(' || oidvectortypes(p.proargtypes) || ')', ', ' order by p.proname) filter (where dep.objid is null), '<NONE>') as non_extension_objects
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
left join pg_depend dep
  on dep.classid = 'pg_proc'::regclass and dep.objid = p.oid and dep.deptype = 'e'
where n.nspname = 'public'
union all
select
  'public_triggers' as inventory_category,
  count(*) as non_extension_count,
  0 as extension_owned_count,
  coalesce(string_agg(t.tgname || ' ON ' || c.relname, ', ' order by t.tgname), '<NONE>') as non_extension_objects
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and not t.tgisinternal
union all
select
  'public_rls_policies' as inventory_category,
  count(*) as non_extension_count,
  0 as extension_owned_count,
  coalesce(string_agg(pol.policyname || ' ON ' || pol.tablename, ', ' order by pol.tablename, pol.policyname), '<NONE>') as non_extension_objects
from pg_policies pol
where pol.schemaname = 'public'
union all
select
  'public_custom_types_and_domains' as inventory_category,
  count(*) filter (where dep.objid is null) as non_extension_count,
  count(*) filter (where dep.objid is not null) as extension_owned_count,
  coalesce(string_agg(typ.typname, ', ' order by typ.typname) filter (where dep.objid is null), '<NONE>') as non_extension_objects
from pg_type typ
join pg_namespace n on n.oid = typ.typnamespace
left join pg_depend dep
  on dep.classid = 'pg_type'::regclass and dep.objid = typ.oid and dep.deptype = 'e'
where n.nspname = 'public'
  and typ.typtype in ('c', 'd', 'e', 'r')
  and not exists (select 1 from pg_class c2 where c2.oid = typ.typrelid and c2.relkind in ('r', 'p', 'v', 'm'));

-- 0.4 Exact extension allowlist check by (extname, extnamespace)
select
  e.extname,
  n.nspname as ext_schema,
  e.extversion,
  (
    (e.extname, n.nspname) in (
      ('plpgsql', 'pg_catalog'),
      ('pgcrypto', 'extensions'),
      ('uuid-ossp', 'extensions'),
      ('pg_stat_statements', 'extensions'),
      ('pg_graphql', 'graphql'),
      ('supabase_vault', 'vault')
    )
  ) as is_allowlisted
from pg_extension e
join pg_namespace n on n.oid = e.extnamespace
order by is_allowlisted asc, n.nspname, e.extname;

-- 0.5 Global and public-schema pg_default_acl check with explicit policy classification
select
  case when n.oid is null then '<GLOBAL>' else n.nspname end as schema_scope,
  coalesce(pg_get_userbyid(d.defaclrole), 'oid:' || d.defaclrole::text) as definer_role,
  case d.defaclobjtype
    when 'r' then 'table'
    when 'S' then 'sequence'
    when 'f' then 'function'
    when 'T' then 'type'
    when 'n' then 'schema'
    else d.defaclobjtype::text
  end as object_type,
  case
    when a.grantee is null then '<EMPTY_ACL>'
    when a.grantee = 0 then 'PUBLIC'
    else coalesce(pg_get_userbyid(a.grantee), 'oid:' || a.grantee::text)
  end as grantee_name,
  a.privilege_type,
  a.is_grantable,
  case
    when a.grantee = 0 then 'PROHIBITED_PUBLIC_DEFAULT'
    when pg_get_userbyid(d.defaclrole) not in ('postgres', 'supabase_admin') then 'PROHIBITED_UNEXPECTED_DEFINER'
    when pg_get_userbyid(d.defaclrole) = 'postgres'
      and a.grantee is not null
      and pg_get_userbyid(a.grantee) in ('anon', 'authenticated', 'service_role')
      and (
        (d.defaclobjtype = 'r' and a.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'TRIGGER', 'REFERENCES'))
        or (d.defaclobjtype = 'f' and a.privilege_type = 'EXECUTE')
      ) then 'PROHIBITED_POSTGRES_WRITE_OR_EXEC_DEFAULT'
    when pg_get_userbyid(d.defaclrole) = 'supabase_admin'
      and n.nspname = 'public'
      and a.grantee is not null
      and pg_get_userbyid(a.grantee) in ('anon', 'authenticated', 'service_role') then 'ALLOWED_SUPABASE_PLATFORM_BASELINE'
    when pg_get_userbyid(d.defaclrole) = 'postgres' then 'ALLOWED_NON_PRIVILEGED_POSTGRES_DEFAULT'
    else 'REVIEW_REQUIRED'
  end as policy_status
from pg_default_acl d
left join pg_namespace n on n.oid = d.defaclnamespace
left join lateral aclexplode(d.defaclacl) a on true
where n.nspname = 'public' or n.oid is null
order by policy_status desc, schema_scope, definer_role, object_type, grantee_name, a.privilege_type;
SQL
  rc=${PIPESTATUS[0]}; tee_rc=${PIPESTATUS[1]}
  set -e
  echo "psql_exit_code=${rc} tee_exit_code=${tee_rc}" | tee -a "$LOG"
  if [[ "$rc" -ne 0 ]]; then exit "$rc"; fi
  exit "$tee_rc"
)
```

---

### Stage 1 — Execute Loop 1 (`001_loop1_auth_rbac_foundation.sql`, Only After Stage 0 PASS)

```bash
(
  set -uo pipefail

  [[ -f "supabase/fresh-migrations/001_loop1_auth_rbac_foundation.sql" ]] || {
    echo "ABORT: Run from repository root (missing 001_loop1_auth_rbac_foundation.sql)." >&2; exit 1
  }

  validate_fresh_target() {
    local raw="${FRESH_DATABASE_URL:-}"
    local lower="${raw,,}"
    if [[ -z "$raw" || "$raw" == *$'\n'* || "$raw" == *$'\r'* || "$raw" == *" "* ]]; then
      echo "ABORT: FRESH_DATABASE_URL is missing or malformed." >&2; return 1
    fi
    if [[ "$lower" == *"tyeebvrgypbjcuivyezz"* ]]; then
      echo "ABORT: Prohibited legacy project tyeebvrgypbjcuivyezz detected." >&2; return 1
    fi
    if [[ ! "$raw" =~ ^postgres(ql)?://[^/@]+@[^/]+/[^?]+ ]]; then
      echo "ABORT: FRESH_DATABASE_URL is not a valid postgres URI." >&2; return 1
    fi
    local no_scheme="${raw#*://}"
    local userinfo="${no_scheme%@*}"
    local host_and_path="${no_scheme##*@}"
    local authority="${host_and_path%%/*}"
    authority="${authority%%\?*}"
    local host="${authority%%:*}"
    local db_user="${userinfo%%:*}"
    local mode=""

    if [[ "$host" == "db.clnzmkavnykfqzsrypkz.supabase.co" ]]; then
      [[ "$db_user" == "postgres" ]] || { echo "ABORT: Direct mode requires user postgres (found ${db_user})." >&2; return 1; }
      mode="direct"
    else
      local expected_pooler="${EXPECTED_SUPABASE_POOLER_HOST:-}"
      if [[ -z "$expected_pooler" || ! "$expected_pooler" =~ ^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$ ]]; then
        echo "ABORT: Pooler host rejected; set verified EXPECTED_SUPABASE_POOLER_HOST=aws-<n>-<region>.pooler.supabase.com." >&2; return 1
      fi
      [[ "$host" == "$expected_pooler" ]] || { echo "ABORT: Host ${host} does not match allowlisted ${expected_pooler}." >&2; return 1; }
      [[ "$db_user" == "postgres.clnzmkavnykfqzsrypkz" ]] || { echo "ABORT: Pooler mode requires user postgres.clnzmkavnykfqzsrypkz (found ${db_user})." >&2; return 1; }
      mode="pooler"
    fi
    echo "[OK] Target verified: project=clnzmkavnykfqzsrypkz mode=${mode} host=${host} role=${db_user}"
  }

  LOG="evidence_001_loop1_$(date -u +%Y%m%dT%H%M%SZ).log"
  validate_fresh_target > "$LOG" || exit 1
  sha256sum supabase/fresh-migrations/001_loop1_auth_rbac_foundation.sql | tee -a "$LOG"
  set +e
  psql "$FRESH_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f supabase/fresh-migrations/001_loop1_auth_rbac_foundation.sql 2>&1 | tee -a "$LOG"
  rc=${PIPESTATUS[0]}; tee_rc=${PIPESTATUS[1]}
  set -e
  echo "psql_exit_code=${rc} tee_exit_code=${tee_rc}" | tee -a "$LOG"
  if [[ "$rc" -ne 0 ]]; then exit "$rc"; fi
  exit "$tee_rc"
)
```

---

### Stage 2 — Post-Loop-1 Verification (Self-Contained Read-Only Check, Before 002)

```bash
(
  set -uo pipefail

  validate_fresh_target() {
    local raw="${FRESH_DATABASE_URL:-}"
    local lower="${raw,,}"
    if [[ -z "$raw" || "$raw" == *$'\n'* || "$raw" == *$'\r'* || "$raw" == *" "* ]]; then
      echo "ABORT: FRESH_DATABASE_URL is missing or malformed." >&2; return 1
    fi
    if [[ "$lower" == *"tyeebvrgypbjcuivyezz"* ]]; then
      echo "ABORT: Prohibited legacy project tyeebvrgypbjcuivyezz detected." >&2; return 1
    fi
    if [[ ! "$raw" =~ ^postgres(ql)?://[^/@]+@[^/]+/[^?]+ ]]; then
      echo "ABORT: FRESH_DATABASE_URL is not a valid postgres URI." >&2; return 1
    fi
    local no_scheme="${raw#*://}"
    local userinfo="${no_scheme%@*}"
    local host_and_path="${no_scheme##*@}"
    local authority="${host_and_path%%/*}"
    authority="${authority%%\?*}"
    local host="${authority%%:*}"
    local db_user="${userinfo%%:*}"
    local mode=""

    if [[ "$host" == "db.clnzmkavnykfqzsrypkz.supabase.co" ]]; then
      [[ "$db_user" == "postgres" ]] || { echo "ABORT: Direct mode requires user postgres (found ${db_user})." >&2; return 1; }
      mode="direct"
    else
      local expected_pooler="${EXPECTED_SUPABASE_POOLER_HOST:-}"
      if [[ -z "$expected_pooler" || ! "$expected_pooler" =~ ^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$ ]]; then
        echo "ABORT: Pooler host rejected; set verified EXPECTED_SUPABASE_POOLER_HOST=aws-<n>-<region>.pooler.supabase.com." >&2; return 1
      fi
      [[ "$host" == "$expected_pooler" ]] || { echo "ABORT: Host ${host} does not match allowlisted ${expected_pooler}." >&2; return 1; }
      [[ "$db_user" == "postgres.clnzmkavnykfqzsrypkz" ]] || { echo "ABORT: Pooler mode requires user postgres.clnzmkavnykfqzsrypkz (found ${db_user})." >&2; return 1; }
      mode="pooler"
    fi
    echo "[OK] Target verified: project=clnzmkavnykfqzsrypkz mode=${mode} host=${host} role=${db_user}"
  }

  LOG="evidence_stage2_post001_$(date -u +%Y%m%dT%H%M%SZ).log"
  validate_fresh_target > "$LOG" || exit 1
  set +e
  psql "$FRESH_DATABASE_URL" -v ON_ERROR_STOP=1 -X 2>&1 <<'SQL' | tee -a "$LOG"
select
  et.qualified_name,
  (c.oid is not null) as table_exists,
  case when c.oid is not null then coalesce(c.relrowsecurity, false) end as rls_enabled,
  case when c.oid is not null then has_table_privilege('service_role'::name, c.oid, 'SELECT') end as svc_select,
  case when c.oid is not null then has_table_privilege('service_role'::name, c.oid, 'INSERT') end as svc_insert,
  case when c.oid is not null then has_table_privilege('service_role'::name, c.oid, 'UPDATE') end as svc_update,
  case when c.oid is not null then has_table_privilege('service_role'::name, c.oid, 'DELETE') end as svc_delete,
  case when c.oid is not null then has_table_privilege('service_role'::name, c.oid, 'TRUNCATE') end as svc_truncate
from (values
  ('public.admins'),
  ('public.admin_permissions'),
  ('public.admin_permission_audit_logs')
) as et(qualified_name)
left join pg_class c on c.oid = to_regclass(et.qualified_name)
order by et.qualified_name;

select
  ef.sig,
  (p.oid is not null) as fn_exists,
  coalesce(pg_get_userbyid(p.proowner), '<MISSING>') as owner_role,
  case when p.oid is not null then coalesce(p.prosecdef, false) end as is_secdef
from (values
  ('public.touch_updated_at()'),
  ('public.prevent_audit_log_mutation()'),
  ('public.is_dp_super_admin()'),
  ('public.is_dp_admin()'),
  ('public.is_dp_staff()'),
  ('public.has_admin_permission(text)')
) as ef(sig)
left join pg_proc p on p.oid = to_regprocedure(ef.sig)
order by ef.sig;
SQL
  rc=${PIPESTATUS[0]}; tee_rc=${PIPESTATUS[1]}
  set -e
  echo "psql_exit_code=${rc} tee_exit_code=${tee_rc}" | tee -a "$LOG"
  if [[ "$rc" -ne 0 ]]; then exit "$rc"; fi
  exit "$tee_rc"
)
```

---

### Stage 3 — Execute Loop 2 (`002_loop2_admin_bootstrap_and_rbac_rpcs.sql`, Only After Stage 2 PASS)

```bash
(
  set -uo pipefail

  [[ -f "supabase/fresh-migrations/002_loop2_admin_bootstrap_and_rbac_rpcs.sql" ]] || {
    echo "ABORT: Run from repository root (missing 002_loop2_admin_bootstrap_and_rbac_rpcs.sql)." >&2; exit 1
  }

  validate_fresh_target() {
    local raw="${FRESH_DATABASE_URL:-}"
    local lower="${raw,,}"
    if [[ -z "$raw" || "$raw" == *$'\n'* || "$raw" == *$'\r'* || "$raw" == *" "* ]]; then
      echo "ABORT: FRESH_DATABASE_URL is missing or malformed." >&2; return 1
    fi
    if [[ "$lower" == *"tyeebvrgypbjcuivyezz"* ]]; then
      echo "ABORT: Prohibited legacy project tyeebvrgypbjcuivyezz detected." >&2; return 1
    fi
    if [[ ! "$raw" =~ ^postgres(ql)?://[^/@]+@[^/]+/[^?]+ ]]; then
      echo "ABORT: FRESH_DATABASE_URL is not a valid postgres URI." >&2; return 1
    fi
    local no_scheme="${raw#*://}"
    local userinfo="${no_scheme%@*}"
    local host_and_path="${no_scheme##*@}"
    local authority="${host_and_path%%/*}"
    authority="${authority%%\?*}"
    local host="${authority%%:*}"
    local db_user="${userinfo%%:*}"
    local mode=""

    if [[ "$host" == "db.clnzmkavnykfqzsrypkz.supabase.co" ]]; then
      [[ "$db_user" == "postgres" ]] || { echo "ABORT: Direct mode requires user postgres (found ${db_user})." >&2; return 1; }
      mode="direct"
    else
      local expected_pooler="${EXPECTED_SUPABASE_POOLER_HOST:-}"
      if [[ -z "$expected_pooler" || ! "$expected_pooler" =~ ^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$ ]]; then
        echo "ABORT: Pooler host rejected; set verified EXPECTED_SUPABASE_POOLER_HOST=aws-<n>-<region>.pooler.supabase.com." >&2; return 1
      fi
      [[ "$host" == "$expected_pooler" ]] || { echo "ABORT: Host ${host} does not match allowlisted ${expected_pooler}." >&2; return 1; }
      [[ "$db_user" == "postgres.clnzmkavnykfqzsrypkz" ]] || { echo "ABORT: Pooler mode requires user postgres.clnzmkavnykfqzsrypkz (found ${db_user})." >&2; return 1; }
      mode="pooler"
    fi
    echo "[OK] Target verified: project=clnzmkavnykfqzsrypkz mode=${mode} host=${host} role=${db_user}"
  }

  LOG="evidence_002_loop2_$(date -u +%Y%m%dT%H%M%SZ).log"
  validate_fresh_target > "$LOG" || exit 1
  sha256sum supabase/fresh-migrations/002_loop2_admin_bootstrap_and_rbac_rpcs.sql | tee -a "$LOG"
  set +e
  psql "$FRESH_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f supabase/fresh-migrations/002_loop2_admin_bootstrap_and_rbac_rpcs.sql 2>&1 | tee -a "$LOG"
  rc=${PIPESTATUS[0]}; tee_rc=${PIPESTATUS[1]}
  set -e
  echo "psql_exit_code=${rc} tee_exit_code=${tee_rc}" | tee -a "$LOG"
  if [[ "$rc" -ne 0 ]]; then exit "$rc"; fi
  exit "$tee_rc"
)
```

---

### Stage 4 — Post-Execution Section 8 Verification (Self-Contained Inline SQL)

```bash
(
  set -uo pipefail

  validate_fresh_target() {
    local raw="${FRESH_DATABASE_URL:-}"
    local lower="${raw,,}"
    if [[ -z "$raw" || "$raw" == *$'\n'* || "$raw" == *$'\r'* || "$raw" == *" "* ]]; then
      echo "ABORT: FRESH_DATABASE_URL is missing or malformed." >&2; return 1
    fi
    if [[ "$lower" == *"tyeebvrgypbjcuivyezz"* ]]; then
      echo "ABORT: Prohibited legacy project tyeebvrgypbjcuivyezz detected." >&2; return 1
    fi
    if [[ ! "$raw" =~ ^postgres(ql)?://[^/@]+@[^/]+/[^?]+ ]]; then
      echo "ABORT: FRESH_DATABASE_URL is not a valid postgres URI." >&2; return 1
    fi
    local no_scheme="${raw#*://}"
    local userinfo="${no_scheme%@*}"
    local host_and_path="${no_scheme##*@}"
    local authority="${host_and_path%%/*}"
    authority="${authority%%\?*}"
    local host="${authority%%:*}"
    local db_user="${userinfo%%:*}"
    local mode=""

    if [[ "$host" == "db.clnzmkavnykfqzsrypkz.supabase.co" ]]; then
      [[ "$db_user" == "postgres" ]] || { echo "ABORT: Direct mode requires user postgres (found ${db_user})." >&2; return 1; }
      mode="direct"
    else
      local expected_pooler="${EXPECTED_SUPABASE_POOLER_HOST:-}"
      if [[ -z "$expected_pooler" || ! "$expected_pooler" =~ ^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$ ]]; then
        echo "ABORT: Pooler host rejected; set verified EXPECTED_SUPABASE_POOLER_HOST=aws-<n>-<region>.pooler.supabase.com." >&2; return 1
      fi
      [[ "$host" == "$expected_pooler" ]] || { echo "ABORT: Host ${host} does not match allowlisted ${expected_pooler}." >&2; return 1; }
      [[ "$db_user" == "postgres.clnzmkavnykfqzsrypkz" ]] || { echo "ABORT: Pooler mode requires user postgres.clnzmkavnykfqzsrypkz (found ${db_user})." >&2; return 1; }
      mode="pooler"
    fi
    echo "[OK] Target verified: project=clnzmkavnykfqzsrypkz mode=${mode} host=${host} role=${db_user}"
  }

  LOG="evidence_stage4_verify_$(date -u +%Y%m%dT%H%M%SZ).log"
  validate_fresh_target > "$LOG" || exit 1
  set +e
  psql "$FRESH_DATABASE_URL" -v ON_ERROR_STOP=1 -X 2>&1 <<'SQL' | tee -a "$LOG"
-- Query 1: Effective table privileges for PostgreSQL roles (PUBLIC OID 0 checked in Query 4)
select
  'public.' || t.table_name as table_name,
  r.rolname as role_name,
  (c.oid is not null) as table_exists,
  (pr.oid is not null) as role_exists,
  case when c.oid is not null and pr.oid is not null
    then has_table_privilege(r.rolname::name, c.oid, 'SELECT') end as can_select,
  case when c.oid is not null and pr.oid is not null
    then has_table_privilege(r.rolname::name, c.oid, 'INSERT') end as can_insert,
  case when c.oid is not null and pr.oid is not null
    then has_table_privilege(r.rolname::name, c.oid, 'UPDATE') end as can_update,
  case when c.oid is not null and pr.oid is not null
    then has_table_privilege(r.rolname::name, c.oid, 'DELETE') end as can_delete,
  case when c.oid is not null and pr.oid is not null
    then has_table_privilege(r.rolname::name, c.oid, 'TRUNCATE') end as can_truncate
from (values ('admins'), ('admin_permissions'), ('admin_permission_audit_logs')) as t(table_name)
left join pg_class c on c.oid = to_regclass('public.' || t.table_name)
cross join (values ('anon'), ('authenticated'), ('service_role'), ('authenticator')) as r(rolname)
left join pg_roles pr on pr.rolname = r.rolname
order by t.table_name, r.rolname;

-- Query 2: Effective function EXECUTE privileges for PostgreSQL roles (PUBLIC OID 0 checked in Query 4)
select
  f.sig as function_signature,
  r.rolname as role_name,
  (p.oid is not null) as function_exists,
  (pr.oid is not null) as role_exists,
  case when p.oid is not null and pr.oid is not null
    then has_function_privilege(r.rolname::name, p.oid, 'EXECUTE') end as can_execute
from (values
  ('public.touch_updated_at()'),
  ('public.prevent_audit_log_mutation()'),
  ('public.is_dp_super_admin()'),
  ('public.is_dp_admin()'),
  ('public.is_dp_staff()'),
  ('public.has_admin_permission(text)'),
  ('public.initialize_first_super_admin(uuid, text)'),
  ('public.manage_admin_account(uuid, text, text, text, text, boolean, text)'),
  ('public.manage_manager_permissions(uuid, text[], text)')
) as f(sig)
left join pg_proc p on p.oid = to_regprocedure(f.sig)
cross join (values ('anon'), ('authenticated'), ('service_role'), ('authenticator')) as r(rolname)
left join pg_roles pr on pr.rolname = r.rolname
order by f.sig, r.rolname;

-- Query 3: Transitive role membership & direct pg_auth_members inspection
select
  mr.rolname as member_role,
  gr.rolname as target_role,
  (m.oid is not null) as member_exists,
  (g.oid is not null) as target_exists,
  case when m.oid is not null and g.oid is not null
    then pg_has_role(m.oid, g.oid, 'MEMBER') end as is_transitive_member,
  case when m.oid is not null and g.oid is not null
    then pg_has_role(m.oid, g.oid, 'USAGE') end as inherits_privileges,
  coalesce(
    exists (
      select 1 from pg_auth_members am
      where am.member = m.oid and am.roleid = g.oid
    ),
    false
  ) as is_direct_member
from (values ('anon'), ('authenticated'), ('service_role'), ('authenticator')) as mr(rolname)
left join pg_roles m on m.rolname = mr.rolname
cross join (values ('anon'), ('authenticated'), ('service_role'), ('postgres'), ('supabase_admin')) as gr(rolname)
left join pg_roles g on g.rolname = gr.rolname
order by mr.rolname, gr.rolname;

-- Query 4: Effective PUBLIC (grantee = 0) ACL & RLS inspection using acldefault()
select
  et.qualified_name as object_name,
  'table' as object_type,
  (c.oid is not null) as object_exists,
  case when c.oid is not null then (c.relacl is null) end as uses_default_acl,
  case when c.oid is not null then coalesce(bool_or(a.grantee = 0), false) end as has_any_public_grant,
  case when c.oid is not null then false end as has_public_execute,
  case when c.oid is not null then coalesce(c.relrowsecurity, false) end as rls_or_secdef_enabled,
  case when c.oid is not null then coalesce(c.relforcerowsecurity, false) end as force_rls
from (values
  ('public.admins'),
  ('public.admin_permissions'),
  ('public.admin_permission_audit_logs')
) as et(qualified_name)
left join pg_class c on c.oid = to_regclass(et.qualified_name)
left join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a on c.oid is not null
group by et.qualified_name, c.oid, c.relacl, c.relrowsecurity, c.relforcerowsecurity
union all
select
  ef.sig as object_name,
  'function' as object_type,
  (p.oid is not null) as object_exists,
  case when p.oid is not null then (p.proacl is null) end as uses_default_acl,
  case when p.oid is not null then coalesce(bool_or(a.grantee = 0), false) end as has_any_public_grant,
  case when p.oid is not null then coalesce(bool_or(a.grantee = 0 and a.privilege_type = 'EXECUTE'), false) end as has_public_execute,
  case when p.oid is not null then coalesce(p.prosecdef, false) end as rls_or_secdef_enabled,
  null::boolean as force_rls
from (values
  ('public.touch_updated_at()'),
  ('public.prevent_audit_log_mutation()'),
  ('public.is_dp_super_admin()'),
  ('public.is_dp_admin()'),
  ('public.is_dp_staff()'),
  ('public.has_admin_permission(text)'),
  ('public.initialize_first_super_admin(uuid, text)'),
  ('public.manage_admin_account(uuid, text, text, text, text, boolean, text)'),
  ('public.manage_manager_permissions(uuid, text[], text)')
) as ef(sig)
left join pg_proc p on p.oid = to_regprocedure(ef.sig)
left join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a on p.oid is not null
group by ef.sig, p.oid, p.proacl, p.prosecdef
order by object_type, object_name;

-- Query 5: Global AND public-schema pg_default_acl inspection with explicit policy status
select
  case when n.oid is null then '<GLOBAL>' else n.nspname end as schema_scope,
  coalesce(pg_get_userbyid(d.defaclrole), 'oid:' || d.defaclrole::text) as definer_role,
  case d.defaclobjtype
    when 'r' then 'table'
    when 'S' then 'sequence'
    when 'f' then 'function'
    when 'T' then 'type'
    when 'n' then 'schema'
    else d.defaclobjtype::text
  end as object_type,
  case
    when a.grantee is null then '<EMPTY_ACL>'
    when a.grantee = 0 then 'PUBLIC'
    else coalesce(pg_get_userbyid(a.grantee), 'oid:' || a.grantee::text)
  end as grantee_name,
  a.privilege_type,
  a.is_grantable,
  case
    when a.grantee = 0 then 'PROHIBITED_PUBLIC_DEFAULT'
    when pg_get_userbyid(d.defaclrole) not in ('postgres', 'supabase_admin') then 'PROHIBITED_UNEXPECTED_DEFINER'
    when pg_get_userbyid(d.defaclrole) = 'postgres'
      and a.grantee is not null
      and pg_get_userbyid(a.grantee) in ('anon', 'authenticated', 'service_role')
      and (
        (d.defaclobjtype = 'r' and a.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'TRIGGER', 'REFERENCES'))
        or (d.defaclobjtype = 'f' and a.privilege_type = 'EXECUTE')
      ) then 'PROHIBITED_POSTGRES_WRITE_OR_EXEC_DEFAULT'
    when pg_get_userbyid(d.defaclrole) = 'supabase_admin'
      and n.nspname = 'public'
      and a.grantee is not null
      and pg_get_userbyid(a.grantee) in ('anon', 'authenticated', 'service_role') then 'ALLOWED_SUPABASE_PLATFORM_BASELINE'
    when pg_get_userbyid(d.defaclrole) = 'postgres' then 'ALLOWED_NON_PRIVILEGED_POSTGRES_DEFAULT'
    else 'REVIEW_REQUIRED'
  end as policy_status
from pg_default_acl d
left join pg_namespace n on n.oid = d.defaclnamespace
left join lateral aclexplode(d.defaclacl) a on true
where n.nspname = 'public' or n.oid is null
order by policy_status desc, schema_scope, definer_role, object_type, grantee_name, a.privilege_type;

-- Query 6: SECURITY DEFINER ownership, pinned search_path, & trigger inventory
select
  ef.sig as function_signature,
  (p.oid is not null) as function_exists,
  coalesce(pg_get_userbyid(p.proowner), '<MISSING>') as owner_role,
  case when p.oid is not null then coalesce(p.prosecdef, false) end as is_security_definer,
  p.proconfig as function_config,
  case when p.oid is not null then
    coalesce(
      exists (
        select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as cfg
        where cfg like 'search_path=%'
      ),
      false
    )
  end as has_pinned_search_path
from (values
  ('public.touch_updated_at()'),
  ('public.prevent_audit_log_mutation()'),
  ('public.is_dp_super_admin()'),
  ('public.is_dp_admin()'),
  ('public.is_dp_staff()'),
  ('public.has_admin_permission(text)'),
  ('public.initialize_first_super_admin(uuid, text)'),
  ('public.manage_admin_account(uuid, text, text, text, text, boolean, text)'),
  ('public.manage_manager_permissions(uuid, text[], text)')
) as ef(sig)
left join pg_proc p on p.oid = to_regprocedure(ef.sig)
order by ef.sig;

select
  'public.' || et.table_name as table_name,
  (c.oid is not null) as table_exists,
  t.tgname as trigger_name,
  pg_get_triggerdef(t.oid, true) as trigger_definition
from (values ('admins'), ('admin_permissions'), ('admin_permission_audit_logs')) as et(table_name)
left join pg_class c on c.oid = to_regclass('public.' || et.table_name)
left join pg_trigger t on t.tgrelid = c.oid and not t.tgisinternal
order by et.table_name, t.tgname;
SQL
  rc=${PIPESTATUS[0]}; tee_rc=${PIPESTATUS[1]}
  set -e
  echo "psql_exit_code=${rc} tee_exit_code=${tee_rc}" | tee -a "$LOG"
  if [[ "$rc" -ne 0 ]]; then exit "$rc"; fi
  exit "$tee_rc"
)
```

---

### Stage 5 — Security Test Suite (`tests/001_002_rbac_security.sql`, Manual Disposable Target Only)

- **Strictly forbidden on `clnzmkavnykfqzsrypkz` and `tyeebvrgypbjcuivyezz`.**
- Run **only** after verifying a disposable local PostgreSQL / Supabase CLI instance or disposable test branch with zero real `auth.users` rows, applying `001` then `002`, and executing `supabase/fresh-migrations/tests/001_002_rbac_security.sql` with `-v ON_ERROR_STOP=1` under `set -uo pipefail` + `${PIPESTATUS[0]}` logging, confirming `ROLLBACK` and zero residual fixture rows.

---

## 5. PASS / FAIL Criteria Summary

- **Stage 0 PASS:** `validate_fresh_target` succeeds; `psql_exit_code=0 tee_exit_code=0`; `db_name = 'postgres'`, `effective_user = 'postgres'`; all 7 prerequisites `= true`; all 5 `non_extension_count = 0`; every row in `0.4` has `is_allowlisted = true` (zero extensions in `public`); zero rows in `0.5` with `policy_status` in `('PROHIBITED_PUBLIC_DEFAULT', 'PROHIBITED_UNEXPECTED_DEFINER', 'PROHIBITED_POSTGRES_WRITE_OR_EXEC_DEFAULT', 'REVIEW_REQUIRED')`.
- **Stage 1 / Stage 3 PASS:** `psql_exit_code=0 tee_exit_code=0`; transcript ends in `COMMIT`; zero `ERROR:`/`FATAL:` lines.
- **Stage 2 PASS:** All 3 tables exist with `rls_enabled = true` and `svc_select = true`, `svc_insert/update/delete/truncate = false`; all 6 functions exist with `owner_role = 'postgres'`; 4 helpers have `is_secdef = true`.
- **Stage 4 PASS:** Query 1 & 2 show exact `SELECT`-only table access and strict RPC `EXECUTE` isolation (`anon`/`authenticator` blocked everywhere); Query 3 shows zero upward or `postgres`/`supabase_admin` role inheritance; Query 4 shows `object_exists = true`, `uses_default_acl = false`, `has_any_public_grant = false`, `has_public_execute = false`; Query 5 shows zero `PROHIBITED_*` or `REVIEW_REQUIRED` `pg_default_acl` rows; Query 6 shows `owner_role = 'postgres'`, `is_security_definer = true` + `has_pinned_search_path = true` for all 7 helpers/RPCs, and zero `BEFORE DELETE` triggers on `public.admins` (D06).

---

## 6. Failure Recovery & Credential Scan

- **No blind reruns:** On any error, inspect `pg_class`, `pg_proc`, and `pg_trigger` in `public` before any retry or remediation.
- **Credential-free log check before archiving:**

```bash
grep -niE 'postgres(ql)?://|password=|sb_secret_' evidence_*.log || echo "[OK] No credentials found in logs"
```
