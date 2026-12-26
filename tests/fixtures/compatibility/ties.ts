// Constructed depth cases (M0026). Seen from straight above, a surface's camera-axis depth is its
// height, so each case states its physical depths directly. With the range of `ties` one code is
// about 3.05 cm: heights of 10 and 11 cm share a code, 10 and 13 cm are one code apart.

import {
  type ChildInput,
  model,
  physicalAsset,
  production,
} from "ai-sprite-asset-bench/author";

export const COLORS = {
  low: "#C0392B",
  high: "#27AE60",
  alpha: "#2980B9",
  beta: "#F1C40F",
} as const;
export type Layer = keyof typeof COLORS;

export const PRIORITY: Readonly<Record<Layer, number>> = {
  low: 0,
  high: 1,
  alpha: 2,
  beta: 2,
};

/** Each case is a 40 x 40 cm square starting at x: [left edge cm, [layer, top cm][]]. */
export const CASES = {
  coincident: [
    0,
    [
      ["low", 10],
      ["high", 10],
    ],
  ],
  nearSameCode: [
    50,
    [
      ["low", 11],
      ["high", 10],
    ],
  ],
  adjacentCodes: [
    100,
    [
      ["low", 13],
      ["high", 10],
    ],
  ],
  equalPriority: [
    150,
    [
      ["beta", 10],
      ["alpha", 10],
    ],
  ],
} as const satisfies Record<
  string,
  readonly [number, readonly (readonly [Layer, number])[]]
>;

function cases(key: string, separate: boolean, reversed: boolean) {
  const order = <T>(items: readonly T[]): T[] =>
    reversed ? [...items].reverse() : [...items];
  const children: ChildInput[] = order(
    Object.entries(CASES).flatMap(([name, [x, surfaces]]) =>
      surfaces.map(([layer, top]) => ({
        key: `${name}_${layer}`,
        partition: separate ? layer : "all",
        inline: {
          pieces: [
            {
              key: "slab",
              minCm: [x, 0, 0] as const,
              sizeCm: [40, top, 40] as const,
              material: COLORS[layer],
            },
          ],
        },
      })),
    ),
  );
  return physicalAsset({
    key,
    model: model({
      key: `m0026_${key}`,
      partitions: separate
        ? order(Object.keys(COLORS) as Layer[]).map((name) => ({
            name,
            priority: PRIORITY[name],
          }))
        : [{ name: "all", priority: 0 }],
      children,
    }),
  });
}

export const layered = cases("layered", true, false);
export const reversed = cases("reversed", true, true);
export const collapsed = cases("collapsed", false, false);
export const collapsed_reversed = cases("collapsed_reversed", false, true);

const slab = (
  key: string,
  min: readonly [number, number, number],
  size: readonly [number, number, number],
  material: string,
): ChildInput => ({
  key,
  partition: key,
  inline: { pieces: [{ key: "slab", minCm: min, sizeCm: size, material }] },
});

/**
 * Two differently shaped boxes of separate partitions that share their top and front planes: the
 * surfaces coincide exactly while the renderer interpolates depth over different triangles.
 */
export const slant = physicalAsset({
  key: "slant",
  model: model({
    key: "m0026_slant",
    partitions: [
      { name: "low", priority: 0 },
      { name: "high", priority: 1 },
    ],
    children: [
      slab("low", [0, 0, 0], [200, 50, 100], COLORS.low),
      slab("high", [37, 0, 23], [91, 50, 77], COLORS.high),
    ],
  }),
});

export const ties = production({
  key: "ties",
  elevation: 90,
  views: [{ name: "top", azimuth: 0 }],
  pixelsPerUnit: 100,
  fps: 10,
  depthRange: [-1000, 1000],
  channels: ["color", "depth", "identity"],
});

export const oblique = production({
  key: "slant_oblique",
  elevation: 35,
  views: [{ name: "oblique", azimuth: 315 }],
  pixelsPerUnit: 64,
  fps: 10,
  depthRange: [-16, 16],
  channels: ["color", "depth"],
});
