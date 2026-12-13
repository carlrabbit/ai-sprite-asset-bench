# Execution Obligation Ledger — M0001

**Milestone:** docs/milestones/M0001-initialization.md  
**Updated:** 2026-12-13 (Phase B planning amendment)

The milestone is authoritative. This is an outcome completeness inventory, not a test/evidence registry.

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Strict TypeScript/Bun configuration, manifest, lockfile, build/typecheck | done | Bun 1.4.5, TypeScript 7.0.2 strict, `bun.lock`; `bun run check:static` passes; restored with `--frozen-lockfile` in a fresh clone. |
| AC-02 | Biome, native line endings, ignore rules and Git config check | done | Biome 2.6.11 (`lineEnding: auto`), `* text=auto`, `.gitignore`; `bun run check:git-eol`: effective `core.autocrlf=true` (system), index LF / worktree CRLF, no mismatch, nothing changed. |
| AC-03 | Real Blockbench integration, types, load/reload/debug route | done | Blockbench 5.2.4 real host: bundled fixture loads, reloads and uninstalls (also via `Plugins.devReload()`); documented dev-profile launch, watch, reload and DevTools workflow in docs/ENGINEERING.md. Types: `blockbench-types` 5.2.1 (host is 5.2.4; divergences recorded). The GUI *Load Plugin from File* dialog was not driven (same `loadFromFile` code path tested). |
| AC-04 | Reproducible development commands and permanent automated real-host suite using owner-selected route | pending | CDP selected. Consolidation, ownership/inspection/cleanup/startup corrections and focused final verification pending; see amended Phase B contract. |
| AC-05 | Runnable Bun unit-test foundation and failure propagation | done | `bun run test:unit` (6 tests); `bun run prove:unit-failure` shows nonzero exit for a failing test. |
| AC-06 | Execute both real-host automation candidates and preserve comparative report/code | done | Both candidates passed shared scenarios 10/10 runs (5 each); Electron startup failure left a profile, and Phase B review identified cleanup/inspection defects. Comparison accepted for route selection. Owner selected CDP on 2026-12-13. Historical report and code at 0496937. |
| DOC-01 | Reconcile README and engineering authority with actual setup | in progress | Phase A reconciliation done (versions, commands, prerequisites, workflow, limitations). Final pass after Phase B (`test:integration`, `check`). |
| DOC-02 | Preserve and reconcile selective research baseline | done (Phase A) | Platform research gained a dated findings section; licensing note on types; planner research otherwise untouched. Revisit only if Phase B yields new material findings. |

Before completion reconcile effective obligation IDs with milestone; every effective outcome must be done. Keep progress accessible and record genuine blockers, evidence and next useful steps. Amendments preserve prior IDs and identify replacements. Do not invent extra obligations or delete entries.

## Resume context

Phase A executed locally on Windows 11 against installed Blockbench 5.2.4. The owner/planner reviewed commit 0496937 and selected CDP. The previous AWAITING HUMAN REVIEW disposition is resolved. Continue Phase B on this PR with the amended milestone; do not select another backend or repeat Phase A.

AC-04 and final DOC-01 remain outstanding. Preserve accepted Phase A evidence, remove comparison-only machinery and correct the specific ownership, inspection, cleanup, startup and stale-result findings in the milestone. Recheck affected obligations after consolidation; keep the ledger truthful. Type-package lag/licensing and GUI dialog limitations remain documented; no new product scope or release qualification.
