# Execution Obligation Ledger — M0022

**Milestone:** docs/milestones/M0022-cli-consolidation.md  
**Updated:** 2026-12-23 — consolidated integration in PR #31; AC-06 done  
**Product baseline:** 25ede3bbd0aa7dbfcacd9b1ef774ac4d4d406f74

The milestone and seed are authoritative. Statuses below are the implementer's technical dispositions, not acceptance.

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| PRE-01 | Owner intent and change-impact investigation incl. M0021 recorded. | done | Planner; main and PR #27 source/contract inspected. |
| PRE-02 | Detailed CLI/lifecycle/verification design and credible authorized route prepared and self-reviewed. | done | Planner; seeds/M0022-cli-design.md; local host availability routine preflight. |
| AC-01 | MCP removed; relevant native, source and host tests preserved (final transport M0023). | done | MCP server, SDK dependencies, `.mcp.json`, `.codex/config.toml`, dist build removed; bridge client at `src/bridge-client`, its tests migrated. |
| AC-02 | Product-owned isolated host management shared with real-host tests. | done | `src/host/{host,process,editor,plugin-build}.ts`; the real-host runner uses the same code; no product import of `bun:test`. |
| AC-03 | Direct source-to-package. | done | `produce` with a source selection; real process-level run, see Evidence. |
| AC-07 | Direct static PNG preview. | done | `preview` with a source selection (static PNG). |
| AC-08 | Direct animated APNG preview. | done | `preview --animate`; managed APNG byte-identical to the explicit-bridge request. |
| AC-09 | Pure commands and native capabilities preserved; external keys removed by M0023. | done | Pure commands unchanged; `--key` mode keeps the configured bridge and never launches. |
| AC-10 | Command-specific help and authoritative CLI reference topics. | done | `help`, `<command> --help`, `reference [topic]` with all 15 topics read from checkout Markdown. |
| AC-04 | Single-host ordered batch with structured failure/retained success. | done | `batch --file`: one host, ordered, fail-fast, `done`/`failed`/`not_started`. |
| AC-05 | Discriminating infrastructure and real-native equivalence, reuse, isolation and cleanup evidence. | done | Infrastructure, all native groups, separate process runs, see Evidence. |
| AC-06 | Accepted M0021 integration and focused revalidation. | done | Integrated with M0023 AC-10 in PR #31; see Consolidated integration. |
| REV-01 | Planner technical review and owner authorization for closure/merge. | done | Planner review accepted, documentation synchronized and owner authorized closure/merge 2026-12-23. |
| DOC-01 | Planner project prose reconciliation and closure. | done | Planner review accepted, documentation synchronized and owner authorized closure/merge 2026-12-23. |

## Progress and handoff

Technical delivery of the independent work is complete on this branch. AC-06 was completed on 2026-12-23 in PR #31; REV-01 and DOC-01 were subsequently completed by the planner on 2026-12-23.

**Executor / environment:** Claude Code, separate worktree `m0022-impl`, local Windows 11, Bun 1.4.5, Blockbench Desktop 5.2.4. The executor model is reported in the handoff conversation. The user's own running Blockbench (normal profile) was left untouched.

**Revision:** verification ran on the tree of the implementation commit that precedes this ledger update.

### Evidence

| Check | Result |
|---|---|
| `bun run check:static` | exit 0, 14 s; 469 unit tests; 2 `noExplicitAny` warnings carried over from the former MCP group |
| `bun run test:integration:infrastructure` | 105 pass, 0 fail, 114 s |
| `bun run test:integration:blockbench` (all 15 groups, one launch) | 65,307 assertions, 0 fail, 364 s; graceful shutdown, 0 cleanup failures |
| `bun run prove:isolation` | stand-in process set identical before/after; 0 cleanup failures |
| `bun run prove:integration-failure` | **reports FAIL** on one bound only: the injected-failure `check` took 486 s against a fixed 240 s limit (set at M0001, shorter than the native suite alone today). It did exit 1 with the injected failure and left no profile or process. The early-exit probe passed. Limit not changed. |

Separate CLI processes, editors and listeners sampled every 200 ms:

| Invocation | Exit / time | Editors started | Left behind |
|---|---|---|---|
| `produce --use model.window.frame --param width_cm=240` | 0 / 16.5 s | 1, one loopback listener | none |
| `batch`, window + drink can | 0 / 16.6 s | 1 for both jobs | none |
| `batch`, valid / `width_cm=999` / valid | 1 / 16.5 s; `done`, `failed`, `not_started` | 1 | none; first package kept |
| `BLOCKBENCH_EXE=whoami.exe` | 1 / 2.2 s, `host.start` | 0 | none, no output |

