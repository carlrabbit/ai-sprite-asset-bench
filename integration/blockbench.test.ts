/**
 * Permanent real-host integration suite: the installed Blockbench Desktop is started as an
 * owned child process with a loopback Chromium debugging endpoint and a fresh disposable
 * profile, and driven through Playwright Core `chromium.connectOverCDP`.
 * Run: bun run test:integration (builds the fixture first).
 */
import { test } from "bun:test";
import { type Browser, chromium, type Page } from "playwright-core";
import {
  awaitDebugEndpoint,
  combineFailures,
  FORCE_TIMEOUT_MS,
  findBlockbenchExecutable,
  GRACEFUL_TIMEOUT_MS,
  launchHost,
  STARTUP_TIMEOUT_MS,
  stopHost,
  waitFor,
} from "./host";
import { runScenarios } from "./scenarios";

test(
  "real Blockbench host: plugin lifecycle over CDP",
  async () => {
    const host = await launchHost(findBlockbenchExecutable(), "cdp", [
      "--remote-debugging-port=0",
      "--remote-debugging-address=127.0.0.1",
    ]);
    let browser: Browser | undefined;
    let failed = false;
    let error: unknown;
    try {
      const port = await awaitDebugEndpoint(host);
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
        timeout: STARTUP_TIMEOUT_MS,
      });
      const b = browser;
      // Discover the actual editor renderer, not merely a blank Chromium page.
      const page: Page = await waitFor(
        "editor renderer page",
        async () => {
          for (const ctx of b.contexts()) {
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
      const identity = await runScenarios(page, {
        expectedProfile: host.profile,
        // Test hook for the failure-propagation probe (scripts/prove-integration-failure.ts).
        injectFailure: process.env.M0001_INJECT_FAILURE === "1",
      });
      console.log(
        `host: Blockbench ${identity.version}; userAgent ${identity.userAgent}`,
      );
    } catch (e) {
      failed = true;
      error = e;
    }
    const stop = await stopHost(host, async () => {
      const session = await browser?.newBrowserCDPSession();
      await session?.send("Browser.close");
    });
    console.log(
      `shutdown: ${stop.mode} in ${Math.round(stop.elapsedMs)} ms; cleanup failures: ${stop.failures.length}`,
    );
    await Promise.race([browser?.close(), Bun.sleep(1_000)]).catch(() => {});
    const result = combineFailures({ failed, error }, stop.failures);
    if (result) throw result;
  },
  STARTUP_TIMEOUT_MS * 2 + GRACEFUL_TIMEOUT_MS + FORCE_TIMEOUT_MS + 30_000,
);
