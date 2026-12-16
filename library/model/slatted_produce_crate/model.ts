import {
  bool,
  defineModel,
  type PieceInput,
  type RegionInput,
  string,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const oak = "#B98C52";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const support = (
  id: string,
  positionCm: Vec3,
  sizeCm: Vec3,
  front: "+z" | "-z" = "+z",
): RegionInput => ({
  id,
  kind: "box",
  role: "storage_volume",
  positionCm,
  sizeCm,
  support: true,
  frame: { up: "+y", front },
});
export const produceCrate = defineModel(
  {
    wood_color: string({ default: oak }),
    frame_color: string({ default: "#71593C" }),
    display_insert: bool({ default: false }),
  },
  (p) => ({
    pieces: [
      box("bottom", [0, 0, 0], [60, 2, 40], p.wood_color),
      ...(
        [
          [0, 0],
          [56, 0],
          [0, 36],
          [56, 36],
        ] as const
      ).map(([x, z], i) =>
        box(`post_${i}`, [x, 2, z], [4, 16, 4], p.frame_color),
      ),
      ...[3, 11].flatMap((y, i) => [
        box(`front_${i}`, [4, y, 38], [52, 5, 2], p.wood_color),
        box(`back_${i}`, [4, y, 0], [52, 5, 2], p.wood_color),
        box(`left_${i}`, [0, y, 4], [2, 5, 32], p.wood_color),
        box(`right_${i}`, [58, y, 4], [2, 5, 32], p.wood_color),
      ]),
      ...(p.display_insert
        ? [
            box("raised_insert", [4, 10, 4], [52, 2, 32], p.frame_color),
            box("insert_support_l", [4, 2, 4], [4, 8, 32], p.frame_color),
            box("insert_support_r", [52, 2, 4], [4, 8, 32], p.frame_color),
          ]
        : []),
    ],
    regions: [
      support(
        "contents",
        [4, p.display_insert ? 12 : 2, 36],
        [52, 32, p.display_insert ? 17 : 14],
      ),
    ],
  }),
);
