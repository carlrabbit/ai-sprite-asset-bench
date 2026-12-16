import { defineModel, integer, string } from "ai-sprite-asset-bench/author";

type V = [number, number, number];
const part = (key: string, minCm: V, sizeCm: V, material: string) => ({
  key,
  minCm,
  sizeCm,
  material,
});
const shelves = [
  { y: 32, z: 58 },
  { y: 71, z: 55 },
  { y: 110, z: 51 },
  { y: 149, z: 47 },
];
export const asset = defineModel(
  {
    width_cm: integer({ default: 100, min: 86, max: 145 }),
    body: string({ default: "#4D6765" }),
    header: string({ default: "CHILLED" }),
  },
  ({ width_cm: w, body, header }) => ({
    pieces: [
      part("compressor", [0, 0, 0], [w, 23, 60], body),
      part("vent_recess", [5, 4, 60], [w - 10, 15, 1], "#263735"),
      ...[6, 10, 14, 18].map((y) =>
        part(`vent_vane_${y}`, [7, y, 61], [w - 14, 1, 1], "#81918D"),
      ),
      part("intake_surround", [0, 23, 0], [w, 6, 60], "#ADBCB3"),
      part("chilled_back", [5, 29, 0], [w - 10, 151, 7], "#B3CABF"),
      ...[0, w - 5].flatMap((x, i) => [
        part(`cheek_${i}`, [x, 29, 0], [5, 151, 35], body),
        part(`cheek_lower_${i}`, [x, 29, 35], [5, 37, 25], body),
        part(`cheek_middle_${i}`, [x, 66, 35], [5, 51, 13], body),
        part(`cheek_upper_${i}`, [x, 117, 35], [5, 63, 7], body),
      ]),
      part("hood", [0, 180, 0], [w, 20, 58], body),
      part("header_panel", [3, 182, 58], [w - 6, 15, 2], "#466A67"),
      part("lamp", [7, 177, 49], [w - 14, 3, 6], "#E3EFE1"),
      ...shelves.flatMap(({ y, z }, i) => [
        part(`deck_${i}`, [5, y - 3, 7], [w - 10, 3, z - 7], "#EBEBDD"),
        part(`guard_${i}`, [5, y - 2, z], [w - 10, 5, 2], "#818F87"),
      ]),
    ],
    regions: [
      {
        id: "header",
        kind: "planar_region",
        role: "signage_surface",
        positionCm: [3, 182, 60],
        sizeCm: [w - 6, 15],
        stepCm: 1,
      },
      ...shelves.map(({ y, z }, i) => ({
        id: `tier_${i}`,
        kind: "box" as const,
        role: "storage_volume",
        positionCm: [6, y, z] as V,
        frame: { up: "+y", front: "+z" } as const,
        sizeCm: [w - 12, z - 7, i === 3 ? 28 : 36] as V,
        support: true,
      })),
    ],
    effects: [
      {
        region: "header",
        use: "detailing.text",
        parameters: { text: header, origin_cm: [8, 4], color: "#ECF3DB" },
      },
    ],
  }),
);
