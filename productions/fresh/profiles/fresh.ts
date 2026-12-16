// The common FRESH publication profile of the M0014 production brief, unchanged.
import { production } from "ai-sprite-asset-bench/author";

export const freshGame = production({
  key: "fresh_game",
  elevation: 45,
  views: [
    { name: "front", azimuth: 0 },
    { name: "left", azimuth: 90 },
    { name: "back", azimuth: 180 },
    { name: "right", azimuth: 270 },
  ],
  pixelsPerUnit: 32,
  fps: 1,
  depthRange: [-30, 30],
  lightingSpace: "world",
  ambient: 0.6,
  lights: [{ direction: [0.55, 0.75, 0.45], intensity: 0.5 }],
  channels: ["color", "depth"],
});
