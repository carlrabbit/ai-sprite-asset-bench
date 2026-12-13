import { describe, expect, test } from "bun:test";
import {
  commandLineOwnsProfile,
  type ProcInfo,
  parseRows,
  runPowerShell,
  selectOwned,
  shell,
  snapshotListeners,
  snapshotProcesses,
  splitWindowsCommandLine,
  withDeadline,
} from "../../integration/process";

const PROFILE = "C:\\repo\\.tmp\\cdp-abc123";

describe("splitWindowsCommandLine", () => {
  test("splits quoted program, quoted arguments and flag=value forms", () => {
    expect(
      splitWindowsCommandLine(
        `"C:\\Program Files\\x\\B.exe" --userData "C:\\my dir\\p" --a="b c" plain`,
      ),
    ).toEqual([
      "C:\\Program Files\\x\\B.exe",
      "--userData",
      "C:\\my dir\\p",
      "--a=b c",
      "plain",
    ]);
  });
  test("handles backslashes before quotes", () => {
    expect(splitWindowsCommandLine(`x.exe "a\\\\" b`)).toEqual([
      "x.exe",
      "a\\",
      "b",
    ]);
    expect(splitWindowsCommandLine(`x.exe a\\"b`)).toEqual(["x.exe", 'a"b']);
    expect(splitWindowsCommandLine(`x.exe C:\\a\\b`)).toEqual([
      "x.exe",
      "C:\\a\\b",
    ]);
  });
});

describe("commandLineOwnsProfile", () => {
  test("matches equivalent case, slash and quoting variants of the exact profile", () => {
    for (const cl of [
      `x.exe --userData ${PROFILE}`,
      `x.exe --userData "${PROFILE}"`,
      `x.exe --userData "c:/REPO/.tmp/CDP-ABC123"`,
      `x.exe --user-data-dir="C:/repo/.tmp/cdp-abc123/"`,
      `x.exe --user-data-dir=C:\\repo\\.tmp\\.\\cdp-abc123`,
      `"C:\\Program Files\\B\\B.exe" --userData "C:\\repo\\x\\..\\.tmp\\cdp-abc123"`,
    ])
      expect(commandLineOwnsProfile(cl, PROFILE)).toBe(true);
  });
  test("does not match a profile that merely shares the path prefix", () => {
    for (const other of [
      `${PROFILE}4`,
      `${PROFILE}\\sub`,
      "C:\\repo\\.tmp\\cdp-abc12",
    ])
      expect(
        commandLineOwnsProfile(`x.exe --userData "${other}"`, PROFILE),
      ).toBe(false);
  });
  test("does not match unrelated argument text that contains the path", () => {
    for (const cl of [
      `x.exe --note "--userData ${PROFILE}"`,
      `x.exe ${PROFILE}`,
      `x.exe --other=${PROFILE}`,
      "x.exe --userData",
      "",
    ])
      expect(commandLineOwnsProfile(cl, PROFILE)).toBe(false);
  });
});

