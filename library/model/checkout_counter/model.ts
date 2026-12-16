import {
  model,
  type PieceInput,
  type RegionInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const pine = "#23594B";
const graphite = "#303B3B";
const oak = "#B98C52";
const cream = "#E8DFC8";
const metal = "#A6B1B0";
const rail = "#DDA34D";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const surface = (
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
export const checkout = model({
  key: "checkout",
  pieces: [
    box("plinth", [5, 0, 5], [110, 10, 55], graphite),
    box("cabinet", [0, 10, 0], [120, 78, 65], pine),
    box("worktop", [0, 88, 0], [120, 4, 65], oak),
    box("belt", [10, 92, 18], [65, 2, 42], graphite),
    box("belt_rail_left", [7, 92, 18], [3, 3, 42], metal),
    box("belt_rail_right", [75, 92, 18], [3, 3, 42], metal),
    box("scanner", [80, 92, 24], [20, 2, 12], metal),
    box("scanner_glass", [83, 94, 26], [14, 1, 8], "#50615D"),
    box("register_stem", [91, 92, 4], [10, 18, 8], graphite),
    box("register_head", [81, 110, 4], [30, 20, 5], graphite),
    // Register faces cashier (-Z), screen is 1cm projecting plate on backside.
    box("register_display", [84, 113, 3], [24, 14, 1], "#719891"),
    box("reader", [101, 92, 43], [10, 5, 16], graphite),
    box("reader_display", [103, 97, 46], [6, 1, 5], "#93B4A7"),
    box("drawer_handle", [84, 61, -2], [18, 4, 2], metal),
  ],
  regions: [
    surface("customer_panel", [0, 10, 65], [120, 78]),
    {
      ...surface("cashier_panel", [120, 10, 0], [120, 78]),
      quarterTurns: [0, 2, 0],
    },
  ],
  effects: [
    {
      region: "customer_panel",
      use: "detailing.pattern",
      parameters: { kind: "fill", rect_cm: [4, 4, 116, 8], color: rail },
    },
    {
      region: "customer_panel",
      use: "detailing.text",
      parameters: {
        text: "CHECKOUT",
        color: cream,
        origin_cm: [10, 35],
        scale: 2,
      },
    },
    {
      region: "cashier_panel",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "v",
        width_cm: 1,
        period_cm: 22,
        color: graphite,
      },
    },
  ],
});
