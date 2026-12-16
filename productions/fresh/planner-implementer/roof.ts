import { model } from "ai-sprite-asset-bench/author";
import { piece } from "./stock";

const rim = "#777D70",
  cap = "#ADA991",
  flashing = "#687468";
export const roof = model({
  key: "roof_assembly",
  pieces: [
    piece("roof_deck", [0, 325, 0], [1000, 20, 800], "#4A514B"),
    piece("rear_parapet", [0, 345, 0], [1000, 42, 20], rim),
    piece("front_parapet", [0, 345, 780], [1000, 42, 20], rim),
    piece("west_parapet", [0, 345, 20], [20, 42, 760], rim),
    piece("east_parapet", [980, 345, 20], [20, 42, 760], rim),
    piece("front_coping", [-3, 387, 777], [1006, 8, 26], cap),
    piece("rear_coping", [-3, 387, -3], [1006, 8, 26], cap),
    piece("west_coping", [-3, 387, 23], [26, 8, 754], cap),
    piece("east_coping", [977, 387, 23], [26, 8, 754], cap),
    piece("west_flashing", [20, 345, 20], [13, 4, 760], flashing),
    piece("east_flashing", [967, 345, 20], [13, 4, 760], flashing),
    piece("front_flashing", [33, 345, 767], [934, 4, 13], flashing),
    piece("rear_flashing", [33, 345, 20], [934, 4, 13], flashing),
    piece("scupper_box", [926, 345, 19], [32, 15, 15], "#6F7C72"),
    piece("scupper_pipe", [937, 345, 0], [15, 11, 19], "#758477"),
    piece("hatch_curb", [178, 345, 325], [87, 20, 85], "#7E887A"),
    piece("hatch_lid", [174, 365, 321], [95, 6, 93], "#A7AA96"),
    piece("hatch_flange", [170, 345, 317], [103, 3, 101], "#647168"),
    piece("hatch_inset", [179, 371, 326], [85, 2, 83], "#929F91"),
    piece("hatch_handle", [250, 373, 353], [5, 5, 23], "#5C6E64"),
    ...[220, 445, 670].flatMap((x) =>
      [322, 563].map((z) =>
        piece(`strip_light_${x}_${z}`, [x, 318, z], [120, 7, 22], "#E2DBBF"),
      ),
    ),
  ],
  regions: [
    {
      id: "membrane",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [20, 345, 780],
      quarterTurns: [3, 0, 0],
      sizeCm: [960, 760],
      stepCm: 1,
    },
    ...[0, 1].map((i) => ({
      id: `cap_${i}`,
      kind: "planar_region" as const,
      role: "exterior_surface",
      positionCm: [-3, 395, i === 0 ? 23 : 803] as [number, number, number],
      quarterTurns: [3, 0, 0] as [number, number, number],
      sizeCm: [1006, 26] as [number, number],
      stepCm: 1 as const,
    })),
  ],
  effects: [
    {
      region: "membrane",
      use: "detailing.variation",
      parameters: { seed: 40, amplitude: 4, feature_cm: [85, 90] },
    },
    {
      region: "membrane",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        width_cm: 3,
        period_cm: 79,
        color: "#606C61",
      },
    },
    {
      region: "membrane",
      use: "detailing.pattern",
      parameters: {
        kind: "fill",
        rect_cm: [563, 500, 700, 535],
        color: "#586255",
      },
    },
    ...[0, 1].map((i) => ({
      region: `cap_${i}`,
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        width_cm: 2,
        period_cm: 101,
        color: "#848775",
      },
    })),
  ],
});
