// Inline definitions for the discriminating numeric oracles.
import { generatedDefinitions } from "../../../src/author/origin";
import {
  particleEffect,
  particleEmitter,
  particleProfile,
  particleVisual,
} from "../../../src/author/particles";
import {
  createEvaluator,
  type FrameProvider,
} from "../../../src/particles/evaluate";
import { inline } from "./resolve";

export const unit = generatedDefinitions(() =>
  particleVisual({
    key: "unit",
    sizeCm: 10,
    color: "#FFFFFF",
    opacity: 0.8,
  }),
);
export const flat = generatedDefinitions(() =>
  particleProfile({
    key: "flat",
    elevation: 0,
    pixelsPerUnit: 100,
    fps: 12,
    ambient: 1,
    lightingSpace: "world",
    lights: [],
    views: [{ name: "front", azimuth: 0 }],
    orientations: [{ name: "identity", rotation: [0, 0, 0] }],
  }),
);

type Spec = Omit<Parameters<typeof particleEmitter>[0], "key">;
type Instance = Partial<
  Parameters<typeof particleEffect>[0]["emitters"][number]
>;

export const emitterOf = (spec: Partial<Spec>, key = "e") =>
  generatedDefinitions(() =>
    particleEmitter({
      key,
      visuals: [{ visual: unit, weight: 1 }],
      duration: 0,
      lifetime: 2,
      ...spec,
    }),
  );

/** One effect of one emitter instance and its evaluator. */
export function one(spec: Partial<Spec>, instance: Instance = {}, seed = 7) {
  const effect = generatedDefinitions(() =>
    particleEffect({
      key: "fx",
      seed,
      emitters: [{ name: "a", emitter: emitterOf(spec), ...instance }],
    }),
  );
  const { bundle } = inline(effect, flat);
  const ev = createEvaluator(bundle, bundle.target.variantId);
  return {
    bundle,
    ev,
    at: (t: number, frames?: FrameProvider) => ev.at(t, "o", frames),
    births: (t: number) => ev.at(t, "o").map((p) => p.birth),
  };
}
