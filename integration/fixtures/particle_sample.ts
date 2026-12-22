// The small standalone particle sample shared by the pure tests and the native group: two voxel
// variants of one family, a continuous and a burst emitter, and an effect of three instances.
import {
  configureParticle,
  particleEffect,
  particleEmitter,
  particleProfile,
} from "ai-sprite-asset-bench/author";
import { voxel } from "../../library/particle_visual/voxel/visual";

export const gray = configureParticle(voxel);
export const white = configureParticle(voxel, {
  size_cm: 6,
  color: "#DCE9EA",
});

export const rise = particleEmitter({
  key: "rise",
  visuals: [{ visual: gray, weight: 1 }],
  duration: 1,
  rate: 4,
  lifetime: 1,
  velocity: [0, 0.5, 0],
});
export const puff = particleEmitter({
  key: "puff",
  visuals: [{ visual: white, weight: 1 }],
  duration: 0,
  bursts: [{ t: 0, count: 2 }],
  lifetime: 0.5,
  velocity: [0, 0.2, 0],
});
export const pair = particleEffect({
  key: "pair",
  seed: 20,
  emitters: [
    { name: "left", emitter: rise, position: [-0.2, 0, 0] },
    { name: "right", emitter: rise, position: [0.2, 0, 0] },
    { name: "puff", emitter: puff, start: 0.25 },
  ],
});

export const flat = particleProfile({
  key: "flat",
  elevation: 0,
  pixelsPerUnit: 100,
  fps: 12,
  ambient: 1,
  lightingSpace: "world",
  lights: [],
  views: [{ name: "front", azimuth: 0 }],
  orientations: [{ name: "identity", rotation: [0, 0, 0] }],
});
