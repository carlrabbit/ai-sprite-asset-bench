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

/** Roof exhaust vent, 45 x 130 cm: flashing, tall stack, spacer legs and a capped hood wider than the stack. */
export const roofVent = model({
  key: "roof_vent",
  pieces: [
    b("flashing", [0, 0, 0], [45, 3, 45], "#A6B1B0"),
    b("stack", [8, 3, 8], [29, 106, 29], "#778580"),
    b("flange", [5, 109, 5], [35, 4, 35], "#303B3B"),
    ...(
      [
        [7, 7],
        [34, 7],
        [7, 34],
        [34, 34],
      ] as const
    ).map(([x, z], i) => b(`spacer_${i}`, [x, 113, z], [4, 9, 4], "#A6B1B0")),
    b("hood", [2, 122, 2], [41, 4, 41], "#A5ADAA"),
    b("hood_top", [7, 126, 7], [31, 4, 31], "#C1C7BE"),
  ],
});
