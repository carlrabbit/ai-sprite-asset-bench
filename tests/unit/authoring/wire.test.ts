// Pure contracts: wire preflight before any native work, and the selection operations.
import { describe, expect, test } from "bun:test";
import { author } from "../../../src/authoring/asset";
import {
  type AuthoringWire,
  toBase64,
  validateWire,
} from "../../../src/authoring/wire";
import { compileBundle } from "../../../src/domain";
import { prepareDetail } from "../../../src/plugin/detail";
import { planRealization } from "../../../src/realize/plan";
import { must, repoRegistry } from "./helpers";

describe("wire preflight refuses before any native work", () => {
  const goodWire = async () => {
    const a = author(await repoRegistry(), {
      use: "assembly.shop.miniature",
      name: "shop",
    });
    return { a, wire: JSON.parse(JSON.stringify(a.wire)) as AuthoringWire };
  };
  test("valid-length base64 with the wrong decoded length, alpha 128 and non-base64", async () => {
    const { wire } = await goodWire();
    const p = must(wire.patches[0], "the first patch");
    const wrongLength = {
      ...wire,
      patches: [
        { ...p, data: toBase64(new Uint8Array(p.width * p.height * 4 - 3)) },
        ...wire.patches.slice(1),
      ],
    };
    expect(validateWire(wrongLength).ok).toBe(false);
    const bytes = new Uint8Array(p.width * p.height * 4);
    bytes[3] = 128;
    const alpha = {
      ...wire,
      patches: [{ ...p, data: toBase64(bytes) }, ...wire.patches.slice(1)],
    };
    const r = validateWire(alpha);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/alpha 128/);
    const junk = {
      ...wire,
      patches: [
        { ...p, data: "!".repeat(p.data.length) },
        ...wire.patches.slice(1),
      ],
    };
    expect(validateWire(junk).ok).toBe(false);
  });
  test("a patch wider than the actual GPU maximum is refused with a small height", async () => {
    const { a, wire } = await goodWire();
    const r = compileBundle(a.lowered.bundle);
    if (!r.ok) throw new Error("setup");
    const plan = planRealization(r.model, {
      kind: "asset",
      id: a.lowered.assetId,
    });
    if (!plan.ok) throw new Error("setup");
    const refused = prepareDetail(wire, plan.plan, { maxDimension: 4 });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error).toMatch(/accepts at most 4/);
  });
});

describe("selection operations", () => {
  test("grouped selection reuses one draw for group_size consecutive picks", async () => {
    const { groupedSelection, uniformSelection } = await import(
      "../../../src/authoring/ops/selection"
    );
    const g = groupedSelection(5, { seed: 7, group_size: 4 });
    const picks = Array.from({ length: 12 }, () => g.pick());
    for (let k = 0; k < 12; k += 4)
      expect(new Set(picks.slice(k, k + 4)).size).toBe(1);
    const u = uniformSelection(5, { seed: 7 });
    const ind = Array.from({ length: 12 }, () => u.pick());
    expect(new Set(ind).size).toBeGreaterThan(1);
    expect(() => groupedSelection(3, { seed: 1, group_size: 0 })).toThrow(
      /group_size/,
    );
  });
});