- Single and batch window packages: `diff -r` reports no difference (manifest and 8 PNGs, 9 files). Occupied width is 240 cm.
- Animated preview (`humanoid_walk`, `motion_review`, side): 55x135, offset [-33,-129], 16 frames of 1/16 s; bytes identical to the reply of the same request through explicit bridge operations.
- A disposable host granted one folder refused production into a sibling folder and wrote nothing.
- Cancellation during a batch: `bridge.cancelled` with `uncertain: true` for the running job, later jobs `not_started`, cleanup verified. CTRL_BREAK sent to a CLI process during startup: `cancelled`, exit 1, no process, profile or output.
- A bogus `AI_SPRITE_BRIDGE_PORT`/`TOKEN` was ignored by managed runs.
- Evidence outputs were written under the ignored `.tmp/m22/`.

### Decisions

- Managed mode is chosen by the presence of a source selector (`--use`, `--spec`, `--source`, `--asset`, `--composition`); `--key` with any of them is a usage error.
- Each job's source is evaluated in a fresh Bun process: no module state crosses jobs, it can be cancelled, and its output cannot corrupt the JSON result. The first job is evaluated before launch.
- The plugin is built into the invocation's own disposable profile, so concurrent invocations share no artifact. The bridge uses port 0 and a random token; the listener must belong to the owned process.
- A job whose files are confirmed stays `done` when release or teardown fails afterwards; the invocation still fails. A reply lost after `produce` was sent is reported as `uncertain` and nothing is retried.
- Batch envelope: `{schema_version: 1, ok, jobs, error?, cleanup?}`. Invalid batch structure exits 2; unreadable files and destination collisions exit 1.
- Relative `--out` paths resolve against the invocation's working directory, including inside a batch.
- `playwright-core` moved to runtime dependencies; `zod` stays (domain declarations use it). `build:dist` removed.
- The former `production` topic named headings that no longer exist and silently dropped them. It now maps to current headings, and a missing document or heading is an error.
- Tests: MCP protocol, tool-schema and embedded-reference tests removed with their subject; client, output, source, cancellation, reference and native scenarios migrated.

### Limitations

- `--asset` selects physical assets only. A plain low-level `asset()` declaration has no managed CLI target.
- `set_pose`, `save`, `open`, `set_time`, `describe`, `list_projects` and `validate` have no CLI command; they remain bridge operations.
- A forcibly killed CLI process cannot clean up, so its editor and `.tmp/run-*` profile may remain (not exercised).
- Ctrl+C (SIGINT) was not sent from a live console; CTRL_BREAK and in-process cancellation were exercised.
- `src/bridge/version.ts` keeps an unused `__BUILD_INFO__` fallback.

### Outstanding at the 2026-12-22 handoff: AC-06 (resolved below)

After PR #27 is accepted and merged: merge main, keep its orientation-aware CLI and host behavior, delete its MCP changes, move its helper imports to `src/host` and `integration/bridge.ts`, extend `src/cli/commands.ts` (allowed flags and help) and the reference topic headings for its options and documents, then rerun affected checks, the rotation group and one managed orientation/APNG case. M0021 also changes `src/cli/main.ts`, so expect conflicts there.

### Documentation synchronization hints (planner)

- `docs/AUTHORING.md` is served as `reference guide` and is still MCP-centric; this is the most visible item.
- Retire or replace `docs/MCP.md`; remove MCP instructions from README, API, ARCHITECTURE, ENGINEERING, SPECS, PHYSICAL-AUTHORING, ANIMATION, REVIEW, TERMINOLOGY, PROJECT-GUIDANCE, the specs, the implementer prompt, the owned-native-production seed and Blockbench setup.
- Document `batch`, `reference`, `help`, managed versus `--key` mode, output parents, cancellation and cleanup; replace temporary-runner guidance.
- `build:dist` no longer exists. Bridge menu labels were renamed; action IDs are unchanged.

## Consolidated integration (PR #31, 2026-12-23)

PR #28 is closed as superseded; its history is part of PR #31. AC-06 was carried out together with M0023 AC-10: accepted `main` (6103d520, M0021) is merged into the PR branch. The TCP bridge, external sessions and their options described above no longer exist (M0023), so AC-01 and AC-09 now mean: MCP removed, native capabilities retained on the file handoff, pure commands unchanged.

Decisions, evidence and limitations are recorded once, in `.execution/M0023-cdp-owned-host.md`, section "Consolidated integration".

## Closure — 2026-12-23

Planner accepts all technical obligations at integrated revision `603b50c5b2e42e469e1973073f489bc3352c4416` and documentation reconciliation at `cb9e53e49727d6e4ed80ca0b153cb46f1f18b951`. Owner explicitly authorized closure and merge of consolidated PR #31. All 10 technical acceptance obligations, REV-01 and DOC-01 are done. Recorded final evidence: 489 unit tests, 120 infrastructure tests, 16 native groups, 73,166 native assertions, zero cleanup failures; orientation-aware production, previews, evaluation and batch verified. Planner inspected source and recorded evidence, not an independent Windows rerun. Retained limitations: internal PNG base64 encoding, intermittent Windows process-inspection timeout, no committed automated Ctrl+Break coverage. No additional implementation or native rerun required for prose-only closure. M0020 remains separate.
