// The configuration a game consumer reported for the escarpment (issue #35), kept apart from the
// assets and selected with `--profile-source`: 32 px/m, elevation 35, azimuth 315, depth [-16, 16].

import { production } from "ai-sprite-asset-bench/author";

export const consumer = production({
  key: "consumer",
  elevation: 35,
  views: [{ name: "oblique", azimuth: 315 }],
  pixelsPerUnit: 32,
  fps: 10,
  depthRange: [-16, 16],
  lightingSpace: "world",
  ambient: 0.5,
  lights: [{ direction: [-0.35, 0.8, 0.5], intensity: 0.55 }],
  channels: ["color", "depth", "identity"],
});
