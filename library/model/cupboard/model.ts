import { defineModel, string } from "ai-sprite-asset-bench/author";
import { doorLeaf } from "./door_leaf";

/**
 * An 80 x 90 x 46 cm cupboard: a fixed carcass with one shelf and one hinged leaf on the front
 * (+Z). The hinge line is at x = -36, z = 22.5.
 */
export const cupboard = defineModel(
  { wood: string({ default: "#9A7150" }) },
  (p) => {
    const board = (
      key: string,
      min: readonly [number, number, number],
      max: readonly [number, number, number],
    ) => ({
      key,
      minCm: min,
      sizeCm: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] as const,
      material: p.wood,
    });
    return {
      partitions: [
        { name: "carcass", priority: 0 },
        { name: "leaf", priority: 1 },
      ],
      children: [
        {
          key: "carcass",
          partition: "carcass",
          inline: {
            pieces: [
              board("back", [-40, 0, -23], [40, 90, -20]),
              board("left", [37, 0, -20], [40, 90, 23]),
              board("right", [-40, 0, -20], [-37, 90, 23]),
              board("bottom", [-37, 0, -20], [37, 3, 23]),
              board("top", [-37, 87, -20], [37, 90, 23]),
              board("shelf", [-37, 43, -20], [37, 46, 20]),
            ],
          },
        },
        {
          key: "door",
          use: doorLeaf,
          positionCm: [-36, 4, 23],
          partition: "leaf",
        },
      ],
    };
  },
);
