import { describe, expect, test } from "bun:test";
import {
  commandLineOwnsProfile,
  type ProcInfo,
  parseRows,
  runPowerShell,
  selectOwned,
  snapshotListeners,
  splitWindowsCommandLine,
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
      selectOwned(procs, { pid: 10, created: T1 }, PROFILE).map((p) => p.pid),
    ).toEqual([10, 11, 12]);
  });
  test("a reused pid with a different creation time is not the root", () => {
    const procs = [
      proc(10, 1, T2, "someone-else.exe"),
      proc(11, 10, T2, "child.exe"),
    ];
    expect(selectOwned(procs, { pid: 10, created: T1 }, PROFILE)).toEqual([]);
  });
  test("a process older than its claimed parent is not a descendant", () => {
    const procs = [
      proc(10, 1, T1, `B.exe --userData ${PROFILE}`),
      proc(11, 10, T0, "reused-parent-id.exe"),
    ];
    expect(selectOwned(procs, undefined, PROFILE).map((p) => p.pid)).toEqual([
      10,
    ]);
  });
});

describe("inspection failures are errors, not empty results", () => {
  test("a failing PowerShell command rejects with its exit code and stderr", async () => {
    await expect(runPowerShell("throw 'boom'")).rejects.toThrow(
      /exit 1.*boom/s,
    );
    await expect(runPowerShell("exit 3")).rejects.toThrow(/exit 3/);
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
