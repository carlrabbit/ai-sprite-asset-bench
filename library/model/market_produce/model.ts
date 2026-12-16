import { choice, defineModel, string } from "ai-sprite-asset-bench/author";

/** Small individually useful fruit with recognizable stepped silhouette and separate stem. */
export const marketProduce = defineModel(
  {
    kind: choice(["apple", "pear", "citrus"] as const, {
      default: "apple",
      description: "Fruit silhouette.",
    }),
    color: string({ default: "#B94738", description: "Fruit skin color." }),
    leaf_color: string({
      default: "#507249",
      description: "Stem and leaf color.",
    }),
  },
  ({ kind, color, leaf_color }) => {
    const pieces =
      kind === "pear"
        ? [
            {
              key: "lower",
              minCm: [1, 0, 1] as const,
              sizeCm: [8, 5, 8] as const,
              material: color,
            },
            {
              key: "shoulder",
              minCm: [2, 5, 2] as const,
              sizeCm: [6, 4, 6] as const,
              material: color,
            },
            {
              key: "neck",
              minCm: [3, 9, 3] as const,
              sizeCm: [4, 3, 4] as const,
              material: color,
            },
            {
              key: "stem",
              minCm: [3, 12, 3] as const,
              sizeCm: [2, 2, 2] as const,
              material: leaf_color,
            },
          ]
        : [
            {
              key: "body",
              minCm: [1, 1, 1] as const,
              sizeCm: [8, 8, 8] as const,
              material: color,
            },
            {
              key: "shoulder",
              minCm: [2, 9, 2] as const,
              sizeCm: [6, 2, 6] as const,
              material: color,
            },
            {
              key: "crown",
              minCm: [3, 11, 3] as const,
              sizeCm: [4, 2, 4] as const,
              material: color,
            },
            {
              key: "stem",
              minCm: [4, 13, 4] as const,
              sizeCm: [2, 2, 2] as const,
              material: leaf_color,
            },
          ];
    return {
      pieces,
      intent: { purpose: `${kind} fruit for produce display or market stock` },
    };
  },
);
