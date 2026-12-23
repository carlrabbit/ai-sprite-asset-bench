# Execution Obligation Ledger — M0023

**Milestone:** docs/milestones/M0023-cdp-owned-host.md  
**Updated:** 2026-12-23 — review correction for result validation; AC-10 pending upstream

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| PRE-01 | Owner intent and change-impact/CDP/file-handoff investigation recorded | done | Planner; inspected current PR #28 and accepted M0021. |
| PRE-02 | Detailed design, discriminating tests and credible verification route prepared and self-reviewed | done | Planner; design seed A–E; actual native run delegated. |
| PRE-03 | Owner-authorized parallel start against pinned M0022 snapshot; former reconciliation moved to AC-10 | done | Planner; PR #28 remains open, not a start gate. |
| AC-01 | Remove custom TCP product transport and external sessions, retain native operations | done | `src/bridge*`, plugin bridge/start/stop actions, config, net permission, token env and host port bookkeeping removed; operations and interactive actions kept. |
| AC-02 | Sole verified owned CDP host control and scoped permissions | done | Plugin built into the disposable profile; only fs scopes granted (handoff directory in the profile plus planned outputs). |
| AC-03 | File-based declarations/results/binary previews, independent job staging and cleanup | done | See D1–D3. |
| AC-04 | Source-based single/batch package production parity and fail-fast | done | Byte-identical to baseline; done/failed/not_started and cancel cases observed. |
| AC-05 | Source-based static PNG and animated APNG parity/publication | done | Byte-identical to baseline; no-clobber retained. |
| AC-06 | Source-based numerical evaluate with selection/inspection/events and stdout/file | done | New `evaluate`; three cases numerically equal to baseline native results. |
| AC-07 | Pure commands, discoverable help/reference, removed session interface rejects | done | Pure commands run with an unusable `BLOCKBENCH_EXE` and stale bridge variables; removed commands/flags exit 2 before any host. |
| AC-08 | Cancellation, uncertainty, output safety, isolation and cleanup | done | Includes a cleanup fix for console interrupts (D6) and the result validation of C1. One unexplained inspection timeout, see limitations. |
| AC-09 | Migrated discriminating tests and actual Windows end-to-end evidence | done | See Evidence. |
| AC-10 | Accepted M0022/M0021 baseline reconciled and affected integration evidence recorded | pending | PR #28 (M0022) still open and unmerged on 2026-12-22; `main` is at M0021 (6103d52). No combined completion claimed. |
| REV-01 | Planner technical review and owner closure/merge authorization | pending | Planner/owner. |
| DOC-01 | Planner prose and completion reconciliation | pending | Planner; hints below. |

## Environment

Windows 11 (26300), Bun 1.4.5, Blockbench Desktop 5.2.4 (per-user install), Playwright Core CDP. Baseline revision 13d748eabe4c09bbf92798a9577773c84bcb144d in a separate worktree. Other sessions' Blockbench instances were running on the same machine and were not touched.

## Decisions and deviations

- **D1 handoff.** Each call gets a fresh directory under `<profile>/asset-bench-data`: `request.json`, one `page.evaluate(runLocalOperation(operation, directory))` that returns only `{completed,id}`, then `result.json` (written as `.part`, renamed) and `file-N.ext` binaries. A call is dispatched once and never retried; a failure after dispatch is reported as uncertain. Unconsumed directories go with the verified profile removal.
- **D2 PNG encoding.** Previews still use the canvas `toDataURL` encoder (byte parity; synchronous), decoded to bytes before writing, so the editor's one-string bound still applies per image. APNG bytes are written directly. The string budget (`src/domain/budget.ts`, moved from `src/bridge`) still bounds the single result document.
- **D3 evaluation output.** Stdout and `--out` carry the same document; it omits the internal project key. `--out` creates a new file only.
- **D4 removed surface.** `realize`, `release`, `--key` and `--replace` are rejected with a diagnosis (exit 2). The commit/compatibility identity of the bridge is gone; the plugin version check remains.
- **D5 tests.** Former bridged scenarios run the product channel on the suite's editor; a new `cli` group covers handoff parity, refusals, concurrency and separate CLI processes. Protocol/token/port tests were retired with the code. The 240 s aggregate bound in `scripts/prove-integration-failure.ts` was removed.
- **D6 interrupt during cleanup.** A console Ctrl+Break reached the PowerShell inspection children, which broke into their debugger, so cleanup could not be verified and the profile was retained (reproduced 2 of 3). Inspection subprocesses now use `windowsHide` (own console). `detached` was tried and rejected: PowerShell then returns no output.

## Evidence

