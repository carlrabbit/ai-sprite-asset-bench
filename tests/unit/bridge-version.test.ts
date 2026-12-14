import { describe, expect, test } from "bun:test";
import { compatibility } from "../../src/bridge/version";

describe("product identity compatibility", () => {
  const s = { version: "1.2.0", commit: "abc123" };
  test("matched, unverified and mismatched builds are told apart", () => {
    expect(
      compatibility(s, { version: "1.2.0", commit: "abc123" }).status,
    ).toBe("matched");
    expect(
      compatibility(s, { version: "1.2.0", commit: "development" }).status,
    ).toBe("unverified");
    expect(compatibility({ ...s, commit: "development" }, s).status).toBe(
      "unverified",
    );
    const otherBuild = compatibility(s, { version: "1.2.0", commit: "def456" });
    expect(otherBuild.status).toBe("mismatch");
    expect(otherBuild.message).toContain("def456");
    expect(
      compatibility(s, { version: "1.1.0", commit: "abc123" }).status,
    ).toBe("mismatch");
    expect(compatibility(s, {}).status).toBe("mismatch");
  });
});
