import {
  model,
  type PieceInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const pine = "#23594B";
const graphite = "#303B3B";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
export const shoppingBasket = model({
  key: "shopping_basket",
  pieces: [
    box("base", [0, 0, 0], [42, 2, 26], pine),
    ...(
      [
        [0, 0],
        [39, 0],
        [0, 23],
        [39, 23],
      ] as const
    ).map(([x, z], i) => box(`post_${i}`, [x, 2, z], [3, 22, 3], pine)),
    ...[5, 12, 19].flatMap((y, i) => [
      box(`slat_f_${i}`, [3, y, 24], [36, 3, 2], pine),
      box(`slat_b_${i}`, [3, y, 0], [36, 3, 2], pine),
      box(`slat_l_${i}`, [0, y, 3], [2, 3, 20], pine),
      box(`slat_r_${i}`, [40, y, 3], [2, 3, 20], pine),
    ]),
    box("rim_f", [0, 24, 24], [42, 3, 2], graphite),
    box("rim_b", [0, 24, 0], [42, 3, 2], graphite),
    box("rim_l", [0, 24, 2], [2, 3, 22], graphite),
    box("rim_r", [40, 24, 2], [2, 3, 22], graphite),
    box("handle_l", [1, 27, 11], [3, 3, 4], graphite),
    box("handle_r", [38, 27, 11], [3, 3, 4], graphite),
    box("handle_bar", [4, 28, 11], [34, 2, 4], graphite),
  ],
});
