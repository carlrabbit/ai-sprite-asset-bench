import { describe, expect, test } from "bun:test";
import { mulVec } from "../../../src/domain/math";
import {
  createEvaluator,
  type Frame,
  type Particle,
} from "../../../src/particles/evaluate";
import { parseParticleBundle } from "../../../src/particles/types";
import { one } from "./oracles";

const close = (a: readonly number[], b: readonly number[], digits = 9) => {
  expect(a.length).toBe(b.length);
  a.forEach((v, i) => {
    expect(v).toBeCloseTo(b[i] as number, digits);
  });
};
const burst = { bursts: [{ t: 0, count: 1 }] };

describe("curves", () => {
  const p = one({
    ...burst,
    lifetime: 1,
    scale: 0.5,
    curves: {
      scale: [
        [0, 1],
        [0.5, 3],
        [1, 2],
      ],
    },
  });
  test("size over the life and half-open death", () => {
    expect(p.at(0)[0]?.size[0]).toBeCloseTo(0.05);
    expect(p.at(0.25)[0]?.size[0]).toBeCloseTo(0.1);
    expect(p.at(0.5)[0]?.size[0]).toBeCloseTo(0.15);
    expect(p.at(1 - 1e-9)[0]?.size[0]).toBeCloseTo(0.1);
    expect(p.at(1)).toEqual([]);
  });
  test("opacity product and linear-light color midpoint", () => {
    const q = one({
      ...burst,
      lifetime: 1,
      opacity: 0.5,
      curves: {
        opacity: [
          [0, 0.25],
          [1, 0.25],
        ],
        color: [
          [0, "#000000"],
          [1, "#FFFFFF"],
        ],
      },
    }).at(0.5)[0] as Particle;
    expect(q.opacity).toBeCloseTo(0.1);
    expect(q.spriteOpacity).toBeCloseTo(0.125);
    expect(q.colorSrgb).toBe("#BCBCBC");
  });
});

describe("motion", () => {
  test("ballistic position", () => {
    const p = one(
      { ...burst, velocity: [2, 4, 0], acceleration: [0, -6, 0] },
      { position: [1, 2, 3] },
    );
    close((p.at(0.5)[0] as Particle).center, [2, 3.25, 3]);
    close((p.at(1)[0] as Particle).center, [3, 3, 3]);
    expect(p.at(2)).toEqual([]);
  });
  test("spin is applied in local axes after the initial rotation", () => {
    const spin = { ...burst, angularVelocity: [0, 90, 0] as const };
    close(
      mulVec((one(spin).at(1)[0] as Particle).rotation, [1, 0, 0]),
      [0, 0, -1],
    );
    const tipped = one({ ...spin, rotation: [90, 0, 0] });
    close(mulVec((tipped.at(1)[0] as Particle).rotation, [1, 0, 0]), [0, 1, 0]);
  });
  test("values depend on identity and seed, not on order or neighbours", () => {
    const spec = {
      ...burst,
      velocity: { min: [-1, 0, -1] as const, max: [1, 1, 1] as const },
    };
    const a = one(spec).at(1)[0] as Particle;
    const b = one(spec, {}, 8).at(1)[0] as Particle;
    expect(b.id).toBe(a.id);
    expect(b.center).not.toEqual(a.center);
  });
  test("independent keeps the birth frame, attached follows", () => {
    const frames = (_: unknown, t: number): Frame =>
      t < 1
        ? { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [1, 0, 0] }
        : { r: [0, 0, 1, 0, 1, 0, -1, 0, 0], t: [0, 2, 0] };
    // the context reference is added to the resolved data: frames are supplied, not realized
    const context = (space: "independent" | "attached") => {
      const data = structuredClone(
        one({ ...burst, velocity: [1, 0, 0], space }).bundle,
      ) as unknown as { effects: Record<string, unknown>[] };
      const effect = data.effects[0] as {
        context: unknown;
        emitters: { attachment: unknown }[];
      };
      effect.context = { kind: "composition", id: "workspace/inline.ts#scene" };
      Object.assign(effect.emitters[0] as object, {
        attachment: { instance: "x", anchor: "y" },
      });
      const bundle = parseParticleBundle(data);
      return createEvaluator(bundle, bundle.target.variantId).at(
        1,
        "o",
        frames,
      )[0] as Particle;
    };
    close(context("independent").center, [2, 0, 0]);
    close(context("attached").center, [0, 2, -1]);
    close(mulVec(context("attached").rotation, [1, 0, 0]), [0, 0, -1]);
  });
});

