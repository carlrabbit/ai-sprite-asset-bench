/**
 * Bootstrap of one owned editor over its verified loopback debug endpoint: attach, check that the
 * renderer belongs to the disposable profile and load a plugin. CDP is also the control route of
 * the product's operations; their data is exchanged in files.
 */
import { writeFile } from "node:fs/promises";
import { join, win32 } from "node:path";
import type { Browser, Page } from "playwright-core";
import { PRODUCT_VERSION } from "../product";
import {
  awaitDebugEndpoint,
  type Host,
  STARTUP_TIMEOUT_MS,
  supervise,
  waitFor,
} from "./host";

export const PRODUCT_ID = "ai_sprite_asset_bench";
export const HOST_ARGS = [
  "--remote-debugging-port=0",
  "--remote-debugging-address=127.0.0.1",
];
const PLUGIN_TIMEOUT_MS = 10_000;

/**
 * Pre-grant the product plugin's scoped permission in a disposable profile (read once at editor
 * startup): `fs` for exactly the listed directories.
 */
export async function grantPluginPermissions(
  profile: string,
  directories: readonly string[],
): Promise<void> {
  await writeFile(
    join(profile, "plugin_permissions.json"),
    JSON.stringify({
      [PRODUCT_ID]: {
        allowed: directories.length ? { fs: { directories } } : {},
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
  const version = await page.evaluate(
    () =>
      (globalThis as unknown as { AiSpriteAssetBench: { version: string } })
        .AiSpriteAssetBench.version,
  );
  if (version !== PRODUCT_VERSION)
    throw new Error(
      `the loaded plugin is version ${version}, not ${PRODUCT_VERSION} of this checkout`,
    );
}

/** Settles with a reason if the editor's page, connection or process goes away. */
export function editorLost(
  host: Host,
  { browser, page }: Attached,
): Promise<string> {
  return new Promise((resolve) => {
    page.once("crash", () => resolve("the editor page crashed"));
    page.once("close", () => resolve("the editor page closed"));
    browser.once("disconnected", () =>
      resolve("the connection to the editor was lost"),
    );
    void host.child.exited.then(() => resolve("the editor process exited"));
  });
}
