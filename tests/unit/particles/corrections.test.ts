// Regressions: emission thresholds without tolerance, bursts skipped as a whole, and validation
// of authored values before they are normalized.
import { describe, expect, test } from "bun:test";
import { generatedDefinitions } from "../../../src/author/origin";
import { particleEffect, particleVisual } from "../../../src/author/particles";
import {
  createEvaluator,
  type Particle,
} from "../../../src/particles/evaluate";
import { exact, toNumber } from "../../../src/particles/exact";
import { cycleOf } from "../../../src/particles/schedule";
import type { ResolvedEmitter } from "../../../src/particles/types";
import { emitterOf, flat, one } from "./oracles";
import { inline } from "./resolve";

/** The adjacent double above (`step` 1) or below (-1) a positive number. */
const adjacent = (x: number, step: 1 | -1): number => {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  view.setBigUint64(0, view.getBigUint64(0) + BigInt(step));
  return view.getFloat64(0);
};
const long = { lifetime: 100 };
const births = (spec: Parameters<typeof one>[0]) =>
  one({ ...long, ...spec }).births(50);

describe("emission thresholds", () => {
  test("below, at and above an integral count", () => {
    const at = (duration: number) => births({ duration, rate: 1 });
    expect(at(adjacent(3, -1))).toEqual([1, 2]);
    expect(at(3)).toEqual([1, 2, 3]);
    expect(at(adjacent(3, 1))).toEqual([1, 2, 3]);
    // a little more than rounding below is not rounded up either
    expect(at(3 - 10 * Number.EPSILON)).toEqual([1, 2]);
  });

  test("how the track is cut does not change the births", () => {
    const whole = births({ duration: 0.3, rate: 10 });
    const cut = births({
      duration: 0.3,
      rate: 10,
      activation: [
        [0, true],
        [0.1, true],
        [0.2, true],
        [0.3, true],
      ],
    });
    expect(whole.length).toBe(3);
    expect(cut).toEqual(whole);
    expect(cut.at(-1)).toBe(0.3);
  });

  test("a gate closing on a crossing earns it, one step earlier does not", () => {
    const closing = (t: number) =>
      births({
        duration: 4,
        rate: 1,
        activation: [
          [0, true],
          [t, false],
          [4, false],
        ],
      });
    expect(closing(2)).toEqual([1, 2]);
    expect(closing(adjacent(2, -1))).toEqual([1]);
    expect(closing(adjacent(2, 1))).toEqual([1, 2]);
  });

  test("a birth keeps its identity when the duration grows", () => {
    const ids = (duration: number) =>
      one({ ...long, duration, rate: 1 })
        .at(50)
        .map((p) => p.id);
    expect(ids(3).slice(0, 2)).toEqual(ids(adjacent(3, -1)));
  });

  test("rounding is to the nearest double, ties to even", () => {
    for (const x of [0, 1, 0.1, 2 ** 53 + 2, 5e-324, 1.5e308, -0.3])
      expect(toNumber(exact(x))).toBe(x);
    const above = { n: (1n << 53n) + 1n, d: 1n };
    expect(toNumber(above)).toBe(2 ** 53);
    expect(toNumber({ n: (1n << 53n) + 3n, d: 1n })).toBe(2 ** 53 + 4);
    expect(toNumber({ n: 1n, d: 3n })).toBe(1 / 3);
    expect(toNumber({ n: 1n << 1100n, d: 1n })).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("bursts", () => {
  const huge = 1e15;
  const stream = (p: ReturnType<typeof one>, t: number) =>
    p.at(t).map((x) => Number(JSON.parse(x.id)[5]));

  test("a gated burst is skipped but still numbered", () => {
    const p = one({
      duration: 2,
      activation: [
        [0, false],
        [1, true],
        [2, true],
      ],
      bursts: [
        { t: 0, count: huge },
        { t: 1, count: 2 },
      ],
    });
    expect(stream(p, 1)).toEqual([huge, huge + 1]);
  });

  test("a burst outside the living interval is skipped but still numbered", () => {
    const p = one({
      duration: 2,
      lifetime: 0.5,
      bursts: [
        { t: 0, count: huge },
        { t: 1, count: 2 },
        { t: 1.9, count: huge },
      ],
      repeat: { count: 2, period: 2 },
    });
    expect(stream(p, 1.2)).toEqual([huge, huge + 1]);
    expect(stream(p, 3.2)).toEqual([huge, huge + 1]);
  });

  test("ordinals beyond exact integers are refused", () => {
    const max = Number.MAX_SAFE_INTEGER;
    const emitter = (count: number) =>
      one({
        bursts: [
          { t: 0, count: max },
          { t: 0, count },
        ],
      }).bundle.emitters[0] as ResolvedEmitter;
    expect(() => cycleOf(emitter(0))).not.toThrow();
    expect(() => emitter(1)).toThrow("numbered exactly");
  });
});

const visualOf = (spec: Record<string, unknown>) =>
  inline(
    generatedDefinitions(() =>
      particleVisual({
        key: "v",
        sizeCm: 10,
        color: "#FFFFFF",
        ...spec,
      } as never),
    ),
    flat,
  ).bundle.visuals[0];
const emitterWith = (
  spec: Record<string, unknown>,
  instance: Record<string, unknown> = {},
) => {
  const effect = generatedDefinitions(() =>
    particleEffect({
      key: "fx",
      seed: 1,
      emitters: [
        {
          name: "a",
          emitter: emitterOf({
            bursts: [{ t: 0, count: 1 }],
            ...spec,
          } as never),
          ...instance,
        },
      ],
    }),
  );
  return inline(effect, flat).bundle;
};
const particle = (
  spec: Record<string, unknown>,
  t = 1,
  instance: Record<string, unknown> = {},
) => {
  const bundle = emitterWith(spec, instance);
  return createEvaluator(bundle, bundle.target.variantId).at(
    t,
    "o",
  )[0] as Particle;
};

describe("authored values", () => {
  const rejected: [string, () => unknown, string][] = [
    [
      "negative side and aspect",
      () => visualOf({ sizeCm: -10, aspect: [-1, -1, -1] }),
      "sizeCm must be a positive number",
    ],
    ["side as text", () => visualOf({ sizeCm: "10" }), "sizeCm must be"],
    ["zero side", () => visualOf({ sizeCm: 0 }), "sizeCm must be"],
    ["short aspect", () => visualOf({ aspect: [1, 1] }), "three finite"],
    ["negative aspect", () => visualOf({ aspect: [1, -1, 1] }), "positive"],
    ["aspect NaN", () => visualOf({ aspect: [1, NaN, 1] }), "three finite"],
    ["null aspect", () => visualOf({ aspect: null }), "is null"],
    [
      "short direction",
      () => emitterWith({ duration: 1, direction: [0, 90] }),
      "three finite",
    ],
    [
      "textual direction",
      () => emitterWith({ duration: 1, direction: ["0", 90, 0] }),
      "three finite",
    ],
    [
      "direction key with an extra part",
      () =>
        emitterWith({
          duration: 1,
          direction: [
            [0, [0, 0, 0]],
            [1, [0, 90, 0], 5],
          ],
        }),
      "[time, value]",
    ],
    [
      "infinite direction",
      () => emitterWith({ direction: [Infinity, 0, 0] }),
      "three finite",
    ],
    [
      "root false",
      () => emitterWith({}, { attachment: { instance: "x", root: false } }),
      "'root' is only ever true",
    ],
    [
      "root false beside an anchor",
      () =>
        emitterWith(
          {},
          { attachment: { instance: "x", anchor: "y", root: false } },
        ),
      "'root' is only ever true",
    ],
    [
      "attachment false",
      () => emitterWith({}, { attachment: false }),
      "expected an object",
    ],
    ["null scale", () => emitterWith({ scale: null }), "is null"],
    [
      "unknown burst field",
      () => emitterWith({ bursts: [{ t: 0, count: 1, delay: 1 }] }),
      "unknown field 'delay'",
    ],
    [
      "infinite period",
      () => emitterWith({ repeat: { count: 1, period: Infinity } }),
      "repeat.period",
    ],
  ];
  for (const [name, run, message] of rejected)
    test(name, () => {
      expect(run).toThrow(message);
    });

  test("large finite values are not limited", () => {
    const p = particle({ velocity: [1e15, 0, 0] });
    expect(p.center[0]).toBe(1e15);
    expect(visualOf({ sizeCm: 1e15 })?.size[0]).toBe(1e13);
    // edges this long are still recognized as independent
    emitterWith({
      spawn: {
        kind: "rect",
        origin: [0, 0, 0],
        edgeU: [1e200, 0, 0],
        edgeV: [0, 1e-200, 0],
      },
    });
  });

  test("results outside the number range are reported, not returned", () => {
    expect(() =>
      particle({ lifetime: 1e3, velocity: [1e308, 0, 0] }, 10),
    ).toThrow("position that is not finite");
    expect(() => particle({ scale: 1e308, curves: { scale: 10 } })).toThrow(
      "size that is not finite",
    );
  });
});
