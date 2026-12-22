import { particleEffect } from "ai-sprite-asset-bench/author";
import { smokePlume } from "../../particle_emitter/smoke_plume/emitter";

export const smoke = particleEffect({
  key: "smoke_plume",
  seed: 20,
  emitters: [{ name: "stack", emitter: smokePlume, position: [0, 0.15, 0] }],
});
