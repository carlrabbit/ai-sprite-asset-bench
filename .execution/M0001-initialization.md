# Execution Obligation Ledger — M0001

**Milestone:** docs/milestones/M0001-initialization.md  
**Updated:** 2026-12-13 (Phase A execution)

The milestone is authoritative. This is an outcome completeness inventory, not a test/evidence registry.

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Strict TypeScript/Bun configuration, manifest, lockfile, build/typecheck | done | Bun 1.4.5, TypeScript 7.0.2 strict, `bun.lock`; `bun run check:static` passes; restored with `--frozen-lockfile` in a fresh clone. |
| AC-02 | Biome, native line endings, ignore rules and Git config check | done | Biome 2.6.11 (`lineEnding: auto`), `* text=auto`, `.gitignore`; `bun run check:git-eol`: effective `core.autocrlf=true` (system), index LF / worktree CRLF, no mismatch, nothing changed. |
| AC-03 | Real Blockbench integration, types, load/reload/debug route | done | Blockbench 5.2.4 real host: bundled fixture loads, reloads and uninstalls (also via `Plugins.devReload()`); documented dev-profile launch, watch, reload and DevTools workflow in docs/ENGINEERING.md. Types: `blockbench-types` 5.2.1 (host is 5.2.4; divergences recorded). The GUI *Load Plugin from File* dialog was not driven (same `loadFromFile` code path tested). |
| AC-04 | Reproducible development commands and permanent automated real-host suite using owner-selected route | pending | Await explicit route selection after AC-06 (Phase B). `test:integration` and aggregate `check` intentionally not created. |
| AC-05 | Runnable Bun unit-test foundation and failure propagation | done | `bun run test:unit` (6 tests); `bun run prove:unit-failure` shows nonzero exit for a failing test. |
| AC-06 | Execute both real-host automation candidates and preserve comparative report/code | done (decision pending) | Both Playwright Electron launch and CDP passed the shared scenarios 10/10 runs (5 each), with isolation, failure propagation and cleanup proven. Report: docs/research/blockbench-test-integration.md; code: `integration/`, `scripts/`. Recommendation recorded, not binding. Owner/planner selects the route. |
| DOC-01 | Reconcile README and engineering authority with actual setup | in progress | Phase A reconciliation done (versions, commands, prerequisites, workflow, limitations). Final pass after Phase B (`test:integration`, `check`). |
| DOC-02 | Preserve and reconcile selective research baseline | done (Phase A) | Platform research gained a dated findings section; licensing note on types; planner research otherwise untouched. Revisit only if Phase B yields new material findings. |

Before completion reconcile effective obligation IDs with milestone; every effective outcome must be done. Keep progress accessible and record genuine blockers, evidence and next useful steps. Amendments preserve prior IDs and identify replacements. Do not invent extra obligations or delete entries.

## Resume context

Phase A executed locally on Windows 11 against the installed Blockbench Desktop 5.2.4. **Milestone status: AWAITING HUMAN REVIEW** — only the integration-route decision and dependent Phase B remain.

Next steps after the owner/planner records the selected route in a milestone amendment:
1. Consolidate the chosen candidate into `bun run test:integration`; delete the unselected candidate's code (keep the report) and unneeded comparison scripts (`compare`, `prove:*` as appropriate; keep failure/cleanup coverage for the chosen route).
2. Add the aggregate `bun run check` (build, typecheck, lint, unit, integration) with correct exit status; prove failure propagation and cleanup for it.
3. If Electron launch is chosen, carry the stale-profile sweep (Playwright launch failure aborts `bun test` before cleanup) or run integration outside `bun test`; if CDP, add child-exit detection and consider a graceful quit.
4. Final DOC-01 pass, milestone completion note, and state/index update.

Known open points for the reviewer: type package lags the host; GUI plugin dialog not exercised; `blockbench-types` licensing unspecified (dev-only); the milestone file's State remains `draft`.
