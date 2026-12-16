import { fill, geometry, model } from "ai-sprite-asset-bench/author";

/** Bread loaf, 22x12x10 cm: stepped rounded crown, warm crust and a pale cut face (appearance only). */
const loafShape = geometry({
  key: "loaf_shape",
  size: [22, 12, 10],
  cellCm: 1,
  operations: [
    fill("#B77D3F", { from: [1, 0, 1], to: [20, 1, 8] }),
    fill("#C79554", { from: [0, 2, 0], to: [21, 7, 9] }),
    fill("#D6AA69", { from: [1, 8, 1], to: [20, 9, 8] }),
    fill("#E0B97B", { from: [2, 10, 2], to: [19, 11, 7] }),
  ],
});

export const loaf = model({
  key: "loaf",
  geometry: [loafShape],
  regions: [
    {
      id: "crown",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [2, 12, 8],
      sizeCm: [18, 6],
      stepCm: 1,
      frame: { up: "+y", front: "+z" },
    },
    {
      id: "cut_face",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [22, 2, 10],
      quarterTurns: [0, 1, 0],
      sizeCm: [10, 6],
      stepCm: 1,
    },
  ],
  effects: [
    {
      region: "crown",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "u",
        width_cm: 1,
        period_cm: 5,
        color: "#A96B37",
      },
    },
    {
      region: "cut_face",
      use: "detailing.pattern",
      parameters: { kind: "fill", rect_cm: [1, 1, 9, 5], color: "#E8C994" },
    },
  ],
});
