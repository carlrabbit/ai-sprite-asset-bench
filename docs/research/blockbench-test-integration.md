# Blockbench real-host test integration — comparative investigation (M0001 Phase A)

**Executed:** 2026-12-13. **Status:** historical Phase A evidence. This is research, not the delivered design.

> **Outcome (Phase B, 2026-12-13):** the owner reviewed this report at commit `0496937` and selected **Playwright Core CDP** as the single permanent integration route, partly because it avoids the experimental Electron launcher and its launch-failure cleanup defect (§5). The implementer's Electron recommendation below is preserved unchanged as the Phase A conclusion. The Electron candidate, the comparison runner and the other comparison-only code were then removed; the current suite, commands and findings are in [docs/ENGINEERING.md](../ENGINEERING.md). The commands in this report no longer exist on the branch head; to reproduce them, check out [`0496937`](https://github.com/carlrabbit/ai-sprite-asset-bench/tree/0496937d6194a4980babb73d38a69029b5380ce0) (`git checkout 0496937`).

Observed facts and inferences are labelled. "Observed" means produced by the runnable code in this repository against the real installed editor; nothing here used a mock.

## 1. Environment actually tested

| Item | Value (observed) |
|---|---|
| OS | Windows 11 Pro 10.0.26300, x64, interactive desktop, normal user account |
| Blockbench Desktop | 5.2.4 stable, official x64 NSIS installer (SHA-256 verified), per-user install; see [setup](../setup/blockbench-windows.md) |
| Host runtime (reported by the app) | Electron 43.4.0, Chromium 150.0.7871.224, Node 24.18.1 |
| Executable | `%LOCALAPPDATA%\Programs\Blockbench\Blockbench.exe` (discovered via `BLOCKBENCH_EXE`, then that path) |
| Bun | 1.4.5 |
| TypeScript | 7.0.2 |
| Biome | 2.6.11 |
| Playwright | `playwright-core` 1.66.0 (no browser download; drives the installed app) |
| Types | `blockbench-types` 5.2.1 (latest published; **host is 5.2.4**, see §7) |
| Git | 2.56.1.windows.1 |

The user's normal Blockbench profile (`%APPDATA%\Blockbench`) did not exist before, during, or after any run; every run used its own profile under `.tmp/` (git-ignored).

## 2. Common foundation

- **Fixture:** `src/fixture/m0001_fixture.ts`, bundled by `bun run build` to a single browser IIFE `dist/m0001_fixture.js`. It registers with `BBPlugin.register` and, on load, creates one `Action` and one `update_selection` listener; on unload it removes both. Counters on `globalThis.__m0001Fixture` make lifecycle observable. It exposes no product operation. The file basename must equal the plugin id (Blockbench derives the id from the filename).
- **Shared scenarios:** `integration/scenarios.ts`, executed unchanged by both routes against a Playwright `Page` that is the editor renderer:
  1. Editor readiness (`Blockbench`, `Plugins`, `Formats` globals and editor DOM present) and isolation (`Plugins.path` is inside the temporary profile); fixture not yet registered.
  2. Load the real bundle through the editor mechanism `new BBPlugin().loadFromFile({path, …}, false)` (the code path behind *Plugins → Load Plugin from File*, minus the file dialog and confirmation); assert registration, `onload`, one plugin entry, one registered action, one listener.
  3. Real API operation: `newProject(Formats.free)`, create and select a `Cube`; assert format, cube count, selection, project count.
  4. `Plugin#reload()`; assert `onunload`+`onload`, exactly one plugin entry/action/listener, and that one dispatched `update_selection` is counted exactly once (a leaked listener would count twice).
  5. `Plugin#uninstall()`; assert all registrations gone; close the disposable project without a save prompt.
- **Isolation, failure and cleanup harness:** unique temp profile per run, `taskkill /T /F` of owned processes, check that no `Blockbench.exe` process still references the profile, delete the profile, write a JSON run record.
- Reproduce: `bun install --frozen-lockfile`, `bun run build`, then the commands below.

## 3. Candidate routes

### 3.1 Electron launcher — `integration/electron.test.ts`

`_electron.launch({ executablePath, args: ["--userData", profile] })` → `app.firstWindow()` → shared scenarios → `app.close()` + owned-process sweep.

Run: `bun run integration:electron`

### 3.2 CDP — `integration/cdp.test.ts`

`Bun.spawn([exe, "--userData", profile, "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1"])` → read the chosen port from `<profile>\DevToolsActivePort` → `chromium.connectOverCDP("http://127.0.0.1:<port>")` → find the context page where `typeof Blockbench !== "undefined"` (the editor, not a blank page) → shared scenarios → disconnect + `taskkill /T /F` of the owned tree.

