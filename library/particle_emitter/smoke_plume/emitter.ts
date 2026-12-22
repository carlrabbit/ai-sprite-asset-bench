import {
  configureParticle,
  particleEmitter,
} from "ai-sprite-asset-bench/author";
import { voxel } from "../../particle_visual/voxel/visual";

export const smokePuff = configureParticle(voxel);

export const smokePlume = particleEmitter({
  key: "smoke_plume",
  visuals: [{ visual: smokePuff, weight: 1 }],
  duration: 3,
  rate: 10,
  spawn: { kind: "box", min: [-0.05, 0, -0.05], max: [0.05, 0.05, 0.05] },
  lifetime: { min: 1.8, max: 2.4 },
  velocity: { min: [-0.1, 0.42, -0.1], max: [0.1, 0.65, 0.1] },
  acceleration: [0, 0.12, 0],
  rotation: { min: [0, 0, 0], max: [45, 45, 45] },
  angularVelocity: { min: [-35, 20, -25], max: [35, 65, 25] },
  scale: { min: 0.65, max: 1.05 },
  curves: {
    scale: [
      [0, 1],
      [0.4, 1.8],
      [1, 3.2],
    ],
    opacity: [
      [0, 0],
      [0.12, 1],
      [0.55, 0.65],
      [1, 0],
    ],
    color: [
      [0, "#888782"],
      [0.5, "#AEADA7"],
      [1, "#D4D3CE"],
    ],
  },
  space: "independent",
});
