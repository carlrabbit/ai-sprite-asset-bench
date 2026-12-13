# Engineering

## Initial technical baseline

Use strict TypeScript, Bun for dependency management/build/test scripts, and Biome for formatting/linting. Use Blockbench Desktop and its official TypeScript definitions or documented API surface as the real host. Target Windows 11 locally first; support is not established until representative validation succeeds. Public release and compatibility qualification are separate; no backward compatibility commitments exist at this stage. No CI/CD is planned initially.

Use platform-native text line endings: Git stores normalized text (`* text=auto`), working copies use native endings (Windows `core.autocrlf=true`), and Biome uses `lineEnding: "auto"`. Check effective local Git configuration; report mismatch and do not silently change persistent/global host settings. Preserve third-party snapshots byte-for-byte in Git, including their license. Keep dependency lockfiles tracked and generated/dependency/temporary artifacts ignored as appropriate.

Use direct Bun scripts where sufficient, without a separate engineering command host. M0001 establishes and documents actual commands, versions and installation/reload/debug instructions; do not presume commands already exist. No standalone product CLI is implied.

## Development and validation

Integration-first: use focused automated checks for deterministic logic where justified, and real Blockbench integration for host-dependent behavior. Typecheck/build/format/lint are cheap feedback. Use Bun's built-in test runner for unit tests and automated real Blockbench integration tests, with actual plugin lifecycle and direct editor state assertions. Keep three independently runnable Bun test categories: fast deterministic unit tests in `tests/unit/` (no actual process, filesystem fixture, PowerShell or editor dependency); Windows infrastructure integration tests in `tests/integration/infrastructure/` (real OS operations with disposable stand-ins, no Blockbench); and real editor integration tests in `tests/integration/blockbench/` (Playwright Core CDP). The aggregate engineering check runs all three; the static check runs only unit tests alongside build/typecheck/lint. Agents should use the affected category for focused feedback. This is the owner-approved C2 convention; existing tests and command documentation must be reconciled during C2. A mocked Blockbench object or manual smoke check alone cannot establish automated integration compatibility. Use disposable projects and temporary output paths; avoid modifying existing user models or unrelated settings. Do not implement product validators or test infrastructure without a concrete requirement.

Baseline implementation models: latest Claude Haiku or Codex Luna, as selected by the owner. Intended execution locus is the local Windows 11 desktop under the user's account. The separate [Blockbench workstation setup](setup/blockbench-windows.md) establishes the host, executable discovery, local launch and access prerequisites before M0001. Host provisioning was reported and verified on 2026-12-13 (Blockbench Desktop 5.2.4, per-user install, dedicated profile; GUI start, blank Generic Model project, viewport and DevTools observed). Restore repository-local dependencies when authorized by the milestone; persistent installations, machine settings, and CI/shared infrastructure changes require explicit authorization. If a necessary tool is unavailable, document the exact blocker and continue independent work. Do not substitute cloud CI or mocks for a required real host check.

M0001 must record actual versions of Bun, TypeScript, Biome, Blockbench and type definitions, tested platform, commands and reproducible host validation route. The initial tested host is Blockbench 5.2.4; no broader compatibility range is established. The owner selected Playwright Core CDP on 2026-12-13 after reviewing the Phase A comparison. Use Bun and CDP for permanent real-host tests, one owned editor and a fresh disposable profile per run, with bounded startup, verified process ownership, loopback-only debugger and reliable cleanup/failure propagation. Do not maintain an Electron-launch alternative. The delivered commands are below. A minimal technical smoke fixture may verify the plugin lifecycle, but no asset or MCP functionality may be included.

## Research and review

Research under docs/research is non-authoritative. Promote resolved operative conclusions into specifications or engineering policy before implementation relies on them. Ordinary PR review suffices; no mandatory human review registry, formal visual approval system, or validation receipts. No planning extensions are selected.

## Delivered foundation (M0001, 2026-12-13; C1 baseline)

C2 review: individual operation deadlines and normal CDP lifecycle are accepted, but composed phase/overall deadlines and confirmation of spawned-child exit require a localized correction. The commands and counts below describe the C1 baseline until C2 moves the tests; reconcile them with the approved three-category convention and actual final guarantees.

