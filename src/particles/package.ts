// The consumer package of particle production: one static RGBA sprite per visual variant,
// orientation and view, declarative metadata, and the manifest (written last). No depth, no
// physical fields, no code. Pure: the host only writes the bytes.

import { MANIFEST_CHAR_LIMIT } from "../preview/production";
import { RANDOM_ALGORITHM } from "./random";
import {
  type ParticleBundle,
  ParticleError,
  type ResolvedEffect,
  type ResolvedEmitter,
  type ResolvedVisual,
} from "./types";

export const PARTICLE_SCHEMA_VERSION = 1;
export const EFFECT_DATA_FILE = "effect.json";
/** Fewer characters than any resource entry of the manifest serializes to. */
const MIN_RESOURCE_CHARS = 128;

export const CONVENTIONS = {
  distance: "m",
  time: "s",
  angles: "degrees",
  color: "sRGB",
  blend: "linear-source-over",
  alpha: "straight",
  spriteColor:
    "neutral-shaded-white, multiply by the particle color in linear light",
  spriteAlpha:
    "base-opacity-baked: multiply by birth opacity and lifetime opacity only",
  offset: "top-left pixel of the image relative to the particle center, y down",
  space:
    "emitter-local; independent: frame of the emitter at birth, attached: current frame",
} as const;

/** What the target closes over: the visuals it can draw, in a stable order. */
export interface Closure {
  readonly effect: ResolvedEffect | null;
  readonly emitters: readonly ResolvedEmitter[];
  readonly visuals: readonly ResolvedVisual[];
}

const byVariant = <T extends { variantId: string }>(a: T, b: T): number =>
  a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0;

export function closureOf(bundle: ParticleBundle): Closure {
  const visuals = new Map(bundle.visuals.map((v) => [v.variantId, v]));
  if (bundle.target.kind === "particle_visual")
    return {
      effect: null,
      emitters: [],
      visuals: [visuals.get(bundle.target.variantId) as ResolvedVisual],
    };
  const effect = bundle.effects.find(
    (f) => f.variantId === bundle.target.variantId,
  ) as ResolvedEffect;
  const emitterIds = new Set(effect.emitters.map((e) => e.variantId));
  const emitters = bundle.emitters
    .filter((e) => emitterIds.has(e.variantId))
    .sort(byVariant);
  const used = new Set(
    emitters.flatMap((e) => e.visuals.map((v) => v.variantId)),
  );
  return {
    effect,
    emitters,
    visuals: [...used]
      .map((id) => visuals.get(id) as ResolvedVisual)
      .sort(byVariant),
  };
}

export interface ResourceSlot {
  readonly visual: ResolvedVisual;
  readonly orientationIndex: number;
  readonly directionIndex: number;
  readonly colorPath: string;
}

const pad = (n: number): string => String(n).padStart(4, "0");

/** Every image of the package, in write order. */
export function resourceSlots(bundle: ParticleBundle): ResourceSlot[] {
  const { visuals } = closureOf(bundle);
  const p = bundle.profile;
  const total = visuals.length * p.orientations.length * p.views.length;
  if (!(total * MIN_RESOURCE_CHARS <= MANIFEST_CHAR_LIMIT))
    throw new ParticleError(
      "particle.too-large",
      `${total} resource images cannot be listed in one package; use fewer visual variants, orientations or views`,
    );
  return visuals.flatMap((visual, v) =>
    p.orientations.flatMap((_, o) =>
      p.views.map((_view, d) => ({
        visual,
        orientationIndex: o,
        directionIndex: d,
        colorPath: `color/${pad(v)}-${pad(o)}-${pad(d)}.png`,
      })),
    ),
  );
}

export interface ResourceRecord {
  readonly visualVariantId: string;
  readonly orientationIndex: number;
  readonly directionIndex: number;
  readonly colorPath: string;
  readonly width: number;
  readonly height: number;
  readonly offset: readonly [number, number];
}

export interface ParticleManifest {
  readonly schemaVersion: typeof PARTICLE_SCHEMA_VERSION;
  readonly kind: "particle_visual" | "particle_effect";
  readonly target: string;
  readonly conventions: typeof CONVENTIONS;
  readonly profile: ParticleBundle["profile"];
  readonly visuals: readonly ResolvedVisual[];
  readonly resources: readonly ResourceRecord[];
  readonly effectDataPath?: string;
}

export function manifestOf(
  bundle: ParticleBundle,
  resources: readonly ResourceRecord[],
): ParticleManifest {
  const { effect, visuals } = closureOf(bundle);
  return {
    schemaVersion: PARTICLE_SCHEMA_VERSION,
    kind: bundle.target.kind,
    target: bundle.target.variantId,
    conventions: CONVENTIONS,
    profile: bundle.profile,
    visuals,
    resources,
    ...(effect ? { effectDataPath: EFFECT_DATA_FILE } : {}),
  };
}

/** The runtime metadata sidecar of an effect package; null for a static visual. */
export function effectDataOf(bundle: ParticleBundle): object | null {
  const { effect, emitters, visuals } = closureOf(bundle);
  if (!effect) return null;
  return {
    schemaVersion: PARTICLE_SCHEMA_VERSION,
    kind: "particle_effect_data",
    target: effect.variantId,
    random: {
      referenceAlgorithm: RANDOM_ALGORITHM,
      consumerParityRequired: false,
    },
    effects: [effect],
    emitters,
    visuals,
  };
}
