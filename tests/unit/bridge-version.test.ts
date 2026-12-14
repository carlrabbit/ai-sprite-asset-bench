import { describe, expect, test } from "bun:test";
import { compatibility } from "../../src/bridge/version";

describe("product identity compatibility", () => {
  const s = { version: "1.2.0", commit: "abc123" };
  const st = (
    a: { version: string; commit: string },
    b: { version?: string; commit?: string },
  ) => compatibility(a, b).status;

  test("only equal versions with equal clean commits match", () => {
    expect(st(s, { version: "1.2.0", commit: "abc123" })).toBe("matched");
  });
  test("different clean commits and versions mismatch", () => {
    const other = compatibility(s, { version: "1.2.0", commit: "def456" });
    expect(other.status).toBe("mismatch");
    expect(other.message).toContain("def456");
    expect(st(s, { version: "1.1.0", commit: "abc123" })).toBe("mismatch");
    expect(st(s, {})).toBe("mismatch");
  });
  test("dirty builds are never confirmed, even when the strings are equal", () => {
    const dirty = { version: "1.2.0", commit: "abc123+dirty" };
    expect(st(dirty, dirty)).toBe("unverified");
    expect(st(dirty, s)).toBe("unverified");
    expect(st(s, dirty)).toBe("unverified");
    expect(st(dirty, { ...dirty, commit: "def456+dirty" })).toBe("unverified");
  });
  test("development, unknown and missing identities are unverified", () => {
    const dev = { version: "1.2.0", commit: "development" };
    expect(st(dev, dev)).toBe("unverified");
    expect(st(s, dev)).toBe("unverified");
    expect(st(s, { version: "1.2.0", commit: "unknown" })).toBe("unverified");
    expect(st({ ...s, commit: "unknown" }, { ...s, commit: "unknown" })).toBe(
      "unverified",
    );
    expect(st(s, { version: "1.2.0" })).toBe("unverified");
    expect(compatibility(s, dev).message).toContain("cannot establish");
  });
});
