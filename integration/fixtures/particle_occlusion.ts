// Analytic occlusion fixture: a green 10 cm box at the origin between a red 20 cm particle in
// front of it and a blue one behind it, both half transparent.
import {
  model,
  particleEffect,
  particleEmitter,
  particleVisual,
  physicalAsset,
} from "ai-sprite-asset-bench/author";

export { flat } from "./particle_sample";

export const greenBox = physicalAsset({
  key: "green_box",
  model: model({
    key: "green_box",
    pieces: [
      {
        key: "box",
        minCm: [-5, -5, -5],
        sizeCm: [10, 10, 10],
        material: "#00FF00",
      },
    ],
  }),
});

const half = (key: string, color: string) =>
  particleVisual({ key, sizeCm: 20, color, opacity: 0.5 });
const still = (key: string, color: string) =>
  particleEmitter({
    key,
    visuals: [{ visual: half(key, color), weight: 1 }],
    duration: 0,
    bursts: [{ t: 0, count: 1 }],
    lifetime: 2,
  });

export const layered = particleEffect({
  key: "layered",
  seed: 1,
  context: { asset: greenBox },
  emitters: [
    { name: "front", emitter: still("red", "#FF0000"), position: [0, 0, 0.25] },
    {
      name: "back",
      emitter: still("blue", "#0000FF"),
      position: [0, 0, -0.25],
    },
  ],
});