describe("withDeadline", () => {
  test("rejects at the deadline and absorbs a late rejection", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (e: unknown) => unhandled.push(e);
    process.on("unhandledRejection", onUnhandled);
    try {
      await expect(
        withDeadline(
          async () => {
            await Bun.sleep(400);
            throw new Error("late");
          },
          100,
          "slow op",
        ),
      ).rejects.toThrow(/timed out after 100 ms: slow op/);
      await expect(
        withDeadline(() => new Promise<void>(() => {}), 50, "never"),
      ).rejects.toThrow(/never/);
      await Bun.sleep(700);
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
  test("passes through a result and a prompt failure", async () => {
    expect(await withDeadline(() => 5, 1000, "x")).toBe(5);
    await expect(
      withDeadline(
        () => {
          throw new Error("now");
        },
        1000,
        "x",
      ),
    ).rejects.toThrow("now");
  });
});

describe("selectOwned", () => {
  const T0 = "2026-12-13T09:00:00.0000000Z";
  const T1 = "2026-12-13T10:00:00.0000000Z";
  const T2 = "2026-12-13T10:00:01.0000000Z";
  const proc = (
    pid: number,
    parentPid: number,
    created: string,
    commandLine = "",
  ): ProcInfo => ({
    pid,
    parentPid,
    created,
    name: "Blockbench.exe",
    commandLine,
  });

  test("owns the root, its descendants and exact-profile processes only", () => {
    const procs = [
      proc(10, 1, T1, `B.exe --userData ${PROFILE}`),
      proc(11, 10, T2, "B.exe --type=renderer"),
      proc(12, 11, T2, "crashpad"),
      proc(20, 1, T1, `B.exe --userData ${PROFILE}4`),
      proc(21, 20, T2, "B.exe --type=gpu"),
      proc(30, 1, T1, "unrelated.exe"),
    ];
    expect(
      selectOwned(procs, [{ pid: 10, created: T1 }], PROFILE).map((p) => p.pid),
    ).toEqual([10, 11, 12]);
  });
  test("a reused pid with a different creation time is not the root", () => {
    const procs = [
      proc(10, 1, T2, "someone-else.exe"),
      proc(11, 10, T2, "child.exe"),
    ];
    expect(selectOwned(procs, [{ pid: 10, created: T1 }], PROFILE)).toEqual([]);
  });
  test("a process older than its claimed parent is not a descendant", () => {
    const procs = [
      proc(10, 1, T1, `B.exe --userData ${PROFILE}`),
      proc(11, 10, T0, "reused-parent-id.exe"),
    ];
    expect(selectOwned(procs, [], PROFILE).map((p) => p.pid)).toEqual([10]);
  });
});

describe("retained identities (descendant whose parent has gone)", () => {
  const T1 = "2026-12-13T10:00:00.0000000Z";
  const T2 = "2026-12-13T10:00:01.0000000Z";
  const T3 = "2026-12-13T10:00:02.0000000Z";
  const mk = (
    pid: number,
    parentPid: number,
    created: string,
    commandLine = "",
  ): ProcInfo => ({
    pid,
    parentPid,
    created,
    name: "x.exe",
    commandLine,
  });
  // The orphan (pid 11) carries no profile argument and its parent (pid 10) is no longer listed.
  const orphan = mk(11, 10, T2, "helper.exe --type=utility");
  test("a previously verified descendant stays owned after its parent disappears", () => {
    const procs = [
      orphan,
      mk(12, 11, T3, "grandchild.exe"),
      mk(30, 1, T1, "unrelated.exe"),
    ];
    expect(selectOwned(procs, [], PROFILE)).toEqual([]); // without retention it would be lost
    expect(
      selectOwned(procs, [{ pid: 11, created: T2 }], PROFILE).map((p) => p.pid),
    ).toEqual([11, 12]);
  });
  test("a reused pid (different creation time) is not the retained process", () => {
    const reused = mk(11, 1, T3, "someone-else.exe");
    expect(selectOwned([reused], [{ pid: 11, created: T2 }], PROFILE)).toEqual(
      [],
    );
  });
  test("a vanished retained process is simply absent, not an error", () => {
    expect(
      selectOwned([mk(30, 1, T1)], [{ pid: 11, created: T2 }], PROFILE),
    ).toEqual([]);
  });
});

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
    const saved = shell.exe;
    shell.exe = "C:\\nope\\powershell.exe";
    try {
      await expect(snapshotProcesses()).rejects.toThrow();
      await expect(snapshotListeners()).rejects.toThrow();
    } finally {
      shell.exe = saved;
    }
  });
  test("malformed output is rejected, a genuine empty array is accepted", () => {
    expect(() => parseRows("", "x")).toThrow(/malformed/);
    expect(() => parseRows("not json", "x")).toThrow(/malformed/);
    expect(() => parseRows('{"a":1}', "x")).toThrow(/expected a JSON array/);
    expect(parseRows("[]", "x")).toEqual([]);
  });
  test("the real listener inspection runs and returns well-formed rows", async () => {
    for (const r of await snapshotListeners())
      expect(typeof r.port).toBe("number");
  });
});
