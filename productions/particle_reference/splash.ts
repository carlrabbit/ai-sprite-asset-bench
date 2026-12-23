// Water splash: four directional fans of six droplets each, one instantaneous burst, ballistic.
import {
  configureParticle,
  particleEffect,
  particleEmitter,
} from "ai-sprite-asset-bench/author";
import { voxel } from "../../library/particle_visual/voxel/visual";

export { review } from "./profiles";

const droplet = configureParticle(voxel, {
  size_cm: 4,
  color: "#9ED8E6",
  opacity: 0.8,
});
const drop = configureParticle(voxel, {
  size_cm: 6,
  color: "#70B6D2",
  opacity: 0.8,
});

export const fan = particleEmitter({
  key: "splash_fan",
  visuals: [
    { visual: droplet, weight: 3 },
    { visual: drop, weight: 1 },
  ],
  duration: 0,
  bursts: [{ t: 0, count: 6 }],
  spawn: {
    kind: "rect",
    origin: [-0.09, 0, -0.09],
    edgeU: [0.18, 0, 0],
    edgeV: [0, 0, 0.18],
  },
  // Shorter than the 0.55-0.8 s seed: the slowest droplet then ends just above the ground plane.
  lifetime: { min: 0.5, max: 0.6 },
  velocity: { min: [-0.22, 1.4, 0.65], max: [0.22, 2.1, 1.15] },
  acceleration: [0, -5, 0],
  angularVelocity: { min: [-90, -90, -90], max: [90, 90, 90] },
  scale: { min: 0.8, max: 1.25 },
  curves: {
    scale: [
      [0, 1],
      [0.55, 0.85],
      [1, 0.35],
    ],
    opacity: [
      [0, 1],
      [0.65, 0.95],
      [1, 0],
    ],
    color: [
      [0, "#BAE7EE"],
      [1, "#6CAFCC"],
    ],
  },
});

export const splash = particleEffect({
  key: "water_splash",
  seed: 42,
  emitters: [0, 90, 180, 270].map((yaw) => ({
    name: `fan_${yaw}`,
    emitter: fan,
    position: [0, 0.08, 0] as const,
    rotation: [0, yaw, 0] as const,
  })),
});
