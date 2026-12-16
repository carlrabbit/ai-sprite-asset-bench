import { production } from "ai-sprite-asset-bench/author";
export const freshInspection = production({
  key: "fresh_inspection",
  elevation: 45,
  views: [{ name: "front_left", azimuth: 45 }],
  pixelsPerUnit: 32,
  fps: 1,
  depthRange: [-30, 30],
  lightingSpace: "world",
  ambient: 0.6,
  lights: [{ direction: [0.55, 0.75, 0.45], intensity: 0.5 }],
  channels: ["color", "depth"],
});
