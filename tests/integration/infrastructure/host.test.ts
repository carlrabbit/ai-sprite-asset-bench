import { afterAll, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import {
  type Host,
  hasExited,
  identifyRoot,
  launchHost,
  stopHost,
  supervise,
  TMP_ROOT,
  withHost,
} from "../../../integration/host";
import {
  identify,
  shell,
  snapshotProcesses,
} from "../../../integration/process";

// Lifecycle checks against harmless stand-ins for the editor, so the real spawn, inspection,
// forced-termination, verification and profile-removal paths run without any Blockbench
// instance. A stand-in is `bun -e <script>`; Bun ignores the trailing `--userData <profile>`,
// which stays visible in its command line. Each script carries a unique marker so leftover
// stand-ins can be found by command line.
const WHOAMI = "C:\\Windows\\System32\\whoami.exe";
const sleeper = (marker: string) => [
  "-e",
  `setTimeout(() => {}, 60000); /* ${marker} */`,
];
const marker = () => `m0001-standin-${crypto.randomUUID()}`;
const alive = async (m: string) =>
  (await snapshotProcesses()).filter((p) => p.commandLine.includes(m));
const profiles = () =>
  existsSync(TMP_ROOT)
    ? readdirSync(TMP_ROOT).filter((n) => /^(cdp|standin)-/.test(n))
    : [];
const created: string[] = [];
const spawned: ReturnType<typeof Bun.spawn>[] = [];
afterAll(() => {
  for (const c of spawned) c.kill();
  for (const d of created) rmSync(d, { recursive: true, force: true });
});

async function sleepingHost(m: string) {
  const host = await launchHost(process.execPath, "cdp", [], sleeper(m));
  created.push(host.profile);
  await identifyRoot(host);
  return host;
}
async function exitedHost() {
  const host = await launchHost(WHOAMI, "cdp");
  created.push(host.profile);
  await host.child.exited;
  return host;
}

describe("stopHost", () => {
  test("force-terminates a verified owned process and removes only its profile", async () => {
    const m = marker();
    const host = await sleepingHost(m);
    expect(host.root).toBeDefined();
    const result = await stopHost(host);
    expect(result.failures).toEqual([]);
    expect(result.mode).toBe("forced");
    expect(existsSync(host.profile)).toBe(false);
    expect(await alive(m)).toEqual([]);
  }, 30_000);

  test("an already exited process is reported as such and its profile removed", async () => {
    const host = await exitedHost();
    const result = await stopHost(host);
    expect(result.failures).toEqual([]);
    expect(result.mode).toBe("already-exited");
    expect(existsSync(host.profile)).toBe(false);
  }, 30_000);

  test("a profile that cannot be removed is a cleanup failure", async () => {
    const host = await exitedHost();
    // A process whose working directory is the profile blocks deleting it on Windows.
    const blocker = Bun.spawn(
      ["C:\\Windows\\System32\\ping.exe", "-n", "30", "127.0.0.1"],
      { cwd: host.profile, stdout: "ignore" },
    );
    try {
      const result = await stopHost(host);
      expect(result.failures.join("\n")).toMatch(
        /profile (removal failed|still exists)/,
      );
    } finally {
      blocker.kill();
      await blocker.exited;
    }
  }, 30_000);

  test("a lingering debug listener is a cleanup failure", async () => {
    const host = await exitedHost();
    const server = Bun.listen({
      hostname: "127.0.0.1",
      port: 0,
      socket: { data() {} },
    });
    try {
      host.port = server.port;
      const result = await stopHost(host);
      expect(result.failures.join("\n")).toMatch(
        new RegExp(`debug port ${server.port} is still listening`),
      );
    } finally {
      server.stop(true);
    }
  }, 30_000);

  test("refuses to remove a directory that is not a disposable test profile", async () => {
    const host = await exitedHost();
    const safe = join(TMP_ROOT, "keep-me");
    mkdirSync(safe, { recursive: true });
    created.push(safe);
    const result = await stopHost({ ...host, profile: safe });
    expect(result.failures.join("\n")).toMatch(/refusing to remove/);
    expect(existsSync(safe)).toBe(true);
  }, 30_000);

  test("a graceful request that never resolves reaches the forced fallback within budget", async () => {
    const m = marker();
    const host = await sleepingHost(m);
    host.graceful = () => new Promise<void>(() => {});
    const t0 = performance.now();
    const result = await stopHost(host, { gracefulMs: 600, forceMs: 8_000 });
    expect(result.mode).toBe("forced");
    expect(result.failures).toEqual([]);
    expect(performance.now() - t0).toBeLessThan(600 + 15_000);
    expect(await alive(m)).toEqual([]);
  }, 40_000);

  test("a late graceful rejection after the budget causes no unhandled rejection", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (e: unknown) => unhandled.push(e);
    process.on("unhandledRejection", onUnhandled);
    try {
      const host = await sleepingHost(marker());
      host.graceful = () =>
        new Promise<void>((_, reject) =>
          setTimeout(() => reject(new Error("late graceful failure")), 1_500),
        );
      const result = await stopHost(host, { gracefulMs: 300, forceMs: 8_000 });
      expect(result.failures).toEqual([]);
      await Bun.sleep(2_000);
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  }, 40_000);

  test("a retained descendant identity is terminated; a reused identity and an unrelated process are not", async () => {
    const mHost = marker();
    const mOrphan = marker();
    const mReused = marker();
    const mUnrelated = marker();
    const host = await sleepingHost(mHost);
    const standIn = (m: string) => {
      const c = Bun.spawn([process.execPath, ...sleeper(m)], {
        stdout: "ignore",
        stderr: "ignore",
      });
      spawned.push(c);
      return c;
    };
    // Orphan: no profile argument and no live owned parent, known only from earlier verification.
    const orphan = standIn(mOrphan);
    const reused = standIn(mReused);
    const unrelated = standIn(mUnrelated);
    const orphanId = await identify(orphan.pid);
    expect(orphanId).toBeDefined();
    host.known.set("orphan", orphanId as { pid: number; created: string });
    // A recorded identity whose pid is alive but with a different creation time: a reused pid.
    host.known.set("reused", {
      pid: reused.pid,
      created: "2000-01-01T00:00:00.0000000Z",
    });
    const result = await stopHost(host);
    expect(result.failures).toEqual([]);
    expect(await alive(mHost)).toEqual([]);
    expect(await alive(mOrphan)).toEqual([]);
    expect(orphan.exitCode).not.toBeNull();
    expect(reused.exitCode).toBeNull();
    expect(unrelated.exitCode).toBeNull();
    expect((await alive(mReused)).length).toBeGreaterThan(0);
    expect((await alive(mUnrelated)).length).toBeGreaterThan(0);
  }, 40_000);
});

describe("withHost: exceptions after spawn still reach owned cleanup", () => {
  test("a failing root identity lookup preserves the original error and cleans up the stand-in", async () => {
    const m = marker();
    const before = new Set(profiles());
    let error: unknown;
    try {
      await withHost(
        {
          exe: process.execPath,
          label: "cdp",
          leadingArgs: sleeper(m),
          lookup: async () => {
            throw new Error("injected lookup failure");
          },
        },
        async () => "body must not run",
      );
    } catch (e) {
      error = e;
    }
    expect(String(error)).toMatch(/injected lookup failure/);
    expect(error).not.toBeInstanceOf(AggregateError); // cleanup succeeded, so only the original remains
    expect(await alive(m)).toEqual([]);
    expect(profiles().filter((p) => !before.has(p))).toEqual([]);
  }, 40_000);

  test("when inspection is unavailable the failure is explicit and the profile is retained", async () => {
    const m = marker();
    const before = new Set(profiles());
    const saved = shell.command;
    let error: unknown;
    try {
      await withHost(
        {
          exe: process.execPath,
          label: "cdp",
          leadingArgs: sleeper(m),
          lookup: async () => {
            shell.command = () => ["C:\\nope\\powershell.exe"];
            throw new Error("injected lookup failure");
          },
        },
        async () => "body must not run",
      );
    } catch (e) {
      error = e;
    } finally {
      shell.command = saved;
    }
    const retained = profiles().filter((p) => !before.has(p));
    for (const r of retained) created.push(join(TMP_ROOT, r));
    expect(error).toBeInstanceOf(AggregateError);
    const text = (error as AggregateError).errors.map(String).join("\n");
    expect(text).toMatch(/injected lookup failure/);
    expect(text).toMatch(/could not verify owned processes exited/);
    expect(text).toMatch(/profile retained/);
    expect(retained.length).toBe(1); // not deleted without confirmation
    expect(await alive(m)).toEqual([]); // the spawned child was stopped through its handle
  }, 40_000);

  test("independent steps have no aggregate deadline, however long they add up to", async () => {
    const m = marker();
    const steps: number[] = [];
    const { value } = await withHost(
      { exe: process.execPath, label: "cdp", leadingArgs: sleeper(m) },
      async () => {
        for (let i = 0; i < 4; i++)
          await supervise(`step ${i}`, 600, async () => {
            await Bun.sleep(300);
            steps.push(i);
          });
        return steps.length;
      },
    );
    expect(value).toBe(4); // 1.2 s of work under a 0.6 s per-step watchdog
    expect(await alive(m)).toEqual([]);
  }, 40_000);

  test("a hung step fails the run, is cleaned up, and leaves unrelated processes alone", async () => {
    const m = marker();
    const mUnrelated = marker();
    const unrelated = Bun.spawn([process.execPath, ...sleeper(mUnrelated)], {
      stdout: "ignore",
      stderr: "ignore",
    });
    spawned.push(unrelated);
    const before = new Set(profiles());
    await expect(
      withHost(
        { exe: process.execPath, label: "cdp", leadingArgs: sleeper(m) },
        () => supervise("stuck", 700, () => new Promise<void>(() => {})),
      ),
    ).rejects.toThrow(/hung: no completion after 700 ms: stuck/);
    expect(await alive(m)).toEqual([]);
    expect(profiles().filter((p) => !before.has(p))).toEqual([]);
    expect(unrelated.exitCode).toBeNull();
  }, 40_000);

  test("a hung root identity lookup is bounded and cleaned up", async () => {
    const m = marker();
    const before = new Set(profiles());
    await expect(
      withHost(
        {
          exe: process.execPath,
          label: "cdp",
          leadingArgs: sleeper(m),
          lookup: () => new Promise<never>(() => {}),
          startupTimeoutMs: 700,
        },
        async () => "body must not run",
      ),
    ).rejects.toThrow(/root identity lookup/);
    expect(await alive(m)).toEqual([]);
    expect(profiles().filter((p) => !before.has(p))).toEqual([]);
  }, 40_000);

  test("a spawn failure removes only the new, empty profile", async () => {
    const before = new Set(profiles());
    await expect(
      withHost({ exe: "C:\\nope\\missing.exe", label: "cdp" }, async () => 1),
    ).rejects.toThrow();
    expect(profiles().filter((p) => !before.has(p))).toEqual([]);
  }, 30_000);
});

describe("composed cleanup deadlines and spawned-child confirmation", () => {
  test("slow operations share one cleanup deadline instead of accumulating full timeouts", async () => {
    const m = marker();
    const host = await sleepingHost(m);
    const saved = shell.command;
    // After the graceful request every inspection stalls (until its subprocess is killed).
    host.graceful = async () => {
      shell.command = () => [
        process.execPath,
        "-e",
        "setTimeout(() => {}, 60000)",
      ];
      await new Promise<void>(() => {});
    };
    const budgets = {
      inspectMs: 2_500,
      gracefulMs: 500,
      forceMs: 500,
      verifyMs: 500,
    };
    const total = 2_500 + 500 + 500 + 500;
    let result: Awaited<ReturnType<typeof stopHost>>;
    try {
      result = await stopHost(host, budgets);
    } finally {
      shell.command = saved;
    }
    const retained = profiles().filter(
      (p) => join(TMP_ROOT, p) === host.profile,
    );
    // Independent per-operation limits would add at least several 2.5 s stalls on top of this.
    expect(result.elapsedMs).toBeLessThan(total + 2_500);
    expect(result.failures.join("\n")).toMatch(
      /could not verify owned processes exited|not confirmed gone/,
    );
    expect(result.failures.join("\n")).toMatch(/profile retained/);
    expect(retained.length).toBe(1);
    expect(hasExited(host.child)).toBe(true); // stopped through the handle
    expect(await alive(m)).toEqual([]);
  }, 40_000);

  test("an empty ownership snapshot does not hide a live spawned child", async () => {
    const m = marker();
    const host = await sleepingHost(m);
    // Make the process invisible to ownership inspection: no root identity, different profile.
    const original = host.profile;
    host.profile = mkdtempSync(join(TMP_ROOT, "cdp-"));
    created.push(host.profile);
    host.root = undefined;
    host.known.clear();
    expect(hasExited(host.child)).toBe(false);
    const result = await stopHost(host);
    expect(result.failures).toEqual([]);
    expect(result.mode).toBe("forced"); // recovered through the child handle
    expect(hasExited(host.child)).toBe(true);
    expect(existsSync(host.profile)).toBe(false); // removed only after exit was confirmed
    expect(existsSync(original)).toBe(true); // the process's own directory is not this run's profile
    expect(await alive(m)).toEqual([]);
  }, 40_000);

  test("a child that still reports running is a failure and its profile is not deleted", async () => {
    const host = await exitedHost();
    const neverExits = {
      pid: host.child.pid,
      exitCode: null,
      signalCode: null,
      exited: new Promise<number>(() => {}),
      kill() {},
    };
    const stuck = { ...host, child: neverExits as unknown as Host["child"] };
    const result = await stopHost(stuck);
    expect(result.failures.join("\n")).toMatch(
      /spawned child still reports running/,
    );
    expect(result.failures.join("\n")).toMatch(/profile retained/);
    expect(existsSync(host.profile)).toBe(true);
  }, 40_000);
});
