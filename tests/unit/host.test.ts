import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  combineFailures,
  findBlockbenchExecutable,
  launchHost,
  parseDevToolsActivePort,
  stopHost,
  TMP_ROOT,
} from "../../integration/host";

describe("parseDevToolsActivePort", () => {
  test("reads the port from the first line", () => {
    expect(parseDevToolsActivePort("51234\r\n/devtools/browser/abc")).toBe(
      51234,
    );
  });
  test("rejects empty, partial, non-numeric and out-of-range content", () => {
    for (const bad of ["", "\n", "abc\n/x", "0\n/x", "70000\n/x"])
      expect(parseDevToolsActivePort(bad)).toBeUndefined();
  });
});

describe("findBlockbenchExecutable", () => {
  test("fails loudly when nothing exists", () => {
    expect(() =>
      findBlockbenchExecutable({ BLOCKBENCH_EXE: "C:\\nope\\Blockbench.exe" }),
    ).toThrow(/not found/);
  });
});

describe("combineFailures", () => {
  test("a clean run yields no error", () => {
    expect(combineFailures({ failed: false }, [])).toBeUndefined();
  });
  test("a cleanup failure alone makes the run fail", () => {
    expect(
      String(combineFailures({ failed: false }, ["profile retained"])),
    ).toMatch(/cleanup failed: profile retained/);
  });
  test("the original failure is returned unchanged when cleanup is clean", () => {
    const original = new Error("assertion");
    expect(combineFailures({ failed: true, error: original }, [])).toBe(
      original,
    );
  });
  test("both failures are preserved when both occur", () => {
    const original = new Error("assertion");
    const e = combineFailures({ failed: true, error: original }, [
      "leftover",
    ]) as AggregateError;
    expect(e).toBeInstanceOf(AggregateError);
    expect(e.errors[0]).toBe(original);
    expect(String(e.errors[1])).toMatch(/leftover/);
  });
});

// Cleanup verification against harmless stand-ins for the editor (system binaries), so the real
// forced-termination, verification and profile-removal paths run without any Blockbench instance.
const PING = "C:\\Windows\\System32\\ping.exe";
// `bun -e` ignores the trailing --userData <profile>, which stays visible in the command line.
const SLEEP_SCRIPT = ["-e", "setTimeout(() => {}, 60000)"];
const WHOAMI = "C:\\Windows\\System32\\whoami.exe";
const created: string[] = [];
afterAll(() => {
  for (const d of created) rmSync(d, { recursive: true, force: true });
});

async function exitedHost() {
  const host = await launchHost(WHOAMI, "cdp");
  created.push(host.profile);
  await host.child.exited;
  return host;
}

describe("stopHost", () => {
  test("force-terminates a verified owned process and removes only its profile", async () => {
    const host = await launchHost(process.execPath, "cdp", [], SLEEP_SCRIPT);
    created.push(host.profile);
    expect(host.root).toBeDefined();
    const result = await stopHost(host);
    expect(result.failures).toEqual([]);
    expect(result.mode).toBe("forced");
    expect(existsSync(host.profile)).toBe(false);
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
    const blocker = Bun.spawn([PING, "-n", "30", "127.0.0.1"], {
      cwd: host.profile,
      stdout: "ignore",
    });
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
});
