# Milestone — Technical foundation and research baseline

**ID:** M0001  
**State:** implementing  
**Type:** migration (greenfield engineering initialization)

## Implementation responsibility

You own delivery of this milestone as a whole. It contains the condensed results of earlier planning: product intent, project knowledge, design rationale, findings, assumptions and expected outcomes. Use that context to think independently, investigate, experiment and adapt. Planning is informed guidance, not an infallible implementation script. Choose routine technical details within actual project constraints; explain consequential discoveries for review and future planning. The owner/planner decision checkpoint is resolved: CDP is selected for permanent integration tests. Own the remaining delivery independently within that decision; do not reopen transport selection or broaden product scope without owner discussion. Continue useful work through difficulties and checkpoints; seek owner clarification only when progress genuinely needs information, authorization or a product decision you cannot reasonably establish. You do not need a live planner session.

## Goal and target capability

Establish a usable TypeScript development foundation for an AI-first voxel asset bench hosted in Blockbench Desktop. A future implementer must be able to restore dependencies, build/check the project, load/reload a technical plugin fixture in the actual editor, run automated unit and real-host integration tests, and understand the development/debug/validation route. Preserve the existing design discussion as selective planning evidence. No product feature is to be designed or implemented here.

## Authority and boundaries

Read root AGENTS.md, docs/ENGINEERING.md, docs/SPECS.md, docs/TERMINOLOGY.md and the ledger. Read docs/setup/blockbench-windows.md and the provisioning result for the installed host baseline and local access prerequisites; host installation is a separate task, not a Phase A implementation obligation. docs/PROJECT-GUIDANCE.md is for planning; docs/research/ is non-authoritative and relevant only to this milestone's explicit research reconciliation. The guide snapshot and initial research were installed by planning; preserve their roles and scope.

Existing main contains the MIT license only. Protect it. No compatibility or migration obligations for an existing product. The required host is real Blockbench Desktop, not an external 3D renderer. Our code is MIT; do not import third-party GPL code merely to bootstrap. The platform and type definitions should be versioned/documented; establish the actual host load path before claiming success. No production architecture decisions, including source ownership, format, animation, MCP implementation or export, are delegated to this milestone.

Technical baseline: a single strict TypeScript/Bun project with Biome, Bun's built-in bun:test runner, direct package scripts, official Blockbench types and a minimal test-only plugin fixture. Use Playwright Core with CDP as the single permanent integration route. The Phase A comparison is historical evidence; do not retain a dual-backend abstraction or design a general-purpose test framework. Use documented plugin lifecycle, not custom server or graphical harness. The fixture can be a disposable test-only plugin or empty lifecycle entrypoint and must not expose product operations. Choose technical packaging and script organization based on actual runtime requirements; do not add a generic build framework, CI, or new public API.

## Scope and exclusions

In scope: engineering configuration and lockfile, toolchain checks, platform-native text settings, official Blockbench API/types, reproducible build and local plugin load/reload/debug path, automated unit and real-host integration testing, comparative investigation of both host automation routes, documentation and research baseline reconciliation.

Out of scope: designing or implementing voxel formats, geometry, rendering, animation, interaction, MCP servers/tools, product UI, export, production validation, general-purpose asset frameworks, runtime libraries, CI/CD, release packaging, or a separate proof-of-concept asset pipeline. No external renderer. Do not install persistent software or change global machine settings without authorization.

## Acceptance and material obligations

