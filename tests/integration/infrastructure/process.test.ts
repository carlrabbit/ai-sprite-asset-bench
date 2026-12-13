import { describe, expect, test } from "bun:test";
import {
  runPowerShell,
  shell,
  snapshotListeners,
  snapshotProcesses,
} from "../../../integration/process";

describe("inspection failures are errors, not empty results", () => {
  test("a failing PowerShell command rejects with its exit code and stderr", async () => {
    await expect(runPowerShell("throw 'boom'")).rejects.toThrow(
      /exit 1.*boom/s,
    );
    await expect(runPowerShell("exit 3")).rejects.toThrow(/exit 3/);
  });
  test("a stalled inspection is bounded, killed and reaped", async () => {
    const marker = `m0001-stall-${crypto.randomUUID()}`;
    const t0 = performance.now();
    await expect(
      runPowerShell(`# ${marker}\nStart-Sleep -Seconds 30`, 500),
    ).rejects.toThrow(/timed out after 500 ms \(killed and reaped\)/);
    expect(performance.now() - t0).toBeLessThan(8_000);
    const still = (await snapshotProcesses()).filter((p) =>
      p.commandLine.includes(marker),
    );
    expect(still).toEqual([]);
  }, 30_000);
  test("an unavailable shell is an error, not an empty result", async () => {
    const saved = shell.command;
    shell.command = () => ["C:\\nope\\powershell.exe"];
    try {
      await expect(snapshotProcesses()).rejects.toThrow();
      await expect(snapshotListeners()).rejects.toThrow();
    } finally {
      shell.command = saved;
    }
  });
  test("the real listener inspection runs and returns well-formed rows", async () => {
    for (const r of await snapshotListeners())
      expect(typeof r.port).toBe("number");
  });
});
