/**
 * Bootstrap of one owned editor over its verified loopback debug endpoint: attach, check that the
 * renderer belongs to the disposable profile, load a plugin and start the product bridge. CDP is
 * used only for this bootstrap, identity checks and shutdown; asset operations go through the
 * authenticated native bridge.
 */
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join, win32 } from "node:path";
import type { Browser, Page } from "playwright-core";
import { PRODUCT_VERSION } from "../bridge/version";
import { BridgeClient } from "../bridge-client/client";
import {
  awaitDebugEndpoint,
  type Host,
  ownedNow,
  STARTUP_TIMEOUT_MS,
  supervise,
  waitFor,
} from "./host";
import { snapshotListeners, withDeadline } from "./process";

export const PRODUCT_ID = "ai_sprite_asset_bench";
export const HOST_ARGS = [
  "--remote-debugging-port=0",
  "--remote-debugging-address=127.0.0.1",
];
const PLUGIN_TIMEOUT_MS = 10_000;

/**
 * Pre-grant the product plugin's scoped permissions in a disposable profile (read once at editor
 * startup): loopback `net` for the bridge and `fs` for exactly the listed directories.
 */
export async function grantPluginPermissions(
  profile: string,
  directories: readonly string[],
): Promise<void> {
  await writeFile(
    join(profile, "plugin_permissions.json"),
    JSON.stringify({
      [PRODUCT_ID]: {
        allowed: {
          net: true,
          ...(directories.length ? { fs: { directories } } : {}),
        },
      },
    }),
  );
}

export interface Attached {
  readonly browser: Browser;
  readonly page: Page;
}

/** Attach to the owned host and find the actual editor renderer (not a blank Chromium page). */
export async function attachEditor(host: Host): Promise<Attached> {
  const port = await awaitDebugEndpoint(host);
  // loaded only when a host is actually used
  const { chromium } = await import("playwright-core");
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
    timeout: STARTUP_TIMEOUT_MS,
  });
  host.release = () => browser.close();
  host.graceful = async () => {
    const session = await browser.newBrowserCDPSession();
    await session.send("Browser.close");
  };
  const page = await waitFor<Page>(
    "editor renderer page",
    async () => {
      for (const ctx of browser.contexts()) {
        for (const p of ctx.pages()) {
          const isEditor = await p
            .evaluate(() => typeof Blockbench !== "undefined")
            .catch(() => false);
          if (isEditor) return p;
        }
      }
      return undefined;
    },
    STARTUP_TIMEOUT_MS,
  );
  return { browser, page };
}

export interface HostIdentity {
  version: string;
  isApp: boolean;
  pluginsPath: string;
  userAgent: string;
}

/** Wait until the actual editor is ready; return its identity. */
export async function awaitEditor(
  page: Page,
  timeoutMs: number,
): Promise<HostIdentity> {
  await waitFor(
    "Blockbench editor globals",
    () =>
      page.evaluate(
        () =>
          typeof Blockbench !== "undefined" &&
          typeof Plugins !== "undefined" &&
          typeof Formats !== "undefined" &&
          Boolean(
            document.querySelector(
              "#start_screen, #main_toolbar, #work_screen, .tab",
            ),
          ),
      ),
    timeoutMs,
  );
  return await page.evaluate(() => ({
    version: Blockbench.version,
    isApp: isApp,
    pluginsPath: Plugins.path,
    userAgent: navigator.userAgent,
  }));
}

/** Whether `path` lies inside `root`, compared by whole path components. */
export function isWithin(path: string, root: string): boolean {
  const rel = win32.relative(
    win32.resolve(root).toLowerCase(),
    win32.resolve(path).toLowerCase(),
  );
  return (
    rel !== "" &&
    rel !== ".." &&
    !rel.startsWith("..\\") &&
    !win32.isAbsolute(rel)
  );
}

/** The editor must be the desktop application running inside exactly this disposable profile. */
export async function verifyOwnedEditor(
  page: Page,
  profile: string,
): Promise<HostIdentity> {
  const identity = await supervise(
    "editor isolation check",
    STARTUP_TIMEOUT_MS,
    () => awaitEditor(page, STARTUP_TIMEOUT_MS),
  );
  if (!identity.isApp || !isWithin(identity.pluginsPath, profile))
    throw new Error(
      `the attached editor does not use the owned disposable profile (plugins path '${identity.pluginsPath}', profile '${profile}')`,
    );
  return identity;
}

/** Load the product plugin bundle through the editor's own plugin mechanism. */
export async function loadProductPlugin(
  page: Page,
  bundlePath: string,
): Promise<void> {
  await page.evaluate(async (path) => {
    const plugin = new BBPlugin();
    await plugin.loadFromFile({ path, name: path, content: "" }, false);
  }, bundlePath);
  await waitFor(
    "product plugin API",
    () =>
      page.evaluate(() =>
        Boolean(
          (globalThis as { AiSpriteAssetBench?: unknown }).AiSpriteAssetBench,
        ),
      ),
    PLUGIN_TIMEOUT_MS,
  );
}

type PageBridge = {
  bridge: {
    start(o: { port: number; token: string }): Promise<{ port: number }>;
    stop(): Promise<void>;
  };
};

/**
 * Start the plugin's bridge on an ephemeral loopback port with a fresh secret, verify that the
 * listener belongs to the owned tree and connect to it. The secret never leaves this process
 * except into that editor.
 */
export async function connectOwnedBridge(
  host: Host,
  page: Page,
): Promise<BridgeClient> {
  const token = randomBytes(32).toString("hex");
  const { port } = await supervise("bridge start", STARTUP_TIMEOUT_MS, () =>
    page.evaluate(
      async (t) =>
        await (
          globalThis as unknown as { AiSpriteAssetBench: PageBridge }
        ).AiSpriteAssetBench.bridge.start({ port: 0, token: t }),
      token,
    ),
  );
  host.ports = [...(host.ports ?? []), port];
  const owned = new Set((await ownedNow(host)).map((p) => p.pid));
  const listeners = (await snapshotListeners()).filter((l) => l.port === port);
  if (
    listeners.length === 0 ||
    listeners.some((l) => l.address !== "127.0.0.1" || !owned.has(l.pid))
  )
    throw new Error(
      `the bridge listener on port ${port} is not a loopback listener of the owned host`,
    );
  const client = new BridgeClient(
    { host: "127.0.0.1", port, token },
    { clientName: "asset-cli-owned", connectTimeoutMs: 10_000 },
  );
  const hello = await client.open();
  if (hello.plugin.version !== PRODUCT_VERSION) {
    client.close();
    throw new Error(
      `the loaded plugin is version ${hello.plugin.version}, not ${PRODUCT_VERSION} of this checkout`,
    );
  }
  return client;
}

/** Best-effort bounded stop of the bridge before the host is shut down. */
export async function stopOwnedBridge(page: Page): Promise<void> {
  await withDeadline(
    () =>
      page.evaluate(
        async () =>
          await (
            globalThis as unknown as { AiSpriteAssetBench: PageBridge }
          ).AiSpriteAssetBench.bridge.stop(),
      ),
    5_000,
    "bridge stop",
  ).catch(() => {});
}