- **AC-01:** Reproducible strict TypeScript/Bun development configuration, dependency manifest and lockfile; documented versions and a successful build/typecheck. No product functionality.
- **AC-02:** Biome formatting/linting and platform-native line-ending policy, appropriate ignore rules, and documented effective Git configuration check. Do not silently change host settings.
- **AC-03:** Established Blockbench Desktop plugin development integration, official API/type dependencies, documented local installation/load, reload, and debugging workflow. Verify a minimal technical fixture against the actual host; no product features or third-party MCP runtime dependency.
- **AC-04:** Focused, reproducible development/validation commands and automated real-host integration suite using the owner-selected Playwright Core CDP route. Use ordinary Bun scripts, reliable failure exit codes, isolation and cleanup; no permanent dual-backend abstraction. The Phase B correction and verification requirements below are part of this outcome.
- **AC-05:** Working, independently runnable fast Bun unit-test setup, separated from OS and Blockbench integration tests as specified by C2, with meaningful deterministic checks and assertion failure propagation (no product functions or arbitrary coverage quota).
- **AC-06:** Execute both Playwright Electron launch and Playwright CDP connection candidates against the same installed Blockbench Desktop version and compiled technical plugin fixture, retain runnable comparison code and record comparative findings in docs/research/blockbench-test-integration.md. A documented, reproducible negative result is valid comparison evidence if a route cannot function after reasonable investigation; do not silently omit either route or represent a mock as a successful host test.
- **DOC-01:** Reconcile engineering authority and README with the delivered configuration, actual tool versions, tested platform, commands, real integration procedure, prerequisites and limitations; preserve agreed product boundaries and pinned guide.
- **DOC-02:** Preserve and review the planner-adopted research baseline, including provenance, uncertainty and unresolved product decisions; update only material technical findings from initialization, not product design. No transcript archive or speculative requirements.

## Phase A investigation and decision checkpoint (historical contract; completed)

### Phase A — common foundation and comparative execution

Set up the repository tooling, unit runner, minimal bundled lifecycle fixture, and a shared set of observable host scenarios. The test runner is Bun; the fixture runs in actual Blockbench. Use Playwright from the test process, with two independently runnable candidate paths:

- **Electron launcher:** use Playwright's experimental Electron API (`_electron.launch`) with the installed Blockbench executable and appropriate isolated launch arguments (Blockbench v5.2.4 exposes `--userData <absolute-path>`; verify behavior for the actual installed version); obtain its renderer window and evaluate actual editor state.
- **CDP:** start the installed Blockbench executable as a controlled child process with a local Chromium remote debugging endpoint and a separate temporary `--userData` directory where supported, then attach via Playwright `chromium.connectOverCDP`. Discover the actual editor renderer, not merely a blank Chromium page.

