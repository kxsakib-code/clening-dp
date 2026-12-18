# DP Fashion — Feature & Dependency Register

**Status:** `INITIAL TEMPLATE — NO SOURCE AUDIT PERFORMED`  
**Architecture baseline:** `DP-FASHION-ARCHITECTURE-FREEZE-v1.4`

> Populate this register only after inspecting the isolated repository. Do not infer that a feature exists, works, or is unused from its name or documentation alone.

## 1. Classification rules

Each item must receive one status:

- `KEEP` — verified functionality required by architecture or preservation baseline.
- `REFACTOR` — preserve behavior while improving internal structure.
- `REPLACE` — a replacement is explicitly authorized and behavior/data compatibility is proven.
- `ARCHIVE_CANDIDATE` — possible obsolete item; not yet approved for movement.
- `REMOVAL_CANDIDATE` — evidence suggests obsolete; still requires dependency proof and approval.
- `DEFER` — architecture marks it deferred or unresolved.
- `OUT_OF_SCOPE` — explicitly excluded by architecture.
- `UNKNOWN` — evidence insufficient; preserve and investigate.

`ARCHIVE_CANDIDATE` and `REMOVAL_CANDIDATE` do not authorize action.

## 2. Feature inventory

| Feature ID | Domain | Feature / workflow | Source paths | Current evidence level | Architecture reference | Status | Dependencies | Tests / gaps |
|---|---|---|---|---|---|---|---|---|
| Pending | | | | NOT_ASSESSED | | UNKNOWN | | |

## 3. Function and module inventory

For each important function/module record:
- Stable ID.
- File path and exported symbol.
- Responsibility and side effects.
- Direct callers and callees.
- Dynamic/reflection-based callers.
- Shared state and shared utilities.
- API/Worker/route entry points.
- Database and storage dependencies.
- Environment variables and external services.
- Tests and runtime evidence.
- Classification and reason.

| ID | Path / symbol | Responsibility | Callers | Dependencies | Side effects | Evidence | Status |
|---|---|---|---|---|---|---|---|
| Pending | | | | | | NOT_ASSESSED | UNKNOWN |

## 4. Cross-layer dependency inventory

Track dependencies across:

1. Frontend pages, components, hooks, state, utilities and assets.
2. Routes, navigation, guards and role permissions.
3. API endpoints, Worker handlers and request/response contracts.
4. Database tables, views, RPCs, functions, triggers, constraints, indexes, grants and RLS policies.
5. SQL migration history, including applied-vs-repository drift.
6. Storage buckets, object keys, media URLs and retention.
7. Environment variables, secrets names, build and deployment configuration.
8. Webhooks, scheduled jobs, external providers and callbacks.
9. Tests, fixtures, generated artifacts and operator workflows.

## 5. Database dependency register

| Object type | Name | Defined in migration | Present in target DB | Callers / consumers | RLS / grants | Evidence | Status |
|---|---|---|---|---|---|---|---|
| Pending | | | | | | NOT_ASSESSED | UNKNOWN |

Never rewrite or delete an applied migration. Never use production reset/drop/truncate as cleanup.

## 6. Shared dependency map

Record shared components/services that are consumed by multiple features. A feature migration must include the shared dependency closure or prove a stable contract.

| Shared dependency | Consumers | Contract | Change impact | Tests |
|---|---|---|---|---|
| Pending | | | | |

## 7. Conflict and duplicate register

A duplicate candidate is not proven duplicate until semantic behavior, data ownership, runtime reachability, side effects and callers are compared.

| Candidate ID | Suspected duplicate/conflict | Locations | Behavioral comparison | Dependency findings | Evidence | Decision |
|---|---|---|---|---|---|---|
| Pending | | | | | | UNKNOWN |

## 8. Archive and restoration register

Do not physically move files until approved. For every archived item preserve its original path and source commit.

| Archive ID | Original path | Destination | Reason | Dependency proof | Replaced by | Original commit | Restore procedure | Approval |
|---|---|---|---|---|---|---|---|---|
| Pending | | | | | | | | Not approved |

Applied migration files, required build/deployment configuration, active source dependencies, and required historical evidence must not be archived.

## 9. Feature migration batch register

| Batch | Feature scope | Dependency closure | Planned changes | Tests | Commit | Status |
|---|---|---|---|---|---|---|
| None approved | | | | | | BLOCKED |

## 10. Completion criteria

A feature is not complete until:
- Its full dependency closure is known or remaining unknowns are explicitly accepted as blockers.
- Existing behavior is characterized and regression-tested.
- Cross-module contracts and side effects are verified.
- Database and migration behavior is tested where applicable.
- Authorization/RLS is tested where applicable.
- Build and relevant tests pass.
- The exact commit and evidence are recorded.
- No architecture conflict exists.

---

**Maintenance rule:** Evidence first, classification second, change last. Unknown means retain, not delete.
