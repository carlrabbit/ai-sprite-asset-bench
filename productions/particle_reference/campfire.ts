// Campfire: an opaque stone ring with crossed logs and a coal bed as context, and two looping
// particle streams (flames and embers) above it. No emissive surfaces.
import {
  configureParticle,
  model,
  type PieceInput,
  particleEffect,
  particleEmitter,
  physicalAsset,
  type Vec3,
} from "ai-sprite-asset-bench/author";
import { voxel } from "../../library/particle_visual/voxel/visual";

export { review } from "./profiles";

const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });

/** A rough two-course stone centered on its own origin, standing on y = 0. */
const stone = (
  key: string,
  at: Vec3,
  yaw: number,
  [w, h, d]: Vec3,
  color: string,
  cap: string,
) => ({
  key,
  positionCm: at,
  rotation: [0, yaw, 0] as const,
  inline: {
    pieces: [
      box("body", [-w / 2, 0, -d / 2], [w, h - 3, d], color),
      box("cap", [-w / 2 + 2, h - 3, -d / 2 + 1], [w - 4, 3, d - 3], cap),
    ],
  },
});

const [ash, gray, dark] = ["#817D73", "#69665F", "#514E49"];
const STONES = [
  stone("s0", [27, 0, 0], 92, [16, 12, 10], gray, ash),
  stone("s1", [19, 0, 19], 40, [14, 10, 12], ash, gray),
  stone("s2", [0, 0, 27], 4, [18, 11, 10], dark, gray),
  stone("s3", [-19, 0, 19], -46, [14, 13, 10], gray, ash),
  stone("s4", [-27, 0, 0], -88, [16, 10, 12], ash, gray),
  stone("s5", [-19, 0, -19], 47, [12, 14, 12], dark, ash),
  stone("s6", [0, 0, -27], -5, [18, 12, 10], gray, dark),
  stone("s7", [19, 0, -19], -43, [14, 11, 10], ash, gray),
];

/** A 42 x 9 x 9 cm log along its local x, centered on its own origin. */
const log = (key: string, y: number, yaw: number) => ({
  key,
  positionCm: [0, y, 0] as const,
  rotation: [0, yaw, 0] as const,
  inline: {
    pieces: [
      box("bark_left", [-20, -4, -4], [14, 9, 9], "#765039"),
      box("char", [-6, -4, -4], [12, 9, 9], "#33251F"),
      box("bark_right", [6, -4, -4], [14, 9, 9], "#765039"),
      box("end_left", [-21, -4, -4], [1, 9, 9], "#AD8153"),
      box("end_right", [20, -4, -4], [1, 9, 9], "#AD8153"),
      box("strip_left", [-18, 5, -2], [10, 1, 2], "#47372B"),
      box("strip_right", [8, 5, 1], [10, 1, 2], "#47372B"),
    ],
  },
});

export const fireRing = model({
  key: "fire_ring",
  children: [
    {
      key: "coals",
      inline: {
        pieces: [
          box("bed", [-15, 0, -12], [30, 4, 24], "#382F29"),
          box("ochre", [-9, 4, 3], [4, 1, 3], "#9A6B2F"),
          box("red", [5, 4, -7], [3, 1, 4], "#8C3A27"),
          box("ochre_small", [8, 4, 5], [3, 1, 3], "#9A6B2F"),
        ],
      },
    },
    log("log_low", 12, 35),
    log("log_high", 19, -55),
    ...STONES,
  ],
});

export const campfireAsset = physicalAsset({
  key: "campfire_ring",
  model: fireRing,
});

const flameVoxel = configureParticle(voxel, {
  size_cm: 9,
  aspect: [1, 1.3, 1],
  color: "#FFD383",
  opacity: 0.85,
});
const spark = configureParticle(voxel, {
  size_cm: 2,
  color: "#F5AB4E",
  opacity: 0.95,
});
const cinder = configureParticle(voxel, {
  size_cm: 3,
  color: "#EF7033",
  opacity: 0.95,
});

export const flames = particleEmitter({
  key: "flames",
  visuals: [{ visual: flameVoxel, weight: 1 }],
  duration: 3,
  repeat: { count: 2, period: 3 },
  rate: 22,
  spawn: {
    kind: "rect",
    origin: [-0.13, 0, -0.1],
    edgeU: [0.26, 0, 0],
    edgeV: [0, 0, 0.2],
  },
  lifetime: { min: 0.35, max: 0.65 },
  velocity: { min: [-0.12, 0.35, -0.12], max: [0.12, 0.75, 0.12] },
  acceleration: [0, 0.18, 0],
  rotation: { min: [-12, 0, -12], max: [12, 90, 12] },
  angularVelocity: { min: [0, -70, 0], max: [0, 70, 0] },
  scale: { min: 0.85, max: 1.25 },
  curves: {
    scale: [
      [0, 0.8],
      [0.2, 1.3],
      [0.65, 0.75],
      [1, 0.1],
    ],
    opacity: [
      [0, 0.45],
      [0.12, 1],
      [0.65, 0.75],
      [1, 0],
    ],
    color: [
      [0, "#FFD99B"],
      [0.25, "#FFBE56"],
      [0.65, "#EC7032"],
      [1, "#8E3426"],
    ],
  },
});

export const embers = particleEmitter({
  key: "embers",
  visuals: [
    { visual: spark, weight: 3 },
    { visual: cinder, weight: 1 },
  ],
  duration: 3,
  repeat: { count: 2, period: 3 },
  rate: 7,
  spawn: {
    kind: "rect",
    origin: [-0.1, 0, -0.1],
    edgeU: [0.2, 0, 0],
    edgeV: [0, 0, 0.2],
  },
  lifetime: { min: 0.65, max: 1.15 },
  velocity: { min: [-0.19, 0.65, -0.19], max: [0.19, 0.95, 0.19] },
  acceleration: [0, -0.25, 0],
  angularVelocity: { min: [-90, -90, -90], max: [90, 90, 90] },
  scale: { min: 0.75, max: 1.15 },
  curves: {
    scale: [
      [0, 1],
      [1, 0.55],
    ],
    opacity: [
      [0, 1],
      [0.6, 0.9],
      [1, 0],
    ],
    color: [
      [0, "#FFE0A2"],
      [0.55, "#F99D41"],
      [1, "#8C4630"],
    ],
  },
});

export const campfire = particleEffect({
  key: "campfire",
  seed: 31,
  context: { asset: campfireAsset },
  emitters: [
    { name: "flames", emitter: flames, position: [0, 0.23, 0] },
    { name: "embers", emitter: embers, position: [0, 0.23, 0] },
  ],
});
