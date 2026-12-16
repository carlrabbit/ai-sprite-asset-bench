import { model } from "ai-sprite-asset-bench/author";
import { piece, type Vec } from "./stock";

const chalkboard = model({
  key: "fresh_pavement_menu",
  pieces: [
    piece("front_panel", [0, 17, 26], [49, 59, 5], "#405747"),
    piece("back_panel", [0, 17, 6], [49, 59, 5], "#41594A"),
    piece("hinge", [0, 76, 6], [49, 5, 25], "#896949"),
    ...[0, 44].flatMap((x, i) => [
      piece(`front_foot_${i}`, [x, 0, 27], [5, 17, 5], "#926D4A"),
      piece(`back_foot_${i}`, [x, 0, 4], [5, 17, 5], "#926D4A"),
    ]),
    piece("tray", [3, 23, 31], [43, 3, 3], "#B9996A"),
  ],
  regions: [
    {
      id: "menu",
      kind: "planar_region",
      role: "signage_surface",
      positionCm: [0, 26, 31],
      sizeCm: [49, 49],
      stepCm: 1,
    },
  ],
  effects: [
    {
      region: "menu",
      use: "detailing.text",
      parameters: { text: "FRESH", origin_cm: [10, 32], color: "#EEDFC0" },
    },
    {
      region: "menu",
      use: "detailing.text",
      parameters: { text: "DAILY", origin_cm: [10, 13], color: "#B7C991" },
    },
  ],
});
export const exterior = model({
  key: "street_and_service",
  children: [
    {
      key: "bench",
      use: "model.street.slatted_bench",
      positionCm: [137, 0, 872],
    },
    ...[72, 315].map((x) => ({
      key: `planter_${x}`,
      use: "model.street.rimmed_planter",
      positionCm: [x, 0, 867] as Vec,
    })),
    { key: "menu", use: chalkboard, positionCm: [604, 0, 881] },
    ...[116, 170].map((x) => ({
      key: `bin_${x}`,
      use: "model.street.service_bin",
      positionCm: [x, 0, -94] as Vec,
    })),
    {
      key: "truck",
      use: "model.handling.hand_truck",
      positionCm: [440, 0, -75],
    },
  ],
});
