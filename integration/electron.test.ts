/**
 * Candidate 1: Playwright Electron launch (`_electron.launch`) of the installed Blockbench.
 * Run: bun run integration:electron
 */

import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { _electron } from "playwright-core";
import {
  findBlockbenchExecutable,
  killTree,
  listListeners,
  listOwnedProcesses,
  makeTempProfile,
  type RunRecord,
  removeProfile,
  STARTUP_TIMEOUT_MS,
  stopwatch,
  writeRecord,
} from "./common";
import { runScenarios } from "./scenarios";

test("electron route: shared host scenarios", async () => {
  const sw = stopwatch();
  const timings: Record<string, number> = {};
  const exe = findBlockbenchExecutable();
  const profile = await makeTempProfile("electron");
  const record: RunRecord = {
    route: "electron",
    ok: false,
    timings,
    totalMs: 0,
    listeners: [],
    cleanup: { leftoverProcesses: -1, profileRemoved: false },
  };
  let app: Awaited<ReturnType<typeof _electron.launch>> | undefined;
  let pid: number | undefined;
  try {
    app = await _electron.launch({
      executablePath: exe,
      args: ["--userData", profile],
      timeout: STARTUP_TIMEOUT_MS,
    });
    pid = app.process().pid;
    const page = await app.firstWindow({ timeout: STARTUP_TIMEOUT_MS });
    sw.mark("launchAndWindow");
    timings.launchAndWindow = sw.marks.launchAndWindow ?? 0;
    const result = await runScenarios(page, {
      expectedProfile: profile,
      injectFailure: process.env.M0001_INJECT_FAILURE === "1",
      timings,
    });
    record.host = result.host;
    record.listeners = await listListeners(
      (await listOwnedProcesses(profile)).map((p) => p.pid),
    );
    const mainUserData = await app.evaluate(({ app: a }) =>
      a.getPath("userData"),
    );
    expect(mainUserData.toLowerCase()).toBe(profile.toLowerCase());
    record.ok = true;
  } catch (error) {
    record.error = String(error);
    throw error;
  } finally {
    const t = performance.now();
    try {
      if (app) await Promise.race([app.close(), Bun.sleep(10_000)]);
    } catch {}
    if (pid) await killTree(pid);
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
