import { describe, expect, test } from "bun:test";
import { deflateSync } from "node:zlib";
import type { ResolvedAnimation } from "../../../src/domain/model";
import { cameraBasis, cropBounds } from "../../../src/preview/camera";
import {
  depthBytes,
  depthFromBytes,
  depthInRange,
  depthOf,
  depthPrecision,
  depthSample,
  depthTolerance,
  dequantizeDepth,
  encodePngBytes,
  estimateManifestBytes,
  frameSchedule,
  jsonBytes,
  ManifestBudget,
  oneCycle,
  pathWidths,
  pngEncodePeakBytes,
  projectedPerDirection,
  quantizeDepth,
  spritePath,
  spritePeakBytes,
  timedFrameCount,
} from "../../../src/preview/production";
import { eventOccurrences } from "../../../src/realize/motion";
import { decodePng } from "../../support/png";

const times = (fps: number, d: number | null, loop: boolean) => {
  const s = frameSchedule(fps, d, loop);
  return Array.from({ length: s.count }, (_, i) => s.at(i));
};

describe("frame schedule (integer indexed)", () => {
  test("static: one untimed sample at 0", () => {
    expect(times(10, null, false)).toEqual([
      { index: 0, timeSeconds: 0, durationSeconds: null },
    ]);
  });
  test("nonloop at an exact multiple: endpoint is the zero-duration terminal hold", () => {
    expect(times(2.5, 0.8, false).map((f) => f.timeSeconds)).toEqual([
      0, 0.4, 0.8,
    ]);
    const f = times(2.5, 0.8, false);
    expect(f.map((x) => x.durationSeconds)).toEqual([0.4, 0.8 - 0.4, 0]);
  });
  test("loop omits the endpoint; a fractional tail shortens the last timed frame", () => {
    expect(times(2.5, 0.8, true).map((f) => f.timeSeconds)).toEqual([0, 0.4]);
    const f = times(4, 0.6, true);
    expect(f.map((x) => x.timeSeconds)).toEqual([0, 0.25, 0.5]);
    expect(f[2]?.durationSeconds).toBeCloseTo(0.1, 12);
    const n = times(4, 0.6, false);
    expect(n.map((x) => x.timeSeconds)).toEqual([0, 0.25, 0.5, 0.6]);
    expect(n[3]?.durationSeconds).toBe(0);
  });
  test("duration zero has a single sample; counts never accumulate drift", () => {
    expect(times(30, 0, false)).toEqual([
      { index: 0, timeSeconds: 0, durationSeconds: 0 },
    ]);
    expect(timedFrameCount(10, 0.3)).toBe(3);
    expect(timedFrameCount(3, 1)).toBe(3);
    expect(timedFrameCount(10, 1e6)).toBe(1e7);
  });
});

describe("depth encoding", () => {
  const basis = cameraBasis(0, 0);
  test("front planes z=1,2,3 over [-4,4] quantize to the milestone oracle", () => {
    const q = [1, 2, 3].map((z) =>
      quantizeDepth(depthOf([0, 0, z], [0, 0, 0], basis), -4, 4),
    );
    expect(q).toEqual([40959, 49151, 57343]);
    expect(q.map((v) => depthBytes(v))).toEqual([
      [159, 255],
      [191, 255],
      [223, 255],
    ]);
    expect(depthFromBytes(159, 255)).toBe(40959);
  });
  test("round trip stays within half a step; range ends and out of range", () => {
    const step = 8 / 65535;
    for (const d of [-4, -3.3, 0, 0.123456, 3.99, 4]) {
      const q = quantizeDepth(d, -4, 4);
      expect(depthInRange(q)).toBe(true);
      expect(Math.abs(dequantizeDepth(q, -4, 4) - d)).toBeLessThanOrEqual(
        step / 2 + 1e-12,
      );
    }
    expect(quantizeDepth(-4, -4, 4)).toBe(0);
    expect(quantizeDepth(4, -4, 4)).toBe(65535);
    expect(depthInRange(quantizeDepth(4.0001, -4, 4))).toBe(false);
    expect(depthInRange(quantizeDepth(-4.0001, -4, 4))).toBe(false);
    expect(depthInRange(Number.NaN)).toBe(false);
  });
  test("nearer is higher for an oblique camera", () => {
    const b = cameraBasis(90, 30);
    const near = depthOf([2, 1, 0], [0, 0, 0], b);
    const far = depthOf([-2, 1, 0], [0, 0, 0], b);
    expect(near).toBeGreaterThan(far);
  });
});

