import { describe, expect, test } from "bun:test";
import {
  commandLineUsesProfile,
  findBlockbenchExecutable,
  formatMs,
  parseDevToolsActivePort,
} from "../../integration/common";

describe("parseDevToolsActivePort", () => {
  test("reads the port from the first line", () => {
    expect(parseDevToolsActivePort("51234\r\n/devtools/browser/abc")).toBe(
      51234,
    );
  });
  test("rejects empty, non-numeric and out-of-range content", () => {
    expect(parseDevToolsActivePort("")).toBeUndefined();
    expect(parseDevToolsActivePort("abc\n/x")).toBeUndefined();
    expect(parseDevToolsActivePort("0\n/x")).toBeUndefined();
    expect(parseDevToolsActivePort("70000\n/x")).toBeUndefined();
  });
});

describe("commandLineUsesProfile", () => {
  const profile = "C:\\repo\\.tmp\\electron-abc";
  test("matches regardless of slash style and case", () => {
    expect(
      commandLineUsesProfile(
        `"x.exe" --user-data-dir="C:/REPO/.tmp/electron-abc"`,
        profile,
      ),
    ).toBe(true);
  });
  test("does not match another profile", () => {
    expect(
      commandLineUsesProfile(`"x.exe" --user-data-dir="C:\\other"`, profile),
    ).toBe(false);
  });
});

describe("formatMs", () => {
  test("formats sub-second and second values", () => {
    expect(formatMs(250.4)).toBe("250 ms");
    expect(formatMs(1500)).toBe("1.50 s");
  });
});

describe("findBlockbenchExecutable", () => {
  test("fails loudly when nothing exists", () => {
    expect(() =>
      findBlockbenchExecutable({ BLOCKBENCH_EXE: "C:\\nope\\Blockbench.exe" }),
    ).toThrow(/not found/);
  });
});
