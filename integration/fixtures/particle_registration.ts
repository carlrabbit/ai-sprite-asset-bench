// The consumer side of a baked effect: the valve composition with a physical production profile on
// the lattice and lighting of the `closeup` particle profile, so that physical sprites and baked
// frames register pixel for pixel.
import { production } from "ai-sprite-asset-bench/author";

export { valveScene } from "../../productions/particle_reference/valve";

export const matched = production({
  key: "particle_matched",
  elevation: 20,
  views: [
    { name: "front", azimuth: 0 },
    { name: "oblique", azimuth: 35 },
  ],
  pixelsPerUnit: 128,
  fps: 12,
  depthRange: [-4, 4],
  lightingSpace: "world",
  ambient: 0.72,
  lights: [{ direction: [0.5, 0.8, 0.4], intensity: 0.28 }],
  channels: ["color"],
});
