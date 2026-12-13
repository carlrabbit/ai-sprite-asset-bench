# Engineering

## Initial technical baseline

Use strict TypeScript, Bun for dependency management/build/test scripts, and Biome for formatting/linting. Use Blockbench Desktop and its official TypeScript definitions or documented API surface as the real host. Target Windows 11 locally first; support is not established until representative validation succeeds. Public release and compatibility qualification are separate; no backward compatibility commitments exist at this stage. No CI/CD is planned initially.

Use platform-native text line endings: Git stores normalized text (`* text=auto`), working copies use native endings (Windows `core.autocrlf=true`), and Biome uses `lineEnding: "auto"`. Check effective local Git configuration; report mismatch and do not silently change persistent/global host settings. Preserve third-party snapshots byte-for-byte in Git, including their license. Keep dependency lockfiles tracked and generated/dependency/temporary artifacts ignored as appropriate.

Use direct Bun scripts where sufficient, without a separate engineering command host. M0001 establishes and documents actual commands, versions and installation/reload/debug instructions; do not presume commands already exist. No standalone product CLI is implied.

## Development and validation

Integration-first: use focused automated checks for deterministic logic where justified, and real Blockbench integration for host-dependent behavior. Typecheck/build/format/lint are cheap feedback. Use Bun's built-in test runner for unit tests and automated real Blockbench integration tests, with actual plugin lifecycle and direct editor state assertions. Keep unit and integration suites independently runnable and include both in the aggregate engineering check once initialized. A mocked Blockbench object or manual smoke check alone cannot establish automated integration compatibility. Use disposable projects and temporary output paths; avoid modifying existing user models or unrelated settings. Do not implement product validators or test infrastructure without a concrete requirement.

Baseline implementation models: latest Claude Haiku or Codex Luna, as selected by the owner. Intended execution locus is the local Windows 11 desktop under the user's account. The separate [Blockbench workstation setup](setup/blockbench-windows.md) establishes the host, executable discovery, local launch and access prerequisites before M0001. Host provisioning was reported and verified on 2026-12-13 (Blockbench Desktop 5.2.4, per-user install, dedicated profile; GUI start, blank Generic Model project, viewport and DevTools observed). Restore repository-local dependencies when authorized by the milestone; persistent installations, machine settings, and CI/shared infrastructure changes require explicit authorization. If a necessary tool is unavailable, document the exact blocker and continue independent work. Do not substitute cloud CI or mocks for a required real host check.

M0001 must record actual versions of Bun, TypeScript, Biome, Blockbench and type definitions, tested platform, commands and reproducible host validation route. The initial tested host is Blockbench 5.2.4; no broader compatibility range is established. The owner selected Playwright Core CDP on 2026-12-13 after reviewing the Phase A comparison. Use Bun and CDP for permanent real-host tests, one owned editor and a fresh disposable profile per run, with bounded startup, verified process ownership, loopback-only debugger and reliable cleanup/failure propagation. Do not maintain an Electron-launch alternative. The delivered commands are below. A minimal technical smoke fixture may verify the plugin lifecycle, but no asset or MCP functionality may be included.

## Research and review

Research under docs/research is non-authoritative. Promote resolved operative conclusions into specifications or engineering policy before implementation relies on them. Ordinary PR review suffices; no mandatory human review registry, formal visual approval system, or validation receipts. No planning extensions are selected.

## Delivered foundation (M0001 Phase B, 2026-12-13)

Review status: the ordinary CDP lifecycle is accepted at `2c49ffe`; correction C1 remains open for exceptions after spawn, effective operation deadlines, and retained descendant ownership. The descriptions below reflect the Phase B implementation and observed normal runs, not proof of those outstanding exceptional-path guarantees. Reconcile them after C1.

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
| `bun run test:unit` | Bun unit tests (`tests/unit`): pure logic plus cleanup paths against harmless stand-in processes; no Blockbench needed |
| `bun run test:integration` | Builds the fixture, then runs the real-host suite (`integration/blockbench.test.ts`) |
| `bun run check` | `check:static` (build, typecheck, lint, unit) then `test:integration`; any failure exits nonzero |
| `bun run check:static` | build + typecheck + lint + unit tests (no host needed) |
| `bun run check:git-eol` | Reports effective Git line-ending configuration; changes nothing |
| `bun run dev:launch` | Starts the editor on the dedicated interactive dev profile (below) |
| `bun run prove:unit-failure` | Shows a failing Bun test makes the CLI exit nonzero |
| `bun run prove:integration-failure` | Shows an integration assertion failure fails the aggregate `check`, and an immediately exiting executable fails `test:integration` promptly, each leaving no new profile or editor process |
| `bun run prove:isolation` | Runs the suite while a separate stand-in editor instance is alive and shows that instance is unaffected |

