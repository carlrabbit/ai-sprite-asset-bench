import { choice, defineModel, string } from "ai-sprite-asset-bench/author";
import { appleShape, citrusShape, pearShape } from "./geometry";

/** Fresh individual produce with distinct apple, pear and squat citrus silhouettes. */
export const marketProduce = defineModel(
  {
    kind: choice(["apple", "pear", "citrus"] as const, {
      default: "apple",
      description: "Fruit silhouette.",
    }),
    color: string({ default: "#B94738", description: "Fruit skin color." }),
    leaf_color: string({
      default: "#507249",
      description: "Stem or citrus blossom-scar color.",
    }),
  },
  ({ kind, color, leaf_color }) => ({
    materials: { skin: color, leaf: leaf_color },
    geometry: [
      kind === "apple" ? appleShape : kind === "pear" ? pearShape : citrusShape,
    ],
    intent: { purpose: `${kind} fruit for produce display or market stock` },
  }),
);
