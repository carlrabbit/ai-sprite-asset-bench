import {
  model,
  type PieceInput,
  type RegionInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const b = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const face = (
  id: string,
  positionCm: Vec3,
  sizeCm: readonly [number, number],
): RegionInput => ({
  id,
  kind: "planar_region",
  role: "exterior_surface",
  positionCm,
  sizeCm,
  stepCm: 1,
});

/**
 * A disc in plan around (cx, cz) built as stepped rows of 3 cm. With `inner` > 0 only the ring between
 * `inner` and `outer` is produced; with `inner` 0 the disc is solid. Rows are boxes, so the outline reads as
 * a circle at this scale without curved geometry.
 */
const steppedDisc = (
  name: string,
  cx: number,
  cz: number,
  outer: number,
  inner: number,
  y: number,
  h: number,
  material: string,
): PieceInput[] => {
  const step = 3;
  const out: PieceInput[] = [];
  let row = 0;
  for (let z = -outer; z < outer; z += step, row++) {
    const zc = z + step / 2;
    // Whole centimetres: the framework takes integer sizes and positions.
    const xo = Math.round(Math.sqrt(Math.max(0, outer * outer - zc * zc)));
    if (xo <= 0) continue;
    const inside = Math.abs(zc) < inner;
    const xi = inside
      ? Math.round(Math.sqrt(Math.max(0, inner * inner - zc * zc)))
      : 0;
    const spans: [number, number][] = inside
      ? [
          [cx - xo, cx - xi],
          [cx + xi, cx + xo],
        ]
      : [[cx - xo, cx + xo]];
    for (const [k, [x0, x1]] of spans.entries())
      if (x1 > x0)
        out.push(
          b(
            `${name}_${row}_${k}`,
            [x0, y, cz + z],
            [x1 - x0, h, step],
            material,
          ),
        );
  }
  return out;
};

/**
 * Rooftop condenser, 120x85x75 cm: raised feet, dark base, stepped casing with grille panels and a service
 * panel. The fan sits on the top face: a dark stepped recess inside a raised guard ring (outer radius 30 cm,
 * ring 4 cm thick, diameter about 71% of the 85 cm short face), with a central hub and four radial blades.
 */
export const condenser = model({
  key: "condenser",
  pieces: [
    ...(
      [
        [5, 5],
        [100, 5],
        [5, 65],
        [100, 65],
      ] as const
    ).map(([x, z], i) => b(`foot_${i}`, [x, 0, z], [15, 8, 15], "#303B3B")),
    b("base", [0, 8, 0], [120, 8, 85], "#76817E"),
    b("case", [4, 16, 4], [112, 40, 77], "#B1BAB4"),
    b("top_edge", [0, 56, 0], [120, 4, 85], "#C4CBC0"),
    // Fan centred at X 60, Z 42 on the top face (whole centimetres).
    ...steppedDisc("fan_floor", 60, 42, 26, 0, 60, 1, "#303B3B"),
    ...steppedDisc("fan_guard", 60, 42, 30, 26, 60, 4, "#303B3B"),
    ...steppedDisc("fan_hub", 60, 42, 6, 0, 60, 8, "#C4CBC0"),
    // Four radial blade silhouettes, 19 cm long from the hub towards the guard, muted metal.
    b("blade_x_pos", [66, 60, 39], [19, 3, 6], "#B8C2BE"),
    b("blade_x_neg", [35, 60, 39], [19, 3, 6], "#B8C2BE"),
    b("blade_z_pos", [57, 60, 48], [6, 3, 19], "#B8C2BE"),
    b("blade_z_neg", [57, 60, 17], [6, 3, 19], "#B8C2BE"),
    b("service_panel", [94, 18, 81], [20, 35, 3], "#8B9690"),
    b("service_handle", [100, 31, 84], [8, 3, 2], "#303B3B"),
    b("pipe_low", [116, 18, 15], [10, 5, 5], "#7A9290"),
    b("pipe_high", [116, 34, 15], [10, 5, 5], "#7A9290"),
  ],
  regions: [
    face("front_grille", [8, 20, 81], [82, 32]),
    { ...face("left_grille", [4, 20, 4], [77, 32]), quarterTurns: [0, 3, 0] },
    face("service_print", [94, 18, 84], [20, 35]),
  ],
  effects: [
    {
      region: "front_grille",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "v",
        width_cm: 2,
        period_cm: 4,
        color: "#303B3B",
      },
    },
    {
      region: "left_grille",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "v",
        width_cm: 2,
        period_cm: 4,
        color: "#303B3B",
      },
    },
    {
      region: "service_print",
      use: "detailing.text",
      parameters: {
        text: "AC",
        color: "#303B3B",
        origin_cm: [4, 23],
        scale: 1,
      },
    },
  ],
});
