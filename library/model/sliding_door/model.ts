import { defineModel, string } from "ai-sprite-asset-bench/author";

/**
 * A 180 x 210 cm pocket sliding door: an open bay (x -90..0) and a fixed pocket (x 0..90). The
 * leaf runs between the rails and slides into the pocket along +X.
 */
export const slidingDoor = defineModel(
  {
    frame_color: string({ default: "#5C636B" }),
    leaf_color: string({ default: "#7FA3B0" }),
  },
  (p) => {
    const box = (
      key: string,
      min: readonly [number, number, number],
      max: readonly [number, number, number],
      material: string,
    ) => ({
      key,
      minCm: min,
      sizeCm: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] as const,
      material,
    });
    return {
      partitions: [
        { name: "frame", priority: 0 },
        { name: "leaf", priority: 1 },
      ],
      children: [
        {
          key: "frame",
          partition: "frame",
          inline: {
            pieces: [
              box("jamb_open", [-90, 0, -4], [-88, 210, 8], p.frame_color),
              box("jamb_pocket", [88, 0, -4], [90, 210, 8], p.frame_color),
              box("rail_bottom", [-88, 0, -4], [88, 4, 8], p.frame_color),
              box("rail_top", [-88, 206, -4], [88, 210, 8], p.frame_color),
              box("pocket_back", [2, 4, -4], [88, 206, -1], p.frame_color),
              box("pocket_front", [2, 4, 5], [88, 206, 8], p.frame_color),
            ],
          },
        },
        {
          key: "leaf",
          partition: "leaf",
          inline: {
            pieces: [
              box("panel", [-88, 4, 0], [-2, 206, 4], p.leaf_color),
              box("pull", [-16, 96, 4], [-12, 116, 6], "#D8D2C4"),
            ],
            regions: [
              {
                id: "face",
                kind: "planar_region",
                role: "panel_surface",
                positionCm: [-88, 4, 4],
                sizeCm: [86, 202],
                stepCm: 1,
              },
            ],
            effects: [
              {
                region: "face",
                use: "detailing.pattern",
                parameters: {
                  kind: "fill",
                  rect_cm: [8, 150, 30, 160],
                  color: "#E8EEF0",
                },
              },
            ],
          },
        },
      ],
    };
  },
);