**Real-host integration route (permanent):** Playwright Core CDP, selected by the owner on 2026-12-13 after the Phase A comparison ([report](research/blockbench-test-integration.md), historical; its code is at commit `0496937`). One run starts one owned Blockbench process with a fresh disposable profile (`.tmp/cdp-*`, ignored by Git), `--remote-debugging-port=0` and `--remote-debugging-address=127.0.0.1`, reads the Chromium-assigned port from `<profile>/DevToolsActivePort`, verifies the listener is loopback-only and belongs to the owned process, attaches with `chromium.connectOverCDP` and finds the editor renderer (the page where `Blockbench` exists). Scenarios (`integration/scenarios.ts`): profile isolation via `Plugins.path`; load the compiled fixture through `Plugin#loadFromFile`; a real project and cube operation; `reload()` with no duplicate action or listener; `uninstall()`; project disposal. `test:integration` always rebuilds first so a stale bundle is never tested.

- **Ownership (`integration/process.ts`):** a process is owned only if it is the spawned root (same pid and creation time, so a reused pid never matches), carries the run's exact profile as a complete `--userData` / `--user-data-dir` argument (Windows command-line parsing, case/slash/quote/`..` normalized; a prefix-related profile or text inside another argument never matches), or descends from an owned process. Force termination re-verifies each target against a fresh snapshot immediately before the kill. Only the run's own `.tmp/cdp-*` profile is ever removed, and only after the owned tree is confirmed gone; nothing sweeps other profiles.
- **Checked inspection:** process and listener inspection run PowerShell with `$ErrorActionPreference='Stop'`; a nonzero exit, malformed output or a malformed row is an error, never an empty result. "No listeners" (an `ObjectNotFound` from `Get-NetTCPConnection`) is the only failure treated as empty.
- **Startup supervision:** port-file discovery is raced against child exit, so an executable that exits immediately fails in about a second with its exit code and stderr; otherwise bounded by 30 s.
- **Shutdown:** bounded graceful quit via the CDP `Browser.close` request (5 s), then verified forced termination (5 s) as fallback only. Cleanup then verifies no owned process remains, the debug port no longer listens and the profile is gone. Any leftover, listener or undeleted profile fails the run even if every scenario passed; when both a test failure and a cleanup failure occur, both are reported (`AggregateError`).
- **Observed shutdown mode** on the tested host: graceful (exit code 0), about 3.5 s including verification.
- **Failure hooks kept deliberately small:** `BLOCKBENCH_EXE` (also used to simulate an early exit) and `M0001_INJECT_FAILURE=1` (adds one false assertion). No result files exist, so a missing or stale record can never read as success.

**Line endings:** `.gitattributes` has `* text=auto`; Biome uses `lineEnding: "auto"`. Effective local configuration observed: `core.autocrlf=true` at system level (`C:/Program Files/Git/etc/gitconfig`); tracked text is stored LF (`i/lf`) and checked out CRLF (`w/crlf`), as intended. Biome checks only `src`, `tests`, `integration`, `scripts` and root JSON, so Markdown and the pinned guide snapshot are not rewritten.

**Interactive development workflow (dedicated profile, never the normal one)**

1. `bun run build` (or leave `bun run watch` running).
2. `bun run dev:launch` starts Blockbench with `--userData %LOCALAPPDATA%\AiSpriteAssetBench\BlockbenchDev` (arguments passed individually; no PATH or global debug flag).
3. Load `dist\m0001_fixture.js` with Blockbench's *File → Plugins → Load Plugin from File* (the same `Plugin#loadFromFile` code path used by the automated tests; the GUI file dialog itself was not driven in M0001). Loading records the plugin in the dev profile, so it reloads on later launches until uninstalled.
4. Reload after rebuilding with the plugin's reload action in the Plugins dialog, or run `Plugins.devReload()` in the DevTools console.
5. Debug with DevTools (`Ctrl+Shift+I`, verified). Plugin state for the fixture is on `globalThis.__m0001Fixture`.

Debug endpoints exist only on loopback and only while an owned test process runs; no persistent debug-enabled editor or listener is required.

**Known limitations:** Windows 11 x64 and Blockbench 5.2.4 only; the plugin fixture is test-only; no CI; `blockbench-types` lags the host and declares no license (dev-only dependency); the GUI plugin-load dialog is not driven; the suite is sequential and single-instance; a hung (non-exiting) editor was not reproduced: the forced fallback was exercised against a real editor instance (the `prove:isolation` stand-in, which has no debug connection to quit through) and against stand-in processes in unit tests, but never against a real editor that ignores a graceful request; ARM64 and other platforms are untested.
