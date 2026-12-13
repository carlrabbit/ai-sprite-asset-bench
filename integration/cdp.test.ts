/**
 * Candidate 2: installed Blockbench as an owned child process with a loopback Chromium
 * remote-debugging endpoint, attached with Playwright `chromium.connectOverCDP`.
 * Run: bun run integration:cdp
 */

import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright-core";
import {
  findBlockbenchExecutable,
  killTree,
  listListeners,
  listOwnedProcesses,
  makeTempProfile,
  parseDevToolsActivePort,
  type RunRecord,
  removeProfile,
  STARTUP_TIMEOUT_MS,
  stopwatch,
  waitFor,
  writeRecord,
} from "./common";
import { runScenarios } from "./scenarios";

test("cdp route: shared host scenarios", async () => {
  const sw = stopwatch();
  const timings: Record<string, number> = {};
  const exe = findBlockbenchExecutable();
  const profile = await makeTempProfile("cdp");
  const record: RunRecord = {
    route: "cdp",
    ok: false,
    timings,
    totalMs: 0,
    listeners: [],
    cleanup: { leftoverProcesses: -1, profileRemoved: false },
  };
  let browser: Browser | undefined;
  let child: ReturnType<typeof Bun.spawn> | undefined;
  try {
    // Port 0 lets Chromium pick a free port and publish it in <userData>/DevToolsActivePort.
    // Flags last so Blockbench's open-file argv heuristic never sees a path.
    child = Bun.spawn(
      [
        exe,
        "--userData",
        profile,
        "--remote-debugging-port=0",
        "--remote-debugging-address=127.0.0.1",
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
    const portFile = join(profile, "DevToolsActivePort");
    const port = await waitFor(
      "DevToolsActivePort",
      async () =>
        existsSync(portFile)
          ? parseDevToolsActivePort(await Bun.file(portFile).text())
          : undefined,
      STARTUP_TIMEOUT_MS,
    );
    sw.mark("spawnToPortFile");
    timings.spawnToPortFile = sw.marks.spawnToPortFile ?? 0;
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
      timeout: STARTUP_TIMEOUT_MS,
    });
    const page: Page = await waitFor(
      "editor renderer page",
      async () => {
        for (const ctx of browser?.contexts() ?? []) {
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
    sw.mark("attach");
    timings.attach = sw.marks.attach ?? 0;
    const result = await runScenarios(page, {
      expectedProfile: profile,
      injectFailure: process.env.M0001_INJECT_FAILURE === "1",
      timings,
    });
    record.host = result.host;
    record.listeners = await listListeners(
      (await listOwnedProcesses(profile)).map((p) => p.pid),
    );
    const loopbackOnly = record.listeners.every(
      (l) => l.address === "127.0.0.1" || l.address === "::1",
    );
    expect(loopbackOnly).toBe(true);
    expect(record.listeners.some((l) => l.port === port)).toBe(true);
    record.ok = true;
  } catch (error) {
    record.error = String(error);
    throw error;
  } finally {
    const t = performance.now();
    try {
      if (browser) await Promise.race([browser.close(), Bun.sleep(5_000)]);
    } catch {}
    if (child) await killTree(child.pid);
    await Bun.sleep(500);
    let leftover = await listOwnedProcesses(profile);
    for (const p of leftover) await killTree(p.pid);
    leftover = await listOwnedProcesses(profile);
    await removeProfile(profile);
    timings.cleanup = performance.now() - t;
    record.cleanup = {
      leftoverProcesses: leftover.length,
      profileRemoved: !existsSync(profile),
    };
    record.totalMs = sw.total();
    await writeRecord(record);
  }
}, 120_000);
