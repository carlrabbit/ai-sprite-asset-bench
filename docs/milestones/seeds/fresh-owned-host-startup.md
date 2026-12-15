# FRESH — Authorized non-interactive Blockbench host startup

**Scope:** execution setup for FRESH asset production (M0009 and M0010), based solely on accepted M0008 framework revision `134988a788215febf5c835c2ab1ce75ae393825d`. This is a technical seed and explicit milestone-scoped authorization, not a new product command or an asset authoring pipeline. Each production branch uses only its own sources, keys and output; no sharing of modeling results is implied.

## Authorization and preferred route

Do not depend on a pre-running interactive development instance or owner-supplied bridge environment. The modeling agent is authorized to build the matching repository plugin, launch the already-installed Blockbench Desktop in a **fresh owned disposable profile under this checkout's ignored .tmp**, initialize the plugin/bridge through the existing programmatic host lifecycle, and write the necessary narrow plugin permission file **only in that new profile** before startup. Use local loopback CDP solely for host initialization/identity/cleanup and existing plugin lifecycle API calls. The actual model resolution, realization, preview, publication and release use the existing direct authoring CLI. No MCP server/SDK client calls, screenshots, GUI automation, viewport-driven modeling, computer use, arbitrary editing of native model internals, normal user profile access, persistent development-profile changes, global settings or new installations. Do not request one-time interactive setup merely because the endpoint env variables are absent: create your own ephemeral endpoint. The bridge action's historical MCP naming is not the MCP protocol; the existing authenticated TCP bridge is precisely the supported non-MCP CLI boundary.

An already available authorized matching dedicated bridge may be reused if its identity, ownership, permissions and endpoint are actually known; otherwise prefer the disposable route below. Never discover/attach to or stop an unrelated normal editor. Do not read another agent's profile, env or token.

## Concrete startup seed (existing M0008 code)

Relevant files:
- `tests/integration/blockbench/blockbench.test.ts`: working owned launch, profile permission file, CDP attachment, verified editor identity, shutdown callbacks.
- `integration/host.ts`: `findBlockbenchExecutable`, `withHost`, `awaitDebugEndpoint`, `waitFor`, `ROOT`, `TMP_ROOT`. Use label **cdp**: the existing cleanup guard accepts `cdp-*` or `standin-*` under `.tmp/`; do not invent a profile label.
- `integration/scenarios.ts`: `assertEditorIsolation`.
- `integration/context.ts`: `makeContext`, `ctx.ensureProduct()` loads `dist/ai_sprite_asset_bench.js` from the checkout via the native plugin API.
- `integration/groups/mcp.ts`: `startBridge(ctx, token, 0)` and `stopBridge(ctx)` call the plugin's direct bridge lifecycle; using these two helpers does not start MCP.
- `integration/groups/authoring.ts`: actual CLI subprocess examples, including production-local sources and qualified profiles.

These were demonstrated by the accepted real-host tests. The generic production host wrapper below is a recommended composition of these existing helpers, not an already-executed new test. Adapt small technical details if the actual local environment requires it. No framework implementation changes are authorized by this seed.

