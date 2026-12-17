import { defineModel, model, string } from "ai-sprite-asset-bench/author";

/** A bar handle with the two frames a hand needs: where it is gripped and where the wrist goes. */
export const barHandle = model({
  key: "bar_handle",
  pieces: [
    { key: "bar", sizeCm: [4, 8, 2], material: "#C9CDD2", minCm: [2, 0, 0] },
  ],
  regions: [
    { id: "grip", kind: "frame", role: "grip_frame", positionCm: [4, 4, 0] },
    { id: "wrist", kind: "frame", role: "hand_frame", positionCm: [4, 4, 4] },
  ],
});

/**
 * A 72 x 82 x 3 cm hinged leaf with its handle near the free edge: an ordinary reusable component.
 * It knows nothing about joints; the assembly that mounts it binds it.
 */
export const doorLeaf = defineModel(
  {
    wood: string({ default: "#B68D65" }),
    wear: string({ default: "#D9B98F" }),
  },
  (p) => ({
    pieces: [{ key: "panel", sizeCm: [72, 82, 3], material: p.wood }],
    children: [{ key: "handle", use: barHandle, positionCm: [62, 72, 3] }],
    regions: [
      {
        id: "face",
        kind: "planar_region",
        role: "panel_surface",
        positionCm: [0, 0, 3],
        sizeCm: [72, 82],
        stepCm: 1,
      },
    ],
    // asymmetric marks: a worn patch near the bottom hinge corner and one off-center stripe
    effects: [
      {
        region: "face",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [6, 8, 22, 18], color: p.wear },
      },
      {
        region: "face",
        use: "detailing.pattern",
        parameters: {
          kind: "fill",
          rect_cm: [44, 6, 48, 76],
          color: "#8C6440",
        },
      },
    ],
  }),
);
