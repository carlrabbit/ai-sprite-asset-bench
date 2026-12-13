import { describe, expect, test } from "bun:test";
import {
  CLEANUP_BUDGET_MS,
  combineFailures,
  findBlockbenchExecutable,
  parseDevToolsActivePort,
  RUN_BUDGET_MS,
  STOP_BUDGETS,
  TEST_TIMEOUT_MS,
  waitFor,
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
      findBlockbenchExecutable(
        { BLOCKBENCH_EXE: "C:\\nope\\Blockbench.exe" },
        () => false,
      ),
    ).toThrow(/not found/);
  });
  test("returns the first existing candidate", () => {
    expect(
      findBlockbenchExecutable({ BLOCKBENCH_EXE: "C:\\a\\B.exe" }, () => true),
    ).toBe("C:\\a\\B.exe");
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

describe("waitFor", () => {
  test("a predicate that never settles cannot outlive the deadline", async () => {
    const t0 = performance.now();
    await expect(
      waitFor("a stalled operation", () => new Promise<boolean>(() => {}), 400),
    ).rejects.toThrow(/Timed out after 400 ms waiting for a stalled operation/);
    expect(performance.now() - t0).toBeLessThan(2_000);
  });
});

describe("budget composition", () => {
  test("the cleanup budget is the sum of its phases and the runner timeout leaves room for it", () => {
    const phases =
      STOP_BUDGETS.inspectMs +
      STOP_BUDGETS.gracefulMs +
      STOP_BUDGETS.forceMs +
      STOP_BUDGETS.verifyMs;
    expect(CLEANUP_BUDGET_MS).toBeGreaterThan(phases);
    expect(TEST_TIMEOUT_MS).toBeGreaterThanOrEqual(
      RUN_BUDGET_MS + CLEANUP_BUDGET_MS,
    );
  });
});
