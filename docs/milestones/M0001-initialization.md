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
- **AC-05:** Working Bun unit-test setup, independently runnable with a meaningful test-only fixture exercising assertion success and failure propagation (no product functions or arbitrary coverage quota).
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

To be filled after execution: delivered technical foundation, actual versions and validation results, material technical deviations/findings, limitations, and deferred checks. Update milestone state and index consistently when appropriate. The explicit intermediate decision gate was satisfied on 2026-12-13; no further human approval gate is required for ordinary Phase B delivery.
