// Review and resource profiles of the four particle references: front and a 35 degree oblique at
// 20 degrees elevation; identity and a tilted orientation for the static sprite resources.
import { particleProfile } from "ai-sprite-asset-bench/author";

const base = {
  elevation: 20,
  fps: 12,
  ambient: 0.72,
  lightingSpace: "world" as const,
  lights: [{ direction: [0.5, 0.8, 0.4] as const, intensity: 0.28 }],
  views: [
    { name: "front", azimuth: 0 },
    { name: "oblique", azimuth: 35 },
  ],
  orientations: [
    { name: "identity", rotation: [0, 0, 0] as const },
    { name: "tilted", rotation: [20, 35, 0] as const },
  ],
};

export const review = particleProfile({
  key: "review",
  ...base,
  pixelsPerUnit: 100,
});
export const closeup = particleProfile({
  key: "closeup",
  ...base,
  pixelsPerUnit: 128,
});