describe("scheduling", () => {
  const long = { lifetime: 100 };
  test("constant and linear crossings, repeat", () => {
    const p = one({
      ...long,
      duration: 1,
      rate: 4,
      repeat: { count: 2, period: 1 },
    });
    close(p.births(1.25), [0.25, 0.5, 0.75, 1, 1.25]);
    const ramp = one({
      ...long,
      duration: 1,
      rate: [
        [0, 0],
        [1, 4],
      ],
    });
    close(ramp.births(1), [Math.sqrt(0.5), 1]);
  });
  test("a plateau of zero rate does not repeat a crossing", () => {
    const p = one({
      ...long,
      duration: 2,
      rate: {
        interpolation: "step",
        keys: [
          [0, 2],
          [0.5, 0],
          [2, 0],
        ],
      },
    });
    close(p.births(2), [0.5]);
  });
  test("gate stops births while older particles live", () => {
    const p = one({
      duration: 1.5,
      rate: 4,
      lifetime: 1,
      activation: [
        [0, true],
        [0.5, false],
        [1, true],
        [1.5, true],
      ],
    });
    close(p.births(1.3), [0.5, 1.25]);
    close(p.births(2.2), [1.25, 1.5]);
  });
  test("track check: two cycles of a gated, stepped rate with bursts", () => {
    const p = one(
      {
        duration: 2,
        repeat: { count: 2, period: 3 },
        rate: {
          interpolation: "step",
          keys: [
            [0, 2],
            [1, 4],
            [2, 4],
          ],
        },
        activation: [
          [0, true],
          [1, false],
          [1.5, true],
          [2, false],
        ],
        bursts: [
          { t: 1, count: 1 },
          { t: 1.5, count: 1 },
        ],
        lifetime: 100,
        direction: [
          [0, [0, 0, 0]],
          [1, [0, 90, 0]],
          [2, [0, 180, 0]],
        ],
        velocity: [0, 0, 1],
      },
      { start: 0.5 },
    );
    const births = p.births(20).sort((a, b) => a - b);
    close(births, [1, 1.5, 2, 2.25, 2.5, 4, 4.5, 5, 5.25, 5.5]);
    const velocity = (birth: number) => {
      const q = p.at(birth + 1).find((x) => x.birth === birth) as Particle;
      return q.center;
    };
    close(velocity(1.5), [1, 0, 0]);
    close(velocity(2.5), [0, 0, -1]);
  });
  test("horizon and the last particle of a cycle", () => {
    const p = one(
      { duration: 2, rate: 1, lifetime: 1.25, repeat: { count: 2, period: 3 } },
      { start: 0.5 },
    );
    expect(p.ev.horizon).toBeCloseTo(6.75);
    expect(p.births(3.6)).toContain(2.5);
    expect(p.births(3.75)).not.toContain(2.5);
    expect(p.at(6.75)).toEqual([]);
  });
  test("an unbounded repeat answers a distant time directly", () => {
    const p = one({
      duration: 1,
      rate: 2,
      lifetime: 0.6,
      repeat: { count: "infinite", period: 1 },
    });
    expect(p.ev.horizon).toBeNull();
    close(p.births(1_000_000.6), [1_000_000.5], 6);
    expect((p.at(1_000_000.6)[0] as Particle).id).toContain(
      '1000000,"rate",1]',
    );
  });
});

describe("rejections", () => {
  const bad: [string, () => unknown][] = [
    ["negative rate", () => one({ duration: 1, rate: -1 })],
    ["zero lifetime", () => one({ ...burst, lifetime: 0 })],
    [
      "burst at the duration",
      () => one({ duration: 1, bursts: [{ t: 1, count: 1 }] }),
    ],
    [
      "track not covering the duration",
      () =>
        one({
          duration: 2,
          rate: [
            [0, 1],
            [1, 1],
          ],
        }),
    ],
    [
      "parallel area edges",
      () =>
        one({
          ...burst,
          spawn: {
            kind: "rect",
            origin: [0, 0, 0],
            edgeU: [1, 0, 0],
            edgeV: [2, 0, 0],
          },
        }),
    ],
    ["negative time", () => one(burst).at(-1)],
  ];
  for (const [name, run] of bad)
    test(name, () => {
      expect(run).toThrow();
    });
  test("zero opacity is allowed", () => {
    expect(one({ ...burst, opacity: 0 }).at(0).length).toBe(1);
  });
});
