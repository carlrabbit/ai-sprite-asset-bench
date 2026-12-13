# Execution Obligation Ledger — M0001

**Milestone:** docs/milestones/M0001-initialization.md  
**Updated:** 2026-12-13 (C1 correction complete)

The milestone is authoritative. This is an outcome completeness inventory, not a test/evidence registry.

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Strict TypeScript/Bun configuration, manifest, lockfile, build/typecheck | done | Bun 1.4.5, TypeScript 7.0.2 strict, `bun.lock`; `bun run check:static` passes; restored with `--frozen-lockfile` in a fresh clone. |
| AC-02 | Biome, native line endings, ignore rules and Git config check | done | Biome 2.6.11 (`lineEnding: auto`), `* text=auto`, `.gitignore`; `bun run check:git-eol`: effective `core.autocrlf=true` (system), index LF / worktree CRLF, no mismatch, nothing changed. |
| AC-03 | Real Blockbench integration, types, load/reload/debug route | done | Blockbench 5.2.4 real host: bundled fixture loads, reloads and uninstalls (also via `Plugins.devReload()`); documented dev-profile launch, watch, reload and DevTools workflow in docs/ENGINEERING.md. Types: `blockbench-types` 5.2.1 (host is 5.2.4; divergences recorded). The GUI *Load Plugin from File* dialog was not driven (same `loadFromFile` code path tested). |
| AC-04 | Reproducible development commands and permanent automated real-host suite using owner-selected route | done | C1 corrected: ownership from spawn with cleanup on every post-spawn failure, effective bounded deadlines with reaped subprocesses, retained descendant identities; verified by 38 unit tests, `bun run check`, `prove:integration-failure`, `prove:isolation`. Accepted Phase B evidence: CDP suite `bun run test:integration`, aggregate `bun run check`; Electron/comparison code removed; ownership, checked inspection, startup supervision, graceful-then-verified-forced shutdown and cleanup-fails-run implemented; focused probes (`prove:integration-failure`, `prove:isolation`) and unit tests pass in a fresh clone of the pushed branch. |
| AC-05 | Runnable Bun unit-test foundation and failure propagation | done | `bun run test:unit` (38 tests after C1; 23 after Phase B); `bun run prove:unit-failure` shows nonzero exit for a failing test. |
| AC-06 | Execute both real-host automation candidates and preserve comparative report/code | done | Both candidates passed shared scenarios 10/10 runs (5 each); Electron startup failure left a profile. Owner selected CDP on 2026-12-13. Historical report (with outcome banner) in docs/research; runnable comparison code preserved at commit 0496937 and removed from head by design. |
| DOC-01 | Reconcile README and engineering authority with actual setup | done | C1 reconciled: final test count, lifecycle guarantees, completion note and state `done` (milestone and index). Accepted Phase B reconciliation: README, docs/ENGINEERING.md (versions, platform, commands, CDP procedure, ownership/cleanup behavior, workflow, limitations), docs/MILESTONES.md index and milestone completion note reconciled with the delivered state. |
| DOC-02 | Preserve and reconcile selective research baseline | done | Platform research findings section (now including Phase B host facts: CDP graceful quit, per-process profile arguments, listener-inspection behavior); licensing note on types; planner research otherwise untouched. |

Before completion reconcile effective obligation IDs with milestone; every effective outcome must be done. Keep progress accessible and record genuine blockers, evidence and next useful steps. Amendments preserve prior IDs and identify replacements. Do not invent extra obligations or delete entries.

## Resume context

All obligations are done and the milestone and index are `done`; nothing is blocked. The C1 correction (post-spawn cleanup, effective deadlines, retained descendant identities) is implemented and verified; see the milestone completion note. Historical Electron/comparison code remains at 0496937. Accepted limitations: types lag the host, GUI load dialog not driven, Windows 11 x64 / Blockbench 5.2.4 only, no real hung-editor reproduction.