Run: `bun run integration:cdp`

## 4. Observed results

### 4.1 Per-scenario outcome

| Scenario | Electron launch | CDP |
|---|---|---|
| 1 Start isolated instance, readiness, renderer access | pass | pass |
| 2 Load real bundle via editor plugin mechanism; registration and lifecycle state | pass | pass |
| 3 Real API operation (project + cube) and state | pass | pass |
| 4 Reload; no duplicate registration (plugin/action/listener) | pass | pass |
| 5 Uninstall removes all registrations | pass | pass |
| Isolation: `Plugins.path` is inside the temp profile; normal profile never created | pass | pass |
| Assertion failure → nonzero exit (injected false assertion) | pass (exit 1) | pass (exit 1) |
| Cleanup after that failure: 0 leftover processes, profile deleted | pass | pass |
| Bounded failure with a non-Blockbench executable (8 s budget) | failed in ≈0.7 s, **but see §5.2** | failed in ≈10.7 s (8 s budget + cleanup), cleaned up |
| Runs alongside a concurrently running separate instance without disturbing it | pass (process set identical before/after) | pass (same) |

Commands: `bun run prove:integration-failure`, `bun run prove:isolation`, `bun run compare 5`.

### 4.2 Reproducibility and timing

Five sequential runs per route from a clean state (fresh profile each), `bun run compare 5`, all 10 passed with 0 leftover processes and the profile removed each time. Times are wall-clock on this machine, not a benchmark.

| Route | Launch/attach → editor ready | Plugin load | Reload | API op | Cleanup | Total per run |
|---|---|---|---|---|---|---|
| Electron | 2.96–3.43 s (median 3.18 s) | 29–149 ms | 102–128 ms | 242–370 ms | 2.48–2.76 s | 7.84–8.80 s (median 8.37 s) |
| CDP | 2.90–3.00 s (median 2.96 s) | 10–118 ms | 103–113 ms | 244–330 ms | 2.16–2.21 s | 7.43–7.54 s (median 7.50 s) |

"Cleanup" includes a fixed 500 ms settle delay and two PowerShell process queries in both routes; the difference between routes is small and not meaningful as a performance claim. The CDP numbers were tighter between runs.

### 4.3 Debug exposure (observed with `Get-NetTCPConnection`)

- **CDP route:** one TCP listener on `127.0.0.1:<dynamic>`, which was the requested remote-debugging port.
- **Electron route:** the launched command line was `Blockbench.exe "--inspect=0" "--remote-debugging-port=0" "--userData" <profile>` (Playwright adds the first two). Two loopback listeners (`127.0.0.1`, dynamic ports) existed: the Node inspector and the Chromium DevTools endpoint.
- In both routes the listeners disappeared with the process; after cleanup no owned process or listener remained.

## 5. Findings and limitations

### 5.1 Facts common to both routes

- Playwright 1.66's `_electron` and `chromium.connectOverCDP` both work under Bun 1.4.5 against the unmodified installed Blockbench 5.2.4; no patching, rebuild or extra Electron/Node was needed.
- `window.require` and a global `require` are **not** available in the page's main world, so `@electron/remote` is not reachable through `page.evaluate`. The profile path is observable through `Plugins.path` (`<userData>\plugins\`). Blockbench globals (`Blockbench`, `Plugins`, `BBPlugin`, `Formats`, `Cube`, `Project`, `ModelProject`, `BarItems`, `newProject`) are reachable.
- Loading with `Plugin#loadFromFile(..., false)` does **not** show the confirmation dialog, and it records the plugin (id and path) in the profile's persisted state (the id was found in the profile's Local Storage after exit). In a throwaway profile this is harmless; in the interactive development profile it persists across launches (see the workflow doc in [ENGINEERING](../ENGINEERING.md)).
- `Plugin#reload()` returns synchronously while loading asynchronously, so tests must poll for the post-reload state (the harness does with a timeout).
- `Plugin#uninstall()` runs `onunload` then `onuninstall` and removes registry entries; it does not delete the plugin file when the source is a local file.

### 5.2 Electron launcher specific

