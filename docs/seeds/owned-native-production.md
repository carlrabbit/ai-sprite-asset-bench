# Owned native production — technical seed

Use only with a milestone that explicitly authorizes a disposable host, narrow loopback/filesystem permissions and the intended artifact destination. This is a temporary orchestration recipe for the existing direct CLI, not a maintained product launcher, new test group or an alternate model pipeline. The current [real host setup](../../tests/integration/blockbench/blockbench.test.ts), [host lifecycle](../../integration/host.ts), [CLI scenarios](../../integration/groups/authoring.ts) and [bridge helpers](../../integration/groups/mcp.ts) are the executable precedents. This adapted generic seed is source-reviewed, not independently executed; adapt incidental technical details to the actual authorized environment.

From the repository root, restore locked dependencies if missing and build the matching plugin once (`bun run build`). First resolve the chosen TypeScript model and profile with the CLI. Set the following environment variables to task-approved values: ASSET_WORKSPACE (repository-relative folder), ASSET_SPEC (repository-relative .ts path optionally #export), ASSET_PROFILE_SOURCE (repository-relative .ts profile module within workspace), ASSET_PROFILE (unique key or qualified profile ID), ASSET_NAME. The generated package and optional preview are retained in a fresh ignored .tmp child; authorize that destination in the milestone. If an already authorized dedicated matching bridge exists, use the ordinary CLI directly instead. Never discover/attach to a normal user instance.

Save the following as an untracked .tmp/owned-production.test.ts and run with Bun's test runner (the reused helpers import bun:test). If discovery skips ignored tests, put the temporary file under tests/ with the same relative imports and remove it afterward. The runner must not preempt owned cleanup with a fixed aggregate deadline. Use a suitably supervised shell session; cancel a genuinely hung operation, do not impose an arbitrary production-duration quota or blindly retry a mutating command.

```ts
import { test } from "bun:test";
import { randomBytes } from "node:crypto";
import { cp, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium, type Page } from "playwright-core";
import { makeContext } from "../integration/context";
import { startBridge, stopBridge } from "../integration/groups/mcp";
import {
  ROOT, TMP_ROOT, STARTUP_TIMEOUT_MS, findBlockbenchExecutable,
  withHost, awaitDebugEndpoint, waitFor, supervise,
} from "../integration/host";
import { assertEditorIsolation } from "../integration/scenarios";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error("Missing " + name);
  return value;
}

test("publish selected physical model on an owned host", async () => {
  const workspace = resolve(ROOT, required("ASSET_WORKSPACE"));
  const spec = required("ASSET_SPEC"); // relative to repository root, optional #export
  const hash = spec.indexOf("#");
  const source = hash < 0 ? resolve(ROOT, spec)
    : resolve(ROOT, spec.slice(0, hash)) + spec.slice(hash);
  const profileSource = resolve(ROOT, required("ASSET_PROFILE_SOURCE"));
  const profile = required("ASSET_PROFILE");
  const name = required("ASSET_NAME");
  const token = randomBytes(24).toString("hex");
  const key = "production-" + randomBytes(8).toString("hex");
  await mkdir(TMP_ROOT, { recursive: true });
  const retained = await mkdtemp(join(TMP_ROOT, "production-package-"));

  const { stop } = await withHost({
    exe: findBlockbenchExecutable(),
    label: "cdp", // existing owned-profile cleanup guard
    args: ["--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1"],
    prepare: async (ownedProfile) => {
      const artifacts = join(ownedProfile, "m0003-artifacts");
      await mkdir(artifacts, { recursive: true });
      await writeFile(join(ownedProfile, "plugin_permissions.json"),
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
    await supervise("editor isolation", STARTUP_TIMEOUT_MS,
      () => assertEditorIsolation(page, { expectedProfile: host.profile }));
    const ctx = await supervise("host context", STARTUP_TIMEOUT_MS,
      () => makeContext(page, host.profile));
    await supervise("plugin load", STARTUP_TIMEOUT_MS, () => ctx.ensureProduct());
    const bridgePort = await supervise("bridge start", STARTUP_TIMEOUT_MS,
      () => startBridge(ctx, token, 0));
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
        child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
      ]);
      if (code !== 0)
        throw new Error((args[0] + " failed: " + stdout + "\n" + stderr)
          .replaceAll(token, "[redacted]"));
      const result = JSON.parse(stdout);
      if (!result.ok) throw new Error(args[0] + " returned unsuccessful result");
      console.log(args[0] + " ok");
      return result;
    };

    const output = join(ctx.artifactDir, "package");
    // Any failure propagates through withHost; do not send another mutating request
    // to a session whose last operation may still be running.
    await run("realize", "--workspace", workspace, "--spec", source,
      "--name", name, "--profile-source", profileSource, "--key", key);
    // Optional targeted preview; use the actual CLI, not a screenshot.
    if (process.env.ASSET_PREVIEW === "1") {
      const image = join(ctx.artifactDir, "preview.png");
      await run("preview", "--key", key, "--mode", "profile",
        "--profile", profile, "--out", image);
      await cp(image, join(retained, "preview.png"), { errorOnExist: true, force: false });
    }
    await run("produce", "--key", key, "--profile", profile, "--out", output);
    // The owned profile is deleted during shutdown; retain only intended artifacts.
    await cp(output, join(retained, "package"),
      { recursive: true, force: false, errorOnExist: true });
    await run("release", "--key", key);
    await supervise("bridge stop", STARTUP_TIMEOUT_MS, () => stopBridge(ctx));
  });
  console.log("Retained package:", join(retained, "package"));
  console.log("Owned shutdown:", stop.mode, "cleanup failures:", stop.failures.length);
}, Number.POSITIVE_INFINITY);
```

PowerShell example (substitute the assigned actual paths; these names illustrate a future FRESH handoff, not existing assets):

```powershell
$env:ASSET_WORKSPACE = "productions/fresh"
$env:ASSET_SPEC = "productions/fresh/implementer-only/model.ts"
$env:ASSET_PROFILE_SOURCE = "productions/fresh/profiles/fresh.ts"
$env:ASSET_PROFILE = "workspace/profiles/fresh.ts#fresh_game"
$env:ASSET_NAME = "fresh"
bun test ./.tmp/owned-production.test.ts
```

For a named exported model, append #export to ASSET_SPEC. Keep selected sources within the authorized workspace and library. Add other authorized profile sources or targeted commands as needed; use the CLI's actual exit/result checks. The bridge's historical MCP naming is not the MCP protocol. Only loopback CDP startup, plugin lifecycle and shutdown are used; no screenshots, GUI manipulation or native modeling.

On success release the project and stop the bridge explicitly; on any failure propagate to owned host teardown instead of issuing another mutation (including a possibly unsafe release). The host helper supervises startup and verifies cleanup; the temporary runner uses no fixed aggregate deadline. The CLI's existing waiting/cancellation semantics apply; if a subprocess is genuinely hung, arrange a task-local cancellation/termination of that owned subprocess and unwind through withHost rather than killing unrelated processes or abandoning the profile. Do not issue release or retry on a host still executing an uncertain mutating request; let owned-host cleanup terminate that session. Never print tokens, copy profile contents, broaden permissions or use a normal user profile. Report actual package files/manifest, warnings, failures and cleanup; retain partial evidence only as partial, not successful publication. Remove the temporary orchestration source after use.