**Tested platform and versions:** Windows 11 Pro 10.0.26300 x64; Bun 1.4.5; TypeScript 7.0.2; Biome 2.6.11; `blockbench-types` 5.2.1 (latest published; the host is 5.2.4, so types may diverge from the host); `playwright-core` 1.66.0; Blockbench Desktop 5.2.4 (Electron 43.4.0, Chromium 150) installed per user at `%LOCALAPPDATA%\Programs\Blockbench\Blockbench.exe`; Git 2.56.1.windows.1. No other platform is supported or tested.

**Prerequisites:** the installed Blockbench Desktop 5.2.4 (see [setup](setup/blockbench-windows.md)); a local interactive Windows desktop session (the editor opens a window); Windows PowerShell for process/listener inspection; permission to launch GUI processes and to bind and connect to loopback ports. Optional `BLOCKBENCH_EXE` overrides executable discovery. Never test against, or point tooling at, the normal profile.

**Commands**

| Command | Purpose |
|---|---|
| `bun install --frozen-lockfile` | Restore from `bun.lock` |
| `bun run build` | Bundle the test-only fixture to `dist/m0001_fixture.js` |
| `bun run watch` | Rebuild the fixture on change |
| `bun run typecheck` | Strict `tsc` over `src`, `tests`, `integration`, `scripts` |
| `bun run lint` / `bun run format` | Biome check / write formatting |
| `bun run test:unit` | 38 Bun unit tests (`tests/unit`): pure logic plus lifecycle, deadline and cleanup paths against harmless stand-in processes (about 50 s); no Blockbench needed |
| `bun run test:integration` | Builds the fixture, then runs the real-host suite (`integration/blockbench.test.ts`) |
| `bun run check` | `check:static` (build, typecheck, lint, unit) then `test:integration`; any failure exits nonzero |
| `bun run check:static` | build + typecheck + lint + unit tests (no host needed) |
| `bun run check:git-eol` | Reports effective Git line-ending configuration; changes nothing |
| `bun run dev:launch` | Starts the editor on the dedicated interactive dev profile (below) |
| `bun run prove:unit-failure` | Shows a failing Bun test makes the CLI exit nonzero |
| `bun run prove:integration-failure` | Shows an integration assertion failure fails the aggregate `check`, and an immediately exiting executable fails `test:integration` promptly, each leaving no new profile or editor process |
| `bun run prove:isolation` | Runs the suite while a separate stand-in editor instance is alive and shows that instance is unaffected |

**Real-host integration route (permanent):** Playwright Core CDP, selected by the owner on 2026-12-13 after the Phase A comparison ([report](research/blockbench-test-integration.md), historical; its code is at commit `0496937`). One run starts one owned Blockbench process with a fresh disposable profile (`.tmp/cdp-*`, ignored by Git), `--remote-debugging-port=0` and `--remote-debugging-address=127.0.0.1`, reads the Chromium-assigned port from `<profile>/DevToolsActivePort`, verifies the listener is loopback-only and belongs to the owned process, attaches with `chromium.connectOverCDP` and finds the editor renderer (the page where `Blockbench` exists). Scenarios (`integration/scenarios.ts`): profile isolation via `Plugins.path`; load the compiled fixture through `Plugin#loadFromFile`; a real project and cube operation; `reload()` with no duplicate action or listener; `uninstall()`; project disposal. `test:integration` always rebuilds first so a stale bundle is never tested.