- **Observed:** when Playwright's launch fails (for example, the executable exits immediately), it emits additional unhandled rejections. Under `bun test` this ends the run immediately: the test's `finally` block and `process.on("exit")` handlers did not complete, so the temporary profile directory was left behind (no process was left). In a plain `bun run` script the same failure is catchable and cleanup completes (`process.on("unhandledRejection")` works there). The harness mitigates by sweeping stale profiles at the start of the next run. A permanent suite would need either this sweep, a supervising wrapper script, or running outside `bun test`.
- **Observed:** it grants main-process access (`app.evaluate`), which was used to confirm `userData` for the process.
- **Observed:** Playwright owns the process (`app.process().pid`, `app.close()`), and `app.close()` returned in ≈240 ms with no owned process left (observed in a separate probe), so cleanup in this route is graceful and the forced kill is only a fallback.
- **Observed:** Playwright documents the Electron API as experimental. **Inference:** future Playwright/Electron combinations may break it independently of Blockbench; the fuse/flags that permit `--inspect` in the packaged app are a Blockbench build property that happened to permit it in 5.2.4.
- **Observed:** exposes both a Node inspector and a DevTools endpoint on loopback for the lifetime of the process.

### 5.3 CDP specific

- **Observed:** `--remote-debugging-port=0` works on the packaged app and the chosen port is published in `<userData>\DevToolsActivePort`; this removes any port-allocation race. The `--remote-debugging-address=127.0.0.1` flag is passed defensively; the loopback-only binding was verified from the listener table rather than assumed (this investigation did not test the endpoint's behaviour without that flag).
- **Observed:** `connectOverCDP` returned the editor renderer as a normal page in the first browser context; the harness selects it by probing for `Blockbench` rather than by URL.
- **Observed:** all supervision is our code: spawn, discover the port, kill the tree. With an executable that exits immediately the route still waited for the whole startup budget because the harness waits for the port file rather than racing the child's exit (easily added, not added to keep the candidate minimal). Cleanup used forced tree termination; **a graceful quit was not exercised** in this route.
- **Observed:** no main-process access; only renderer-level observation.
- **Inference:** it relies on the stable `connectOverCDP` API and the Chromium switch, which are less likely to change than Playwright's experimental Electron API, but exposes a debugger endpoint that any local process can attach to for as long as the editor runs.

### 5.4 Maintenance and dependency cost (observed code size)

Only `playwright-core` is required (no browser download). Route-specific test code is 84 lines (Electron) and 123 lines (CDP); shared helpers are 230 lines and the shared scenarios 215 lines, so the CDP route needs roughly 40 more lines of harness for supervision.

## 6. Inferences and recommendation (not binding)

Both routes met every Phase A scenario, repeated reliably, isolated the profile, propagated failures and cleaned up processes and profiles. Neither route was eliminated by the evidence, so the choice rests on trade-offs:

- **Electron launch** gives a smaller harness, Playwright-owned lifecycle (graceful close, pid), and main-process visibility, at the cost of depending on an experimental API and of the observed launch-failure behaviour under `bun test` (leaked empty profile; mitigable). It always opens both a Node inspector and a CDP port on loopback.
- **CDP** uses the stable attach API and a single loopback port, but we own process supervision (early-exit detection, kill, port discovery) and cleanup is a forced termination; there is no main-process access.

**Recommendation:** the Electron launcher for the permanent suite, with the launch-failure sweep (or a small supervising script) carried over, and the CDP code retained until the owner/planner has reviewed the comparison as a documented fallback if the experimental API regresses. Rationale: less bespoke lifecycle code and graceful shutdown, with failure modes that were all observable and mitigable in this investigation. If the owner weighs API stability and a single debug port more than harness size, CDP is an equally functional choice. Only a real-host check of any future Blockbench or Playwright upgrade can change the evidence.

## 7. Type/host divergence (relevant to either route)

`blockbench-types` 5.2.1 versus host 5.2.4: compile-time friction seen while writing the fixture and scenarios: `Blockbench.isApp` is not on the `Blockbench` type (a global `isApp` exists), `Formats.free` is typed possibly `undefined`, and `Blockbench.dispatchEvent("update_selection", …)` requires an explicit `void` argument. None blocked work, but this supports the milestone requirement that a successful compile is not evidence of host compatibility; only the real-host runs above establish that.

## 8. Not tested

- Driving the *Plugins → Load Plugin from File* dialog through the GUI (the equivalent API path was tested). The first-load confirmation dialog (`first = true`) is therefore not exercised.
- Graceful editor quit through the CDP route (shown in Phase B: the CDP `Browser.close` command exits the editor cleanly); hung-process (non-exiting wrong executable) behaviour; behaviour with an unsaved project at quit.
- Other Blockbench versions, ARM64, other Playwright versions, concurrent test runs (the harness is sequential by design).
- Plugin unload via `onunload` on app shutdown.

## 9. Reproduction summary (at commit `0496937` only)

```powershell
bun install --frozen-lockfile
bun run build
bun run integration:electron
bun run integration:cdp
bun run compare 5
bun run prove:integration-failure
bun run prove:isolation
```
