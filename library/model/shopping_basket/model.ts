import {
  model,
  type PieceInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const b = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });

/** Shopping basket, 42x26x30 cm: open rim, slatted sides with gaps, folded upright handle. */
export const shoppingBasket = model({
  key: "shopping_basket",
  pieces: [
    b("base", [0, 0, 0], [42, 2, 26], "#23594B"),
    ...(
      [
        [0, 0],
        [39, 0],
        [0, 23],
        [39, 23],
      ] as const
    ).map(([x, z], i) => b(`post_${i}`, [x, 2, z], [3, 22, 3], "#23594B")),
    ...[5, 12, 19].flatMap((y, i) => [
      b(`slat_f_${i}`, [3, y, 24], [36, 3, 2], "#23594B"),
      b(`slat_b_${i}`, [3, y, 0], [36, 3, 2], "#23594B"),
      b(`slat_l_${i}`, [0, y, 3], [2, 3, 20], "#23594B"),
      b(`slat_r_${i}`, [40, y, 3], [2, 3, 20], "#23594B"),
    ]),
    b("rim_f", [0, 24, 24], [42, 3, 2], "#303B3B"),
    b("rim_b", [0, 24, 0], [42, 3, 2], "#303B3B"),
    b("rim_l", [0, 24, 2], [2, 3, 22], "#303B3B"),
    b("rim_r", [40, 24, 2], [2, 3, 22], "#303B3B"),
    b("handle_l", [1, 27, 11], [3, 3, 4], "#303B3B"),
    b("handle_r", [38, 27, 11], [3, 3, 4], "#303B3B"),
    b("handle_bar", [4, 28, 11], [34, 2, 4], "#303B3B"),
  ],
});