- Artifact parity: 45 files (single and batch packages, still/orientation/time-sample PNGs, APNG) byte-identical to captures from the unmodified baseline.
- Numerical parity: `walk` (3 samples), `cupboard` (2 samples with events and left-hand joint) and `walk-many` (1500 samples, 11,684,098 characters) deeply equal to baseline native results, ignoring the removed `key`.
- Handoff sizes (`cli` group): largest CDP argument 134 and return 62 characters while a 2,674,080-character request and 1,217,844-character result travelled by file.
- Separate processes: two overlapping invocations, one editor each, only the loopback CDP listener, identical outputs. Ctrl+Break during startup, evaluation, animated preview and batch: `cancelled`, no output published by the cancelled step, no owned process or profile left; batch reports done/not_started/not_started. Five further batch interrupts during shutdown cleaned up.
- Final verification on the committed code:
  - `bun run check:static`: build, typecheck, lint and catalog checks clean; 455 unit tests pass (12 s).
  - `bun run test:integration:infrastructure`: 112 pass (109 s).
  - `bun run prove:isolation`: concurrent stand-in instance identical before and after (439 s).
  - `bun run prove:integration-failure`: assertion failure propagates and early exit fails promptly (576 s).
  - `bun run test:integration:blockbench`: one owned launch, all 15 groups (geometry, rig, pose, appearance, composition, persistence, lifecycle, example, preview, cli, motion, production, authoring, articulation, oriented), 65,214 assertions, graceful shutdown, 0 cleanup failures, no warnings (431 s). The `cli` group starts further owned editors for its process cases.

## Review correction C1 (PR #31, reviewed at 8e005e1)

Finding: the handoff checked result identity, syntax and presence of an outcome, not the operation's own structure, so `{"ok": true}` could count as a successful production or evaluation.

- `src/cli/results.ts` checks each operation's outcome before it is consumed: a boolean `ok`; a failure with `code` and `message`; on success the members the CLI relies on or passes on. Evaluate must hold one sample per requested time in request order, plus `rigs`/`events` when asked. Preview must hold every requested time, view or animation, their image files and the expected contact sheet. Produce must hold the package facts, counts and warnings.
- A violation is `operation.result-invalid`, naming the member, with a nonzero exit. It counts as dispatched, so a production is reported `uncertain` with its destination; nothing is published from such a result; a bad release keeps the confirmed artifacts.
- The channel also rejects an undescribed `error` and empty binary files.
- Valid domain failures and their diagnostics pass through unchanged.

Verification (2026-12-23):
- `bun run check:static`: clean, 455 unit tests pass.
- `bun run test:integration:infrastructure`: 116 pass, 1 fail: the known 5 s metadata test timeout (see limitations), which passes with `--timeout 30000`.
- Targeted native, because a too strict check would reject real results: groups `cli`, then `production` and `oriented`, pass with 0 cleanup failures; the 45 artifacts and three evaluations still match the baseline. Other groups were not repeated; the earlier full run at 8e005e1 stands for unchanged native code.

Remaining limitation: nested contents that the CLI only passes through (sample poses, manifest target, warning entries) are not validated.

## Limitations and observations

- Native sampling costs about 22 ms per sample (same through the handoff as called directly), and cancellation during a long synchronous evaluation waits for the editor's forced or graceful shutdown (about 15–19 s for 800 samples).
- Once, both of two overlapping runs failed cleanup because process inspection exceeded its 8 s bound; the profiles were retained and reported. Eight repeats (four with and four without D6) passed. Cause not established.
- `tests/integration/infrastructure/authoring-contracts.test.ts` metadata test takes about 5 s here, on the baseline too, and can exceed the default per-test timeout. Not changed.
- Separate-process checks used ad hoc harnesses under ignored `.tmp/m23/`; the `cli` group is the committed coverage. Ctrl+Break handling has no committed automated test.

## Documentation synchronization hints

- Removed: TCP bridge, tokens, `bridge` start/stop editor actions, attached CLI sessions, `asset realize`/`release`, `--key`, `--replace`, net permission.
- Added: `asset evaluate <selection> --times t,... [--instances] [--joints] [--events from,to] [--out new.json]`; `produce`/`preview`/`evaluate` each run their own editor; data moves through files in the disposable profile.
- Affected text: README, docs/ARCHITECTURE.md, docs/ENGINEERING.md, docs/AUTHORING.md (served as `reference guide`), docs/PHYSICAL-AUTHORING.md, docs/SPECS.md, docs/specs/sprite-production.md, docs/specs/typescript-authoring.md, docs/MCP.md (historical), and test commands naming the `bridge` group (now `cli`).
