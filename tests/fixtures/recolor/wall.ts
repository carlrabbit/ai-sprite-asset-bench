// A wall of two adjacent 10 cm halves, for material identity tests: one half names its material,
// the other takes it through a slot.

import {
  type MaterialInput,
  model,
  physicalAsset,
  slot,
} from "ai-sprite-asset-bench/author";

export function wall(key: string, left: MaterialInput, right: MaterialInput) {
  const half = (name: string, x: number, use: MaterialInput) => ({
    key: name,
    minCm: [x, 0, 0] as const,
    sizeCm: [10, 20, 10] as const,
    material: use,
  });
  return physicalAsset({
    key,
    model: model({
      key: `recolor_${key}`,
      materials: { right },
      children: [
        {
          key: "slab",
          inline: {
            materials: { right },
            pieces: [half("left", -10, left), half("right", 0, slot("right"))],
          },
        },
      ],
    }),
  });
}
