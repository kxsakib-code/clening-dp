# DP Fashion — AI Studio Governance Pack

**Pack version:** 1.0  
**Prepared:** 17 December 2026  
**Architecture baseline:** DP-FASHION-ARCHITECTURE-FREEZE-v1.4.md  
**Architecture SHA-256:** `17f9c3177857f2b47ebea9b2e5f9923c1c05ddce05e824c78ee60a70a51a3f93`

## Purpose

This pack establishes a strict operating procedure for auditing and refactoring the DP Fashion codebase in a separate, isolated GitHub repository using Google AI Studio.

The pack does not claim that the current codebase already satisfies the architecture. The architecture document defines the approved target and constraints. Repository evidence must establish what currently exists and what is operational. The v1.4 architecture file is included once, at its canonical path, to avoid competing copies.

## Files and authority

Read and retain all files in this pack:

1. `docs/governance/AI_STUDIO_RULES.md` — mandatory operating policy and architecture lock.
2. `docs/architecture/DP-FASHION-ARCHITECTURE-FREEZE-v1.4.md` — immutable architecture baseline.
3. `docs/project/PROJECT_STATUS.md` — current verified project state.
4. `docs/project/FEATURE_DEPENDENCY_REGISTER.md` — feature/module/dependency inventory.
5. `docs/project/CHANGELOG_AND_DECISIONS.md` — append-only change and decision history.
6. `docs/governance/AI_STUDIO_BOOTSTRAP_PROMPT.md` — first prompt to submit after uploading this pack.
7. `GITHUB_PROTECTION_SETUP.md` — human-operated repository enforcement setup.
8. `.github/CODEOWNERS` — ownership rule for protected governance files.

## Mandatory reading order for every task

1. `AI_STUDIO_RULES.md`
2. `DP-FASHION-ARCHITECTURE-FREEZE-v1.4.md`
3. `PROJECT_STATUS.md`
4. `FEATURE_DEPENDENCY_REGISTER.md`
5. `CHANGELOG_AND_DECISIONS.md`

Then inspect the relevant source files and evidence.

If any required file is missing, unreadable, stale, or hash-mismatched, STOP. Do not guess.

## First-time setup sequence

1. Create a separate **private** GitHub repository under the dedicated GitHub account.
2. Upload this pack without changing the architecture document.
3. Configure the GitHub protections described in `GITHUB_PROTECTION_SETUP.md`.
4. Open Google AI Studio Build mode using the separate Google account.
5. Import/connect the private repository, or upload this pack first and provide the repository source later.
6. Submit the complete text in `AI_STUDIO_BOOTSTRAP_PROMPT.md`.
7. The agent must perform governance preflight only and then request the source repository URL or a source ZIP. It must not start code changes.

## Non-negotiable

- No implementation during initial setup or baseline audit.
- No production database, production secrets, or production deployment access.
- No architecture expansion by chat instruction.
- No deleting source, migrations, database objects, or historical documents merely because they appear old.
- Archive is reversible and requires dependency proof.
- Never claim 100% accuracy, completeness, or production readiness without evidence. Report verified, unverified, failed, blocked, and not-run checks separately.