describe("PNG bytes", () => {
  test("lossless RGBA round trip with injected deflate and with stored blocks", () => {
    const w = 5;
    const h = 3;
    const px = new Uint8Array(w * h * 4);
    for (let i = 0; i < px.length; i++) px[i] = (i * 37 + 11) & 255;
    for (const deflate of [(r: Uint8Array) => deflateSync(r), undefined]) {
      const out = decodePng(encodePngBytes(w, h, px, deflate));
      expect([out.width, out.height]).toEqual([w, h]);
      expect(Array.from(out.data)).toEqual(Array.from(px));
    }
  });
  test("stored blocks span more than one 64 KiB block", () => {
    const w = 200;
    const h = 100; // 80 100 bytes raw
    const px = new Uint8Array(w * h * 4).map((_, i) => (i >> 3) & 255);
    expect(Array.from(decodePng(encodePngBytes(w, h, px)).data)).toEqual(
      Array.from(px),
    );
  });
});

describe("paths and metadata helpers", () => {
  test("names come from indices only and are unique", () => {
    const w = pathWidths(3, 2, 4);
    expect(spritePath("color", 2, 0, 2, w)).toBe("color/0002-0000-0002.png");
    expect(spritePath("depth", 2, 0, 2, w)).toBe("depth/0002-0000-0002.png");
    const wide = pathWidths(123456, 2, 4);
    expect(spritePath("color", 123455, 1, 3, wide)).toBe(
      "color/123455-0001-0003.png",
    );
    const all = new Set<string>();
    for (let f = 0; f < 3; f++)
      for (let d = 0; d < 2; d++)
        for (let l = 0; l < 4; l++) all.add(spritePath("color", f, d, l, w));
    expect(all.size).toBe(24);
  });
  test("projected anchors share the sprite lattice (front view, 4 px per unit)", () => {
    const bases = [cameraBasis(0, 0), cameraBasis(90, 0)];
    expect(projectedPerDirection([1, 2, 3], bases, 4)).toEqual([
      [4, -8],
      [-12, -8],
    ]);
    const crop = cropBounds(
      [
        [0, 0, 0],
        [2, 1, 0],
      ],
      [0, 0, 0],
      cameraBasis(0, 0),
      4,
    );
    expect(crop).toEqual({ x: 0, y: -4, width: 8, height: 4 });
  });
  test("the manifest size estimate grows with every axis", () => {
    const base = {
      frames: 10,
      directions: 4,
      layers: 3,
      instances: 1,
      anchors: 2,
      layerIdChars: 30,
      nameChars: 20,
    };
    const b = estimateManifestBytes(base);
    expect(estimateManifestBytes({ ...base, frames: 20 })).toBeGreaterThan(b);
    expect(estimateManifestBytes({ ...base, layers: 6 })).toBeGreaterThan(b);
    expect(
      estimateManifestBytes({ ...base, layerIdChars: 3000 }),
    ).toBeGreaterThan(b);
  });
  test("depth is range-checked physically before quantization", () => {
    const tol = depthTolerance(-4, 4, 4);
    // 4.00001 quantizes to 65535 but lies outside [-4, 4] by more than the shader's float slack.
    expect(quantizeDepth(4.00001, -4, 4)).toBe(65535);
    expect(depthSample(4.00001, -4, 4, tol)).toBeNull();
    expect(depthSample(-4.00001, -4, 4, tol)).toBeNull();
    // The exact ends and float noise below the tolerance are valid samples of that end.
    expect(depthSample(4, -4, 4, tol)).toBe(65535);
    expect(depthSample(4 + tol / 2, -4, 4, tol)).toBe(65535);
    expect(depthSample(-4 - tol / 2, -4, 4, tol)).toBe(0);
    expect(depthSample(Number.NaN, -4, 4, tol)).toBeNull();
    expect(tol).toBeLessThan(1e-5);
  });
  test("depth tolerance is proportionate to the range and single precision resolves it", () => {
    // [0, 1e-8] must not take 1e-7 for valid just because of a tolerance.
    const tiny = depthPrecision(0, 1e-8, 0);
    expect(depthSample(1e-7, 0, 1e-8, tiny.tolerance)).toBeNull();
    expect(tiny.tolerance).toBeLessThan(1e-8);
    expect(tiny.representable).toBe(true);
    // [1, 1 + 1e-8] collapses to identical endpoints in single precision: a diagnostic, not data.
    expect(Math.fround(1)).toBe(Math.fround(1 + 1e-8));
    expect(depthPrecision(1, 1 + 1e-8, 1).representable).toBe(false);
    // Narrower than the float error of the scene magnitude, still distinct endpoints.
    expect(depthPrecision(1, 1.000001, 1).representable).toBe(false);
    // Ordinary ranges are unchanged.
    for (const [a, b, e] of [
      [-4, 4, 4],
      [-1, 1, 3],
      [0.5, 3.5, 4],
    ] as const)
      expect(depthPrecision(a, b, e).representable).toBe(true);
  });
  test("PNG allocation bound covers the stored fallback and a worst-case deflate", () => {
    const [w, h] = [37, 23];
    const raw = h * (w * 4 + 1);
    const bound = pngEncodePeakBytes(w, h);
    // At least the scanlines plus the stored stream, its chunk copy and the final file.
    expect(bound).toBeGreaterThan(raw + 3 * (raw + 6));
    // Actual allocations of the real encoder (stored fallback = worst case) stay below the bound.
    const out = encodePngBytes(
      w,
      h,
      new Uint8Array(w * h * 4).map((_, i) => (i * 7919) % 251),
    );
    expect(raw + (raw + 6 + 5) * 2 + out.length).toBeLessThanOrEqual(bound);
    expect(out.length).toBeLessThanOrEqual(bound);
    expect(spritePeakBytes(w, h, true)).toBe(4 * w * h * 4 + bound);
    expect(spritePeakBytes(w, h, false)).toBe(2 * w * h * 4 + bound);
  });
  test("the manifest budget counts actual serialized bytes with escapes", () => {
    const plain = { name: "e", payload: "aaaa" };
    const escaped = { name: "e", payload: '"\\\n'.repeat(2) };
    expect(jsonBytes(escaped)).toBeGreaterThan(jsonBytes(plain));
    const budget = new ManifestBudget(jsonBytes(plain) + 1);
    expect(budget.add(plain)).toBe(true);
    expect(budget.add(plain)).toBe(false);
  });
});

describe("standalone loop events are one authored cycle", () => {
  const anim = (
    loop: boolean,
    events: { time: number; name: string; payload: string | null }[],
  ): ResolvedAnimation =>
    ({ id: "d#a", duration: 1, loop, events }) as unknown as ResolvedAnimation;
  test("paired 0/D event once at 0; unmatched D event stays; next time-0 is not exported", () => {
    const a = anim(true, [
      { time: 0, name: "step", payload: "L" },
      { time: 1, name: "step", payload: "L" },
      { time: 1, name: "step", payload: "R" },
    ]);
    const cycle = oneCycle(eventOccurrences("i", a, 0, 0, 1));
    expect(cycle.map((e) => [e.time, e.payload])).toEqual([
      [0, "L"],
      [1, "R"],
    ]);
    // The closed query alone would also contain the next iteration's L at 1.
    expect(eventOccurrences("i", a, 0, 0, 1).length).toBe(3);
  });
  test("a nonloop clip keeps its end event once", () => {
    const a = anim(false, [{ time: 1, name: "end", payload: null }]);
    expect(oneCycle(eventOccurrences("i", a, 0, 0, 1)).length).toBe(1);
  });
});
