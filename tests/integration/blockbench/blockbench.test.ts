/**
 * Permanent real-host integration suite: the installed Blockbench Desktop is started as an
 * owned child process with a loopback Chromium debugging endpoint and a fresh disposable
 * profile, and driven through Playwright Core `chromium.connectOverCDP`.
 * Run: bun run test:integration (builds the fixture first).
 */
import { test } from "bun:test";
import { chromium, type Page } from "playwright-core";
import {
  awaitDebugEndpoint,
  findBlockbenchExecutable,
  STARTUP_TIMEOUT_MS,
  TEST_TIMEOUT_MS,
  waitFor,
  withHost,
} from "../../../integration/host";
import { runScenarios } from "../../../integration/scenarios";

test(
  "real Blockbench host: plugin lifecycle over CDP",
  async () => {
    const { value: identity, stop } = await withHost(
      {
        exe: findBlockbenchExecutable(),
        label: "cdp",
        args: [
          "--remote-debugging-port=0",
          "--remote-debugging-address=127.0.0.1",
        ],
      },
      async (host) => {
        const port = await awaitDebugEndpoint(host);
        const browser = await chromium.connectOverCDP(
          `http://127.0.0.1:${port}`,
          { timeout: STARTUP_TIMEOUT_MS },
        );
        host.release = () => browser.close();
        host.graceful = async () => {
          const session = await browser.newBrowserCDPSession();
          await session.send("Browser.close");
        };
        // Discover the actual editor renderer, not merely a blank Chromium page.
        const page: Page = await waitFor(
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
        return await runScenarios(page, {
          expectedProfile: host.profile,
          // Test hook for the failure-propagation probe (scripts/prove-integration-failure.ts).
          injectFailure: process.env.M0001_INJECT_FAILURE === "1",
        });
      },
    );
    console.log(
      `host: Blockbench ${identity.version}; userAgent ${identity.userAgent}`,
    );
    console.log(
      `shutdown: ${stop.mode} in ${Math.round(stop.elapsedMs)} ms; cleanup failures: ${stop.failures.length}`,
    );
  },
  TEST_TIMEOUT_MS,
);
