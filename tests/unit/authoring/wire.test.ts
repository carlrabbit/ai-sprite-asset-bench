// Pure contracts: wire preflight before any native work, and the selection operations.
import { describe, expect, test } from "bun:test";
import { author } from "../../../src/authoring/asset";
import {
  type AuthoringWire,
  toBase64,
  validateWire,
} from "../../../src/authoring/wire";
import { compileBundle } from "../../../src/domain";
import { disposeDetail, prepareDetail } from "../../../src/plugin/detail";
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
  test("valid-length base64 with the wrong decoded length, unknown cell tag and non-base64", async () => {
    const { wire } = await goodWire();
    const p = must(wire.layers[0], "the first layer");
    const withFirst = (data: string): AuthoringWire => ({
      ...wire,
      layers: [{ ...p, data }, ...wire.layers.slice(1)],
    });
    const size = p.width * p.height * 4;
    expect(validateWire(withFirst(toBase64(new Uint8Array(size - 3)))).ok).toBe(
      false,
    );
    const bytes = new Uint8Array(size);
    bytes[3] = 7;
    const tag = validateWire(withFirst(toBase64(bytes)));
    expect(tag.ok).toBe(false);
    if (!tag.ok) expect(tag.error).toMatch(/cell tag 7/);
    expect(validateWire(withFirst("!".repeat(p.data.length))).ok).toBe(false);
  });
  test("a face appearance beyond the actual GPU capacity is refused; smaller ones split into pools", async () => {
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
    if (!refused.ok) expect(refused.error).toMatch(/one 4x4 texture/);
    const whole = prepareDetail(wire, plan.plan, { maxDimension: 16384 });
    const split = prepareDetail(wire, plan.plan, { maxDimension: 301 });
    if (!whole.ok || !split.ok) throw new Error("setup");
    expect(whole.state.stats.pools).toBe(1);
    expect(split.state.stats.pools).toBeGreaterThan(1);
    expect(split.state.stats.cells).toBe(a.appearance.report.totals.cells);
    disposeDetail(whole.state);
    disposeDetail(split.state);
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