From the repository root, restore locked dependencies if missing and build once (`bun run build`). Create an **untracked disposable** file `.tmp/fresh-owned-host.test.ts` with the following code (the helpers import `bun:test`, so run it with Bun's test runner, not plain `bun run`). Set `FRESH_VARIANT` for the assigned production only. Use a sufficiently long shell tool timeout. The long run budget accommodates real production; it is not a benchmark target. If explicit Bun test discovery does not select the ignored file, put the temporary test at `tests/fresh-owned-host.test.ts` instead (same relative imports), run that file explicitly, and remove it afterward. Do not add a maintained test group, script or new package dependency. The wrapper is solely host orchestration around ordinary CLI commands.

```ts
import { test } from "bun:test";
import { randomBytes } from "node:crypto";
import { cp, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { makeContext } from "../integration/context";
import { startBridge, stopBridge } from "../integration/groups/mcp";
import {
  ROOT, TMP_ROOT, STARTUP_TIMEOUT_MS, findBlockbenchExecutable,
  withHost, awaitDebugEndpoint, waitFor,
} from "../integration/host";
import { assertEditorIsolation } from "../integration/scenarios";

test("publish assigned FRESH production on owned host", async () => {
  const variant = process.env.FRESH_VARIANT;
  if (variant !== "implementer-only" && variant !== "planner-implementer")
    throw new Error("Set FRESH_VARIANT to the assigned variant");
  const token = randomBytes(24).toString("hex");
  const key = "fresh-" + variant + "-" + randomBytes(6).toString("hex");
  const workspace = join(ROOT, "productions", "fresh");
  await mkdir(TMP_ROOT, { recursive: true });
  const retained = await mkdtemp(join(TMP_ROOT, "fresh-package-"));
  const retainedPackage = join(retained, "package");
  const { stop } = await withHost({
    exe: findBlockbenchExecutable(),
    label: "cdp",
    runBudgetMs: 1_200_000,
    args: ["--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1"],
    prepare: async (profile) => {
      // Exact permission shape used by the existing integration harness.
      // Only this fresh profile and this profile's artifact folder.
      const artifacts = join(profile, "m0003-artifacts");
      await mkdir(artifacts, { recursive: true });
      await writeFile(join(profile, "plugin_permissions.json"),
        JSON.stringify({
          ai_sprite_asset_bench: {
            allowed: { net: true, fs: { directories: [artifacts] } },
          },
        }));
    },
  }, async (host) => {
    const port = await awaitDebugEndpoint(host);
    const browser = await chromium.connectOverCDP(
      "http://127.0.0.1:" + port, { timeout: STARTUP_TIMEOUT_MS });
    host.release = () => browser.close();
    host.graceful = async () => {
      const session = await browser.newBrowserCDPSession();
      await session.send("Browser.close");
    };
    const page: Page = await waitFor("editor renderer page", async () => {
      for (const context of browser.contexts())
        for (const p of context.pages())
          if (await p.evaluate(() => typeof Blockbench !== "undefined")
              .catch(() => false)) return p;
      return undefined;
    }, STARTUP_TIMEOUT_MS);
    await assertEditorIsolation(page, { expectedProfile: host.profile });
    const ctx = await makeContext(page, host.profile);
    await ctx.ensureProduct();
    const bridgePort = await startBridge(ctx, token, 0);
    if (!Number.isInteger(bridgePort) || bridgePort <= 0)
      throw new Error("Owned bridge did not return a listening port");
    const run = async (...args: string[]) => {
      const child = Bun.spawn([process.execPath, join(ROOT, "scripts", "asset.ts"), ...args], {
        cwd: ROOT,
        env: {
          ...process.env,
          AI_SPRITE_BRIDGE_HOST: "127.0.0.1",
          AI_SPRITE_BRIDGE_PORT: String(bridgePort),
          AI_SPRITE_BRIDGE_TOKEN: token,
        },
        stdout: "pipe", stderr: "pipe",
      });
      const [code, stdout, stderr] = await Promise.all([
        child.exited, new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      if (code !== 0)
        throw new Error((args[0] + " failed: " + stdout + "\n" + stderr)
          .replaceAll(token, "[redacted]"));
      const result = JSON.parse(stdout);
      if (!result.ok) throw new Error(args[0] + " returned unsuccessful result");
      console.log(args[0] + " ok");
      return result;
    };
    let realized = false;
    const output = join(ctx.artifactDir, "fresh-package");
    try {
      await run("realize", "--workspace", workspace,
        "--spec", join(workspace, variant, "model.json"),
        "--name", "fresh",
        "--profile-source", join(workspace, "profiles", "fresh.voxel"),
        "--key", key);
      realized = true;
      // Optional ordinary CLI preview here, only if useful. No screenshots.
      await run("produce", "--key", key, "--profile",
        "workspace/profiles/fresh.voxel#fresh_game", "--out", output);
      // The host removes its disposable profile at shutdown. Preserve the
      // actual package in our unique ignored folder before leaving the callback.
      await cp(output, retainedPackage, {
        recursive: true, force: false, errorOnExist: true,
      });
    } finally {
      try { if (realized) await run("release", "--key", key); }
      finally { await stopBridge(ctx); }
    }
  });
  console.log("Retained package:", retainedPackage);
  console.log("Owned shutdown:", stop.mode, "cleanup failures:", stop.failures.length);
}, 1_300_000);
```

PowerShell example for the assigned variant (set only the appropriate name; no shared source or results):
```powershell
$env:FRESH_VARIANT = "implementer-only"
bun test ./.tmp/fresh-owned-host.test.ts
```
For M0010 use `planner-implementer`. If adapting the wrapper, preserve process ownership, scoped permission, explicit environment passed to each CLI subprocess, JSON result and exit checking, copy before teardown, and verified cleanup. Existing host ownership functions clean only the instance/profile they own. On a timeout/failure, avoid reissuing a mutating command blindly while the prior operation may still be working; terminate any still-running owned wrapper subprocess, use existing host cleanup and report any cleanup failure. No unrelated process sweep. Do not print credentials, copy profile contents, grant broader filesystem access or allow a fallback to the normal profile. A new unique output directory is required per produce call. The actual package remains ignored; retain only milestone review evidence and reproducible commands.

## Verification and economy

Use a routine early startup preflight in new production sessions (build, start isolated host, plugin/bridge readiness); where useful combine with a real small existing authoring or actual production request instead of a separate host launch. For an already authored store, combine startup and full publication in one owned launch. Reuse accepted M0008 integration evidence; do not run the entire integration group to get a bridge or rebuild/retest the framework per asset. Validate the actual produced package and roof-on/roof-off evidence as the applicable milestone specifies, from the copied package after shutdown. The native run must still succeed; an established setup route is not proof the full model fits resource/transport limits. If it exposes an actual missing framework capability or real host/tool/permission issue, give the concrete error and attempted authorized route; do not silently invent a substitute or call ordinary missing environment variables an external blocker. Only ask the owner if the authorized disposable startup path really cannot run (e.g. unavailable installed editor, denied OS process/loopback access), and identify the specific intervention needed.

Record this reproducible host route in the production README, along with real outputs, validation and cleanup outcome. Remove the disposable wrapper after use or keep it ignored locally; do not commit a new runner. A future general first-class production-host command may be planned separately, not implemented here.
