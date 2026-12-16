import {
  model,
  type PieceInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const cream = "#E8DFC8";
const graphite = "#303B3B";
const metal = "#A6B1B0";
const glass = "#64858B";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
export const roof = model({
  key: "roof",
  pieces: [
    box("deck_w", [0, 325, 0], [360, 20, 800], "#535A59"),
    box("deck_e", [480, 325, 0], [520, 20, 800], "#535A59"),
    box("deck_n", [360, 325, 0], [120, 20, 390], "#535A59"),
    box("deck_s", [360, 325, 570], [120, 20, 230], "#535A59"),
    box("parapet_front", [0, 345, 785], [1000, 45, 15], cream),
    box("parapet_back", [0, 345, 0], [1000, 45, 15], cream),
    box("parapet_west", [0, 345, 15], [15, 45, 770], cream),
    box("parapet_east", [985, 345, 15], [15, 45, 770], cream),
    box("coping_front", [-3, 390, 782], [1006, 5, 21], "#828D8A"),
    box("coping_back", [-3, 390, -3], [1006, 5, 21], "#828D8A"),
    box("coping_west", [-3, 390, 18], [21, 5, 764], "#828D8A"),
    box("coping_east", [982, 390, 18], [21, 5, 764], "#828D8A"),
    box("curb_w", [360, 325, 390], [10, 35, 180], graphite),
    box("curb_e", [470, 325, 390], [10, 35, 180], graphite),
    box("curb_n", [370, 325, 390], [100, 35, 10], graphite),
    box("curb_s", [370, 325, 560], [100, 35, 10], graphite),
    box("sky_frame_w", [365, 360, 395], [6, 8, 170], metal),
    box("sky_frame_e", [469, 360, 395], [6, 8, 170], metal),
    box("sky_frame_n", [371, 360, 395], [98, 8, 6], metal),
    box("sky_frame_s", [371, 360, 559], [98, 8, 6], metal),
    box("skylight_glazing", [370, 368, 400], [100, 5, 160], glass),
    box("skylight_bar", [417, 373, 401], [5, 3, 158], graphite),
    ...(
      [
        [200, 200],
        [500, 200],
        [200, 560],
        [550, 560],
      ] as const
    ).flatMap(([x, z], i) => [
      box(`light_housing_${i}`, [x, 317, z], [100, 8, 25], graphite),
      box(`light_diffuser_${i}`, [x + 4, 314, z + 3], [92, 3, 19], "#F5EDD1"),
    ]),
  ],
  regions: [
    {
      id: "membrane",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [15, 345, 785],
      sizeCm: [970, 770],
      stepCm: 10,
      frame: { up: "+y", front: "+z" },
    },
  ],
  effects: [
    {
      region: "membrane",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "u",
        width_cm: 10,
        period_cm: 100,
        color: "#606765",
      },
    },
    {
      region: "membrane",
      use: "detailing.variation",
      parameters: { seed: 25, amplitude: 4, feature_cm: [40, 40] },
    },
  ],
});

export const roofEquipment = model({
  key: "roof_equipment",
  children: [
    { key: "ac_a", use: "model.roof_condenser", positionCm: [665, 345, 115] },
    { key: "ac_b", use: "model.roof_condenser", positionCm: [665, 345, 245] },
    { key: "vent", use: "model.capped_roof_vent", positionCm: [120, 345, 610] },
  ],
  pieces: [
    box("pipe_run_a", [790, 363, 130], [15, 5, 5], "#7A9290"),
    box("pipe_run_b", [790, 379, 130], [15, 5, 5], "#7A9290"),
    box("conduit_a", [800, 345, 130], [5, 18, 5], "#7A9290"),
    box("conduit_b", [800, 345, 130], [5, 5, 150], "#7A9290"),
    box("pipe_saddle_a", [793, 345, 180], [19, 4, 10], graphite),
    box("pipe_saddle_b", [793, 345, 245], [19, 4, 10], graphite),
  ],
});
