import { production } from "ai-sprite-asset-bench/author";

/**
 * Review and publication profile of the motion references: side, front and oblique views at a
 * fixed scale, so that every clip of one asset registers on the same pixel lattice.
 */
export const review = production({
  key: "motion_review",
  elevation: 25,
  views: [
    { name: "side", azimuth: 90 },
    { name: "front", azimuth: 0 },
    { name: "oblique", azimuth: 45 },
  ],
  pixelsPerUnit: 80,
  fps: 16,
  depthRange: [-4, 4],
  lightingSpace: "world",
  ambient: 0.65,
  lights: [{ direction: [0.4, 0.8, 0.6], intensity: 0.35 }],
  channels: ["color", "depth"],
});