- **Ownership (`integration/process.ts`, `integration/host.ts`):** the host is owned from the moment `Bun.spawn` succeeds (`withHost`): any later exception, including a failing root identity lookup or an exhausted run budget, goes through the same bounded `stopHost` cleanup, and the original failure and any cleanup failure are both reported. A process is owned only if it is a known identity (pid plus creation time, so a reused pid never matches), carries the run's exact profile as a complete `--userData` / `--user-data-dir` argument (Windows command-line parsing, case/slash/quote/`..` normalized; a prefix-related profile or text inside another argument never matches), or descends from an owned process. Every process verified as owned is remembered by identity for the rest of the run, so a descendant without a profile argument stays tracked and is verified gone even after its parent has exited; a vanished process is not a failure and a reused pid is never owned. Force termination is one bounded script that re-checks each target's identity immediately before its own kill, children before parents. If the owned tree cannot be verified (for example inspection is unavailable) the spawned child is stopped through its handle, the profile is retained and the run fails with the concrete reason. Only the run's own `.tmp/cdp-*` profile is ever removed, and only after the owned tree is confirmed gone; a spawn failure removes only the new empty profile. Nothing sweeps other profiles. If the root identity lookup itself fails, processes without a profile argument that descend from the root cannot be discovered; the profile argument still identifies the editor and its Electron children.
- **Checked inspection:** process and listener inspection run PowerShell with `$ErrorActionPreference='Stop'`; a nonzero exit, a timeout, malformed output or a malformed row is an error, never an empty result. "No listeners" (an `ObjectNotFound` from `Get-NetTCPConnection`) is the only failure treated as empty.
- **Deadlines (all finite):** every inspection and termination subprocess has a hard limit (8 s) and on timeout is itself killed and reaped (or reported as unstoppable), never merely abandoned. Polling predicates, the graceful request and the whole startup-and-scenarios body are bounded by `withDeadline`, which absorbs late results so no unhandled rejection can follow. Startup waits are 30 s each inside a 90 s run budget; cleanup uses a 5 s graceful and a 5 s forced phase (the graceful request counts against its phase, and a stalled one cannot block the fallback) with a 45 s worst case, and the test runner timeout is derived from these (150 s) so it cannot fire before owned cleanup has finished.
- **Startup supervision:** port-file discovery is raced against child exit, so an executable that exits immediately fails in about a second with its exit code and stderr; otherwise bounded as above. The debug endpoint is verified to be loopback-only and listened on by an owned process.
- **Shutdown:** bounded graceful quit via the CDP `Browser.close` request, then verified forced termination as fallback only. Cleanup then verifies no owned process remains, the debug port no longer listens and the profile is gone. Any leftover, listener or undeleted profile fails the run even if every scenario passed.
- **Observed shutdown mode** on the tested host: graceful (exit code 0), about 4 s including verification.
- **Failure hooks kept deliberately small:** `BLOCKBENCH_EXE` (also used to simulate an early exit) and `M0001_INJECT_FAILURE=1` (adds one false assertion); unit-test seams are optional `withHost` options and `shell.exe`. No result files exist, so a missing or stale record can never read as success.

**Line endings:** `.gitattributes` has `* text=auto`; Biome uses `lineEnding: "auto"`. Effective local configuration observed: `core.autocrlf=true` at system level (`C:/Program Files/Git/etc/gitconfig`); tracked text is stored LF (`i/lf`) and checked out CRLF (`w/crlf`), as intended. Biome checks only `src`, `tests`, `integration`, `scripts` and root JSON, so Markdown and the pinned guide snapshot are not rewritten.

**Interactive development workflow (dedicated profile, never the normal one)**

1. `bun run build` (or leave `bun run watch` running).
2. `bun run dev:launch` starts Blockbench with `--userData %LOCALAPPDATA%\AiSpriteAssetBench\BlockbenchDev` (arguments passed individually; no PATH or global debug flag).
3. Load `dist\m0001_fixture.js` with Blockbench's *File → Plugins → Load Plugin from File* (the same `Plugin#loadFromFile` code path used by the automated tests; the GUI file dialog itself was not driven in M0001). Loading records the plugin in the dev profile, so it reloads on later launches until uninstalled.
4. Reload after rebuilding with the plugin's reload action in the Plugins dialog, or run `Plugins.devReload()` in the DevTools console.
5. Debug with DevTools (`Ctrl+Shift+I`, verified). Plugin state for the fixture is on `globalThis.__m0001Fixture`.

Debug endpoints exist only on loopback and only while an owned test process runs; no persistent debug-enabled editor or listener is required.

**Known limitations:** Windows 11 x64 and Blockbench 5.2.4 only; the plugin fixture is test-only; no CI; `blockbench-types` lags the host and declares no license (dev-only dependency); the GUI plugin-load dialog is not driven; the suite is sequential and single-instance; a hung (non-exiting) editor was not reproduced: stalled graceful requests, stalled inspection and the forced fallback were exercised with disposable stand-in processes and short budgets, and the forced fallback against a real editor instance only in the `prove:isolation` stand-in, never against a real editor that ignores a graceful request; ARM64 and other platforms are untested.