References: [Playwright Electron API](https://playwright.dev/docs/api/class-electron), [Playwright CDP API](https://playwright.dev/docs/api/class-browsertype#browser-type-connect-over-cdp). These are documented candidate mechanisms, not verified compatibility claims. Do not patch or rebuild Blockbench to make either candidate pass without an explicit decision.

Use the same compiled test-only lifecycle plugin, same installed editor/version and equivalent assertions for both paths. Candidate runs must exercise, where feasible:
1. Start a fresh isolated instance without modifying or terminating the user's normal Blockbench session; establish readiness and renderer access.
2. Load the real plugin bundle through the actual editor plugin mechanism; inspect registration and observable lifecycle state directly, rather than evaluating the bundle as a substitute for loading.
3. Exercise an actual Blockbench API operation and inspect its state (a disposable project or equivalent non-product fixture is sufficient). Unload, reload and verify lifecycle behavior and absence of duplicate registration.
4. Demonstrate assertion failure propagation to a nonzero process exit, bounded startup/connect behavior, and cleanup of owned processes, debugging connections and temporary files/profile even when a test fails.
5. Repeat successful candidate runs from a clean starting state to check reproducibility. Record observed startup and total elapsed times, with enough context to compare; this is not a statistical benchmark or performance target.

Use one host per candidate run and fresh disposable model state per scenario as appropriate; run sequentially. Bind any debugging endpoint to loopback, use an available port, and do not expose it beyond the local machine. Use a disposable profile/temporary directory and verify isolation; if the installed app cannot provide safe isolation, stop that candidate and report the blocker rather than risk user assets/settings. Do not leave a debug-enabled process or port behind. Do not require manual menu interaction to claim automated success. UI-based manual observation can help diagnose a candidate, but cannot replace the automated checks.

Report in `docs/research/blockbench-test-integration.md`: actual versions, platform, executable discovery, launch/attach/load/reload commands, tested isolation mechanism, observed results per candidate against the shared scenarios, limitations and failures, elapsed times, startup/reload reliability, diagnostics and failure cleanup, compatibility with installed distribution and Bun, maintenance/dependency cost, and implications of Electron's experimental automation and CDP's debugger exposure. Clearly separate observed facts from inferences. Include a recommendation and rationale, not a binding choice. If either route fails, record exact error, what was tried and the remaining blocker. Keep comparison scripts runnable for reviewer reproduction. No product behavior is involved.

### Owner/planner checkpoint (mandatory for this decision only)

After both candidates have been investigated and all independent work is complete, commit the comparison code/report and updated ledger to the milestone PR and return the findings for owner/planner review. Record AC-06 results truthfully; AC-04 remains pending. Do not declare the milestone complete, establish a default integration backend, implement a permanent adapter layer, or discard a candidate before review. Report `Milestone status: AWAITING HUMAN REVIEW` once only the explicit decision and dependent Phase B remain; reserve BLOCKED for actual missing prerequisites/permissions or unresolvable failures. Do not assume a live planner session. If both routes fail, report the actual blockers and alternatives without selecting a third route.

### Phase B — owner decision and remaining delivery (2026-12-13)

**Decision: Playwright Core CDP is the single permanent integration route.** The owner accepted this direction after reviewing Phase A at commit `0496937d6194a4980babb73d38a69029b5380ce0`. Both candidates passed the shared real-host scenarios in five repeated runs each. CDP provides the required renderer access through an established API, avoids the experimental Electron launcher and its observed Bun launch-failure cleanup defect, and opens only one loopback debugger endpoint. Main-process access is not a requirement. The small timing difference is not a selection criterion. The implementer's Electron recommendation remains accurately preserved in the historical research report.

The decision gate is satisfied. Continue Phase B without further comparative investigation or approval for routine work. Reuse the working CDP route and shared lifecycle scenarios; keep Bun as the unit and integration test runner. Use one owned Blockbench process and unique disposable profile per integration run; reset model state between scenarios as needed. No parallel test infrastructure or generic process framework.

#### Required Phase B corrections (AC-04)

- **Consolidation:** expose `bun run test:unit`, `bun run test:integration` and `bun run check` (build, strict typecheck, Biome checks, unit and real-host integration tests, with failures propagated). Ensure independent integration invocation uses a current compiled fixture rather than accidentally testing a stale bundle. Remove the Electron candidate, dual-route comparison runner, stale-profile workaround specific to Electron, and comparison-only helpers/tests/commands that no longer serve the selected route. Preserve the comparison report and its reproducible historical code via the Phase A commit link; keep focused useful failure/isolation checks, not a second permanent test backend.
- **Process ownership:** replace substring-based command-line matching in `integration/common.ts` with exact, normalized profile-argument identification (including correctly parsed/quoted Windows paths) or equally reliable ownership using the actual spawned process and verified descendant identity. Match a complete profile argument, not arbitrary command-line text or prefix-related profiles. Before force termination ensure the target is still the owned process/tree; do not kill a reused PID or unrelated Blockbench instance. Restrict profile removal to the specific disposable test directory created by the run, after confirming the owned process tree has exited. Do not sweep or delete arbitrary profiles or touch the interactive dev/normal user profile.
- **Inspection and cleanup correctness:** process/listener inspection must distinguish a successful empty result from a failed command, malformed output or unknown state; check exit status and report useful diagnostics. Do not silently interpret inspection failure as successful cleanup. A cleanup failure, leftover owned process/debug listener, or undeleted test profile must cause nonzero exit even if scenario assertions pass. Preserve the original test failure as well as a cleanup failure when both occur. Avoid unconditional taskkill after confirmed graceful exit; use bounded graceful shutdown of the owned editor where feasible, then force termination of verified owned processes only as fallback. Verify final cleanup rather than relying solely on a successful kill command. Keep this local and proportionate; no external service or persistent debug listener.
- **Startup supervision:** race readiness/port-file discovery against child exit so an immediately exiting executable fails promptly with useful diagnostics. Bound startup/attach/cleanup, including failure paths. Continue using a fresh profile, Chromium-assigned port and loopback-only debugger; verify the endpoint is local and belongs to the owned host. Preserve actual editor discovery and direct host assertions. Do not increase timeouts merely to hide failures.
- **Failure evidence:** if a retained diagnostic command writes result records, use fresh per-invocation paths or remove the expected record before launch; missing/stale records must never be treated as proof of success. Keep the aggregate command simple; no proof registry or mandatory repeated performance benchmark.

#### Phase B verification

Run against the provisioned local Windows 11 x64 Blockbench 5.2.4 host and locked dependencies from Phase A. A routine preflight confirms availability; report actual blockers rather than substituting mocks. Verify the following discriminating scenarios:

1. Fresh frozen-lockfile restore, build, typecheck, Biome, unit suite, standalone integration suite and aggregate check. Verify the existing real plugin registration, real project/cube operation, reload without duplicate listeners/actions, uninstall and project cleanup. Verify repeatable normal startup/shutdown with a separate stand-in editor instance unaffected. Report actual version and observed shutdown mode; graceful shutdown is preferred, safe forced fallback is acceptable if graceful shutdown cannot be demonstrated.
2. Deliberate integration assertion failure and early child exit (e.g. the existing disposable bad-executable probe): nonzero CLI exit and cleanup of the owned profile/process/debug endpoint, with prompt early-exit diagnostics. Demonstrate aggregate check propagates a failing integration invocation, without maintaining a large permanent failure-injection framework.
3. Focused ownership checks for equivalent case/slash/quoted paths, a distinct profile sharing the target path prefix, and unrelated argument text. Demonstrate that inspection failure is not treated as an empty result and that cleanup failure cannot yield a green test. Use controlled helper inputs or disposable fault injection for these failure paths; never deliberately leave a real user's process or profile at risk.

Do not re-run the removed Electron route or reproduce five comparison runs. Retain the report as historical evidence, add the adopted decision and final material technical findings to normal engineering/research authority, and remove obsolete current command references. Finalize DOC-01, update the milestone completion note, index and ledger; reconcile all effective obligations. No product implementation, release work, third-party plugin dependency, or CI infrastructure.

## Correction C1 — exceptional host lifecycle (2026-12-13)

Review of implementation head `2c49ffe8127a24bcfe65e689f5e672f0f3b4adc4` accepted the CDP architecture, ordinary real-host lifecycle, and reported Phase B validation. It identified remaining defects in the existing AC-04 contract (bounded lifecycle, verified ownership and cleanup); DOC-01 requires final reconciliation. The cause is incomplete exceptional-path implementation, not a missing product requirement or a need for a new architecture. AC-04 and DOC-01 are reopened; all other accepted obligations and still-applicable evidence remain intact.

### F1 — startup exception after spawn (AC-04)

In `integration/host.ts`, `launchHost()` creates the profile, spawns the child, then awaits `identify(child.pid)`. If identification throws, the catch removes the profile without first proving the child/tree is gone; the caller has no returned host to clean up.

- Establish lifecycle ownership immediately when spawn succeeds. Every subsequent startup failure, including process inspection throwing or timing out before a root identity is available, must enter the owned-resource cleanup path. Preserve the original startup exception and any cleanup failure.
- Use the actual spawned child handle and verified process identity/profile/descendant evidence as appropriate; never force-kill an unverified PID. Do not equate missing identity or unsuccessful inspection with process exit. Remove only the run's disposable profile, and only after confirming the owned tree is gone. If ownership or exit cannot safely be verified, retain the profile, report the concrete cleanup failure and return nonzero rather than risk unrelated processes or data.
- A spawn failure before any process exists can remove the newly created profile directly. No broad stale-profile sweep.

### F2 — effective deadlines and retained descendant identity (AC-04)

The current `stopHost()` awaits the graceful callback before its exit deadline begins, `runPowerShell()` and `taskkill` await unbounded subprocess completion, and `waitFor()` can await a nonresolving predicate past its deadline. Forced termination can also lose descendants when an owned parent disappears between snapshots.

- Make the existing startup, inspection, graceful and forced-cleanup bounds effective for the awaited operations themselves. In particular, bound CDP graceful requests and polling/evaluation during startup, PowerShell inspection, force-termination subprocess execution and verification polling. Use clear finite operation/phase budgets with remaining time where appropriate; do not extend a deadline indefinitely on retries. Ensure test-runner timeouts leave sufficient room for owned cleanup rather than aborting before it. No arbitrary timeout increases to mask failures.
- A timed-out owned inspection or termination subprocess must itself be stopped/reaped safely; a bare Promise.race that abandons a still-running subprocess is insufficient. A stalled graceful CDP request must not prevent the bounded, verified forced fallback. Handle late completions/rejections without unhandled errors. If an operation cannot be verified or canceled safely, report failure and retain affected resources rather than claiming success.
- Preserve the identities (PID plus creation time) of verified descendants across the cleanup operation, including after parents have exited. Terminate descendants before parents where practicable, recheck identity before any forced signal, and include previously verified descendants in final cleanup verification even if their parent is no longer present and they lack a profile argument. A vanished process is not a failure; a reused PID is not owned. Do not infer ownership of unrelated processes from stale parent PIDs. Keep exact profile-argument identification and existing isolation protections.
- Keep the implementation local to the current host/process helpers. No Job Object framework, additional dependency, permanent second backend, new product behavior or general-purpose supervisor. Prefer reducing duplication and complexity.

### F3 — final documentation reconciliation (DOC-01)

Correct AC-05's stale test count (Phase B reported 23, not six; use the actual final count if it changes). Use the guide lifecycle state `done` in the milestone and index when all effective obligations are genuinely satisfied; until then `implementing`. Preserve the Phase B completion evidence as historical and add a concise correction result, actual validation and any limitations. Reconcile engineering documentation with the actual final lifecycle guarantees. The optional duplicate-build simplification in the review is not an acceptance requirement; leave it alone unless it is a trivial local improvement preserving independent integration builds.

### Focused correction verification

Use controlled inputs or harmless disposable processes for rare failure paths, never the owner's normal editor or profile. Add only focused lasting regressions where useful; existing checks may be extended. Demonstrate:
1. Identification/inspection failure after a successful spawn enters cleanup; the original failure is preserved, no premature profile deletion, and either confirmed cleanup or explicit nonzero failure with retained profile if verification is unavailable. Use a recoverable injected failure to demonstrate successful cleanup of the spawned stand-in.
2. A nonresolving graceful request reaches forced fallback within the configured budget; a deliberately stalled inspection/termination subprocess is bounded and reaped, and a stalled startup polling operation cannot hang indefinitely. Exercise with short controlled budgets/stand-ins, not long sleeps or an intentionally hung real editor. Verify failure reporting and no unhandled rejection.
3. A verified descendant with no profile argument remains tracked after its parent disappears; a reused identity and unrelated stand-in are never terminated. Test the identity retention logic deterministically and exercise the applicable cleanup path on disposable processes if needed.
4. Run affected static/unit checks and the real Blockbench CDP suite through `bun run check` once after corrections. Reuse/execute `prove:integration-failure` and `prove:isolation` to validate changed lifecycle behavior (nonzero propagation, no leaked owned resources and unaffected concurrent editor). Report actual results. Reuse Phase A comparisons and unaffected Phase B evidence; no repetition of comparative benchmarks or fresh-clone restoration unless dependency inputs changed.

Reconcile AC-04 and DOC-01 after the correction; do not declare COMPLETE until both are done. No additional decision checkpoint or release qualification.

## Correction C2 — deadline composition and test separation (2026-12-13)

Review of `c586da52dfce37c87718089bd697aaeaa333fc98` accepted C1's ownership-from-spawn boundary, exceptional startup recovery, bounded individual commands, retained descendant identities and normal CDP lifecycle. It identified incomplete deadline composition and a related cleanup safety safeguard. The owner additionally decided to separate test categories now, rather than carry the incorrect classification into future milestones. C2 reopens AC-04, AC-05 and DOC-01; other obligations and applicable evidence remain accepted. Preserve the separate planner-authored product research commit.

### F1 — enforce composed lifecycle budgets (AC-04)

In `integration/host.ts`, the 45-second cleanup budget currently only contributes to the test-runner timeout. The 5-second forced phase calls `ownedNow` and `forceTerminateOwned` with independent 8-second inspection limits, then polls again; `waitNoOwned` also grants a minimum extra second after a deadline. The individual bounds do not establish the documented phase or overall cleanup bound.

- Repair the existing deadline composition locally. Use absolute deadlines and pass the remaining budget into awaited operations, including inspection, graceful/forced requests, reaping, polling and final verification. Do not start a fresh full timeout after the phase is exhausted. Reserve time for final verification and reporting, including client release and profile removal. Account for identity lookup and startup in the test-runner timeout; the runner must allow owned cleanup to finish. Retain the existing finite budget intent; if a small redistribution of time between phases is needed for measured Windows operations, document the reason and actual effective bound rather than claiming the original numbers are enforced or simply raising timeouts to hide defects.
- Do not use a race that merely abandons a still-running inspection or termination subprocess. Preserve C1's bounded termination/reaping, identity checks and descendant retention. If verification cannot be completed within the budget, fail explicitly, preserve the original error and retain the profile when safe cleanup is unconfirmed.
- An empty ownership snapshot is not sufficient to declare cleanup successful if the actual spawned child handle still reports a running process. Check the handle as well as the verified process identities; use safe owned-handle recovery as needed. Do not delete the profile before exit is confirmed. Never signal unrelated or reused process identities.
- Keep this a small repair of existing helpers. No new dependencies, process supervision framework, second backend or product behavior.

### F2 — separate test categories (AC-04, AC-05, DOC-01)

Establish this repository-wide engineering convention from the outset. Keep Bun as the runner for every category.

| Directory | Category | Boundary |
|---|---|---|
| `tests/unit/` | Unit | Fast deterministic logic, including path/argument normalization, identity matching, failure aggregation and controlled promise deadlines; no real subprocess, PowerShell, OS inspection, filesystem fixture or editor dependency |
| `tests/integration/infrastructure/` | Infrastructure integration | Real Windows process, filesystem, listener, inspection, termination, timeout and profile-cleanup operations using disposable stand-ins; no Blockbench required |
| `tests/integration/blockbench/` | Blockbench integration | Real installed Blockbench via Playwright Core CDP; plugin lifecycle and future editor-dependent product tests |
| `tests/fixtures/` | Shared test fixtures as needed | Preserve the existing deliberate failure fixture outside normal test discovery |

Move/reclassify the existing tests according to actual behavior, not filenames. Split mixed test files as needed, and move the Blockbench test entrypoint into its category. Existing implementation helpers may stay in `integration/`; there is no requirement to relocate or redesign them. Adjust imports and any script paths, TypeScript/Biome inclusion if needed, and keep every existing meaningful check. Do not duplicate tests across suites. A pure test may use controlled promises and synthetic inputs; a test that uses a real process or filesystem operation belongs to infrastructure integration. Do not introduce a new framework or arbitrary coverage/time thresholds.

Required commands:
- `bun run test:unit` — only unit tests; no Windows/PowerShell or Blockbench execution prerequisite.
- `bun run test:integration:infrastructure` — infrastructure integration only.
- `bun run test:integration:blockbench` — real editor integration only; independently builds the current plugin fixture.
- `bun run test:integration` — both integration suites sequentially, with nonzero exit on failure.
- `bun run check:static` — build, typecheck, Biome checks and unit tests only.
- `bun run check` — static checks and all three test categories, with nonzero exit on failure.

Update existing failure and isolation probes to target the appropriate command (editor-specific probes must not rerun unrelated infrastructure tests merely to demonstrate editor behavior). Retain aggregate failure propagation verification. Reconcile README, engineering policy, actual category counts/durations, commands and prerequisites. Record the fast feedback path for future implementers. Avoid unrelated restructuring, test-count growth or performance tuning; the optional duplicate-build optimization remains optional.

### Focused C2 verification

1. Use controlled short deadlines or existing disposable stand-ins to discriminate the composition defect: a sequence of slow operations must respect the common phase/cleanup deadline, including reaping/verification reserves, rather than accumulating independent full timeouts. Verify the live-child/empty-snapshot case cannot report successful cleanup or remove the profile prematurely. Extend the smallest relevant regression tests; do not intentionally hang the real editor.
2. Run each independently selectable test category and verify the actual discovered counts and elapsed times. Confirm the unit/static path does not execute OS integration or Blockbench tests and the infrastructure path needs no Blockbench. Preserve the 38 meaningful C1 checks through reclassification (actual final counts may change through localized repairs); retain the real editor lifecycle test. No test quotas.
3. Run the aggregate check on the provisioned local Windows 11 / Blockbench 5.2.4 host and the affected failure/isolation probes. Reuse valid C1/Phase B evidence rather than repeating the comparison, provisioning or fresh-clone restore. Report actual results and remaining limitations.

Reconcile AC-04, AC-05 and DOC-01, update completion note and index, then mark the milestone `done` only when effective obligations are satisfied. No new decision checkpoint or product implementation.

## Execution obligation ledger

Ledger: .execution/M0001-initialization.md. All material outcomes are seeded. Update it as work progresses.

## Validation

- Restore from lockfile using Bun, run documented strict typecheck/build and Biome checks. Verify output can load in the chosen host environment; a successful compile alone is insufficient.
- Confirm Git normalization policy and effective Windows working-copy behavior on representative project text; record mismatches without mutating persistent settings without authorization.
- Execute Bun unit tests independently and demonstrate CLI failure propagation. Execute the Phase A comparative scenarios through both candidate routes in actual authorized local Blockbench Desktop; follow the isolation and report requirements above. For Phase B run the selected permanent CDP suite and aggregate check noninteractively, including the focused failure and cleanup verification above. Phase A comparative evidence at the reviewed commit remains valid for selection; do not rerun both candidates. Manual smoke tests or mocked globals do not satisfy these acceptance outcomes.
- Review project docs/research against agreed scope and inspect the change set for accidentally introduced product features or infrastructure. No formal per-obligation evidence registry.

**Feasibility:** Repository and license verified by planning. Owner-selected baseline: latest Claude Haiku or Codex Luna, running locally with Windows 11 desktop access. Separate host provisioning is specified in docs/setup/blockbench-windows.md and authorized when the owner issues its installation prompt. It must report the installed executable/version, launch/profile smoke and tool access, including blockers. Planning has now reviewed the committed Phase A report and implementation at 0496937: actual local Windows 11 x64 host access, dependency restoration and both candidate routes were demonstrated. The baseline model choice and transport decision are resolved; Phase B is authorized. The planner reviewed committed code and reported evidence, not an independent local rerun. Project-local dependency restoration is permitted during M0001. Persistent host installations and settings are outside milestone execution; no shared infrastructure changes. Missing essential real-host access cannot be waived or replaced with mocks/CI. Routine availability after confirmation may be checked at session start; if absent, continue independent work and report the concrete blocked operation.

**Risks:** TypeScript types can diverge from the real host; the installed Electron executable may not support Playwright launch or may reuse an existing instance; CDP may not expose the expected renderer or may leave a debugger endpoint; plugin lifecycle may fail despite successful compilation; native line endings may be inconsistent. The common scenarios, isolation checks and comparison report establish evidence before selection.

**Deferred to release:** packaging/distribution, public compatibility matrix and consumer qualification; no release or artistic validation in M0001.

## Completion note

Phase B implementation reported completion on 2026-12-13 (reviewed at `2c49ffe`; C1 reopened AC-04 and DOC-01). Historical execution evidence from the provisioned local host (Windows 11 Pro 10.0.26300 x64; Blockbench 5.2.4; Bun 1.4.5; TypeScript 7.0.2; Biome 2.6.11; `playwright-core` 1.66.0; `blockbench-types` 5.2.1). The Phase A decision gate was satisfied the same day (owner selected CDP after reviewing `0496937`); no further approval gate applied to Phase B.

**Delivered:** strict TypeScript/Bun project with lockfile, Biome and native line-ending policy, a test-only plugin fixture verified in the real editor, Bun unit tests, and one permanent real-host integration suite (Playwright Core CDP) behind `bun run test:integration`, with the aggregate `bun run check`. Phase B removed the Electron candidate, the comparison runner and comparison-only helpers (the historical code and report remain at `0496937`), and corrected process ownership (exact profile argument plus verified identity), checked inspection, startup supervision against early exit, bounded graceful-then-verified-forced shutdown, cleanup that fails the run, and result-record-free failure probes. Commands, procedure and limitations are in docs/ENGINEERING.md.

**Validation (fresh clone of the pushed branch, locked restore):** `bun install --frozen-lockfile` (47 packages), build, typecheck and Biome clean; 23 unit tests pass; `test:integration` passes standalone (twice, graceful shutdown each time, no cleanup failures); `bun run check` exits 0; `prove:unit-failure` shows nonzero; `prove:integration-failure` shows the aggregate `check` failing on an injected assertion failure and an immediately exiting executable failing in about 2 s with a diagnostic, both leaving no new profile or Blockbench process; `prove:isolation` shows a concurrent stand-in editor unchanged; `check:git-eol` reports no mismatch. Ownership of equivalent case/slash/quoted paths, prefix-related profiles, unrelated argument text and reused pids, inspection failure vs empty result, and cleanup failures (undeletable profile, lingering listener, non-disposable path, preserved original failure) are covered by unit tests with controlled inputs. The normal profile (`%APPDATA%\Blockbench`) was never created and no Blockbench process remained.

**Material findings:** Playwright's Electron launcher aborted `bun test` before cleanup on launch failure (Phase A), a factor in selecting CDP; CDP `Browser.close` quits the editor gracefully; Electron child processes carry the profile as `--user-data-dir`, the main process as `--userData`; `Get-NetTCPConnection` reports "no listeners" as an error, which inspection must tell apart from real failures; `blockbench-types` 5.2.1 lags the host 5.2.4.

**Limitations and deferred checks:** Windows 11 x64 / Blockbench 5.2.4 only; sequential single-instance suite; GUI *Load Plugin from File* dialog not driven; a real editor ignoring graceful shutdown was not reproduced; `blockbench-types` has no declared license (dev-only); no CI; packaging and release qualification deferred.

**C1 correction result (2026-12-13):** all three findings are corrected in the existing implementation without new dependencies or abstractions.
- *F1:* `withHost` owns the process from spawn; a failing root identity lookup, an exhausted run budget or any later exception reaches the bounded `stopHost`; the original failure is preserved with any cleanup failure; the profile is removed only after the owned tree is confirmed gone, otherwise it is retained with an explicit nonzero failure (the spawned child is then stopped through its handle). A spawn failure removes only the new empty profile.
- *F2:* inspection and termination subprocesses have hard limits and are killed and reaped on timeout; `waitFor`, the graceful request and the whole run body are bounded by `withDeadline` with late results absorbed; the graceful request counts against its phase and cannot block the forced fallback; the test runner timeout (150 s) is derived from the budgets. Verified descendants are remembered by identity (pid plus creation time), checked again before any kill, terminated children first and included in final verification after their parent is gone; reused identities and unrelated processes are not touched.
- *F3:* AC-05 test count reconciled (23 after Phase B, 38 after C1), engineering documentation updated to the actual lifecycle guarantees, state `done`.

*C1 validation (local Windows 11 x64, Blockbench 5.2.4; no dependency inputs changed, so no fresh-clone restore):* typecheck and Biome clean; 38 unit tests pass, including injected lookup failure with confirmed cleanup, unavailable inspection with explicit failure and retained profile, a never-resolving graceful request reaching the forced fallback within budget, a late graceful rejection without unhandled rejection, a stalled inspection killed and reaped, a stalled startup predicate bounded, a retained descendant terminated while a reused identity and an unrelated process survive, and a run-budget overrun cleaned up; `bun run check` exits 0 with the real CDP suite passing (graceful shutdown, 0 cleanup failures); `prove:integration-failure` and `prove:isolation` pass; `prove:unit-failure` exits nonzero as required; no leftover profile or Blockbench process; `%APPDATA%\Blockbench` was never created.

**C1 limitations:** the forced fallback was not exercised against a real editor that ignores a graceful quit, only against disposable stand-ins and the isolation stand-in; if the root identity lookup fails, descendants lacking a profile argument cannot be discovered (the profile argument still covers the editor and its Electron children); the unit suite is slower (about 50 s) because it starts real stand-in processes.

**C2 correction result:** Pending implementation and focused verification.
