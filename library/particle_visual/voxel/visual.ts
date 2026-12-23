import {
  defineParticleVisual,
  list,
  number,
  string,
} from "ai-sprite-asset-bench/author";

/** One solid voxel. `aspect` scales the sides of that single voxel; it is not a voxel grid. */
export const voxel = defineParticleVisual(
  "voxel",
  {
    size_cm: number({ default: 10 }),
    aspect: list<number>({ default: [1, 1, 1] }),
    color: string({ default: "#B8B8B2" }),
    opacity: number({ default: 0.65, min: 0, max: 1 }),
  },
  (p) => ({
    sizeCm: p.size_cm,
    aspect: p.aspect as [number, number, number],
    color: p.color,
    opacity: p.opacity,
  }),
);
