// M0012 Step 1 research probe (not product code). Authored fixtures and INDEPENDENT expected
// colors: the oracle below is written as plain predicates over centimeter coordinates and does not
// call the product effect, grid or composition code.

import { type ModelSpec, model } from "../../../../../src/author/physical";
import { author } from "../../../../../src/authoring/asset";
import type { LoadedRegistry } from "../../../../../src/authoring/registry";

export const BASE = "#B0A090";
export const COARSE = "#D0A040";
export const MARK = "#603020";
export type RGB3 = [number, number, number];
export const rgb = (h: string): RGB3 => [
  Number.parseInt(h.slice(1, 3), 16),
  Number.parseInt(h.slice(3, 5), 16),
  Number.parseInt(h.slice(5, 7), 16),
];

type Effect = NonNullable<ModelSpec["effects"]>[number];
export type Order = "forward" | "reverse";

/** Asymmetric "F" in the 20 x 30 cm fine region, cell (i right, j up). */
export const isF = (i: number, j: number): boolean =>
  (i >= 2 && i < 4 && j >= 3 && j < 27) ||
  (i >= 4 && i < 16 && j >= 23 && j < 27) ||
  (i >= 4 && i < 10 && j >= 13 && j < 17);

const fRows = (w: number, h: number): string[] =>
  Array.from({ length: h }, (_, r) =>
    Array.from({ length: w }, (_, i) => (isF(i, h - 1 - r) ? "#" : ".")).join(
      "",
    ),
  );

/**
 * W: one 5 m x 3 m x 10 cm wall. coarse 60x60 cm @10 cm at U150 V110 (fills only its left 40 cm),
 * fine 20x30 cm @1 cm at U180 V120 (F mark), shade 10x10 cm @1 cm at U185 V125 (darken 32, which
 * depends on the color beneath it).
 */
export function wallSpec(
  order: Order,
  size: [number, number] = [500, 300],
): ModelSpec {
  const coarse: Effect = {
    region: "coarse",
    use: "detailing.pattern",
    parameters: { kind: "fill", rect_cm: [0, 0, 40, 60], color: COARSE },
  };
  const fine: Effect = {
    region: "fine",
    use: "detailing.pattern",
    parameters: {
      kind: "rows",
      rows: fRows(20, 30),
      symbols: { "#": MARK },
    },
  };
  const shade: Effect = {
    region: "shade",
    use: "detailing.wear",
    parameters: {
      seed: 1,
      intensity: 1,
      centers_cm: [[5, 5, 1000000000]],
      darken: 32,
    },
  };
  const region = (
    id: string,
    u: number,
    v: number,
    w: number,
    h: number,
    step: 1 | 10,
  ) => ({
    id,
    kind: "planar_region" as const,
    role: "exterior_surface",
    positionCm: [u, v, 10] as [number, number, number],
    sizeCm: [w, h] as [number, number],
    stepCm: step,
    targets: ["wall"],
  });
  return {
    regions: [
      region("coarse", 150, 110, 60, 60, 10),
      region("fine", 180, 120, 20, 30, 1),
      region("shade", 185, 125, 10, 10, 1),
    ],
    children: [
      {
        key: "wall",
        use: "model.block",
        parameters: { size_cm: [size[0], size[1], 10], material: BASE },
      },
    ],
    effects:
      order === "forward" ? [coarse, fine, shade] : [shade, fine, coarse],
  };
}

/** Independent expected color of the wall front at cm sample (U, V). */
export function wallExpected(order: Order, U: number, V: number): RGB3 {
  const inCoarse = U >= 150 && U < 190 && V >= 110 && V < 170;
  const inF =
    U >= 180 && U < 200 && V >= 120 && V < 150 && isF(U - 180 | 0, V - 120 | 0);
  const inShade = U >= 185 && U < 195 && V >= 125 && V < 135;
  const dark = (c: RGB3): RGB3 => [c[0] - 32, c[1] - 32, c[2] - 32];
  let c = rgb(BASE);
  if (order === "forward") {
    if (inCoarse) c = rgb(COARSE);
    if (inF) c = rgb(MARK);
    if (inShade) c = dark(c);
  } else {
    if (inShade) c = dark(c);
    if (inF) c = rgb(MARK);
    if (inCoarse) c = rgb(COARSE);
  }
  return c;
}

/**
 * Wall W cut into axis-aligned boxes along the region boundaries (emulates candidate "derived
 * cuboid segmentation" with the unchanged product face-patch path). Columns at the U cuts, each
 * split at the V cuts, so neighbouring columns meet with T-junction-producing edges.
 */
export function segmentedWallSpec(order: Order): ModelSpec {
  const whole = wallSpec(order);
  const cuts: [number, number[]][] = [
    [0, [0, 300]],
    [150, [0, 110, 170, 300]],
    [180, [0, 110, 120, 150, 170, 300]],
    [200, [0, 110, 170, 300]],
    [210, [0, 300]],
    [500, []],
  ];
  const children: NonNullable<ModelSpec["children"]>[number][] = [];
  for (let c = 0; c < cuts.length - 1; c++) {
    const [u0, vs] = cuts[c] as [number, number[]];
    const u1 = (cuts[c + 1] as [number, number[]])[0];
    for (let r = 0; r + 1 < vs.length; r++) {
      const v0 = vs[r] as number;
      const v1 = vs[r + 1] as number;
      children.push({
        key: `s${c}_${r}`,
        use: "model.block",
        parameters: { size_cm: [u1 - u0, v1 - v0, 10], material: BASE },
        positionCm: [u0, v0, 0],
      });
    }
  }
  return {
    ...whole,
    regions: (whole.regions ?? []).map((r) => ({
      ...r,
      targets: children.map((c) => c.key),
    })),
    children,
  };
}

/**
 * S: two independently configured 60 x 40 cm panels, each made of two neighbouring cuboids (seam
 * at u=25) with a 1 cm patch across the seam and an opaque occluder in front; the second panel is
 * turned 180 degrees.
 */
export function seamSpec(): ModelSpec {
  const panel = (color: string, mark: string): ModelSpec => ({
    regions: [
      {
        id: "p",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [10, 10, 10],
        sizeCm: [30, 20],
        stepCm: 1,
        targets: ["l", "r"],
      },
    ],
    children: [
      {
        key: "l",
        use: "model.block",
        parameters: { size_cm: [25, 40, 10], material: BASE },
      },
      {
        key: "r",
        use: "model.block",
        parameters: { size_cm: [35, 40, 10], material: BASE },
        positionCm: [25, 0, 0],
      },
      {
        key: "occluder",
        use: "model.block",
        parameters: { size_cm: [8, 8, 3], material: "#2040C0" },
        positionCm: [20, 12, 14],
      },
    ],
    effects: [
      {
        region: "p",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [0, 0, 24, 14], color },
      },
      {
        region: "p",
        use: "detailing.pattern",
        parameters: {
          kind: "rows",
          rows: fRows(30, 20),
          symbols: { "#": mark },
        },
      },
    ],
  });
  return {
    children: [
      { key: "a", inline: panel(COARSE, MARK) },
      {
        key: "b",
        inline: panel("#308050", "#F0F0F0"),
        positionCm: [140, 0, 0],
        quarterTurns: [0, 2, 0],
      },
    ],
  };
}

export const authorFixture = (
  reg: LoadedRegistry,
  name: string,
  spec: ModelSpec,
) => author(reg, { name, use: model({ key: name, ...spec }) });
