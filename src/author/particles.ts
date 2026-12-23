// Typed authoring of visual-only voxel particles: a visual (one centered solid voxel), an emitter,
// an effect and a particle profile. Plain immutable data; references are the definitions
// themselves. A configurable family is one definition with variants selected by `configureParticle`.
// Particle definitions are never physical models: no collision, bounds, placement or partition.

import type { ConfigInput, ConfigOf, Schema } from "./config";
import { tagOrigin } from "./origin";
import type {
  AnimationDef,
  AssetDef,
  CompositionDef,
  PhysicalAssetDef,
  PoseDef,
  Vec3,
} from "./values";

export type ParticleKind =
  "particle_visual" | "particle_emitter" | "particle_effect";

export type ParticleInterpolation = "linear" | "step";
/** A value over time or normalized age: constant, `[t, value]` keys, or keys with interpolation. */
export type TrackInput<T> =
  | T
  | readonly (readonly [number, T])[]
  | {
      readonly interpolation: ParticleInterpolation;
      readonly keys: readonly (readonly [number, T])[];
    };
export type RangeInput<T> = T | { readonly min: T; readonly max: T };

export interface ParticleVisualSpec {
  /** Side length of the single voxel, centimeters. */
  readonly sizeCm: number;
  /** Static dimensions of that one voxel relative to `sizeCm`. */
  readonly aspect?: Vec3;
  readonly color: string;
  readonly opacity?: number;
}

export type SpawnInput =
  | { readonly kind: "point"; readonly position: Vec3 }
  | { readonly kind: "line"; readonly from: Vec3; readonly to: Vec3 }
  | {
      readonly kind: "rect";
      readonly origin: Vec3;
      readonly edgeU: Vec3;
      readonly edgeV: Vec3;
    }
  | { readonly kind: "box"; readonly min: Vec3; readonly max: Vec3 };

export interface ParticleEmitterSpec {
  readonly visuals: readonly {
    readonly visual: ParticleVisualRef;
    readonly weight: number;
  }[];
  /** Active seconds of one cycle. */
  readonly duration: number;
  /** Particles per second; linear between keys unless stated. */
  readonly rate?: TrackInput<number>;
  /** Gate (step only). */
  readonly activation?: TrackInput<boolean>;
  /** Euler degrees rotating the sampled velocity at birth. */
  readonly direction?: TrackInput<Vec3>;
  readonly bursts?: readonly { readonly t: number; readonly count: number }[];
  readonly repeat?: {
    readonly count: number | "infinite";
    readonly period: number;
  };
  /** Meters, emitter local. */
  readonly spawn?: SpawnInput;
  readonly lifetime: RangeInput<number>;
  readonly velocity?: RangeInput<Vec3>;
  readonly acceleration?: Vec3;
  readonly rotation?: RangeInput<Vec3>;
  /** Degrees per second about particle-local axes. */
  readonly angularVelocity?: RangeInput<Vec3>;
  readonly scale?: RangeInput<number>;
  readonly opacity?: RangeInput<number>;
  /** Fixed initial color instead of the visual's. */
  readonly color?: string;
  readonly curves?: {
    readonly scale?: TrackInput<number>;
    readonly opacity?: TrackInput<number>;
    readonly color?: TrackInput<string>;
  };
  readonly space?: "independent" | "attached";
}

/** The optional physical scene an effect is attached to and previewed with. */
export type ParticleContextInput =
  | CompositionDef
  | {
      readonly asset: AssetDef | PhysicalAssetDef;
      readonly animation?: AnimationDef;
      readonly pose?: PoseDef;
    };

export interface ParticleEmitterInstance {
  readonly name: string;
  readonly emitter: ParticleEmitterRef;
  readonly position?: Vec3;
  readonly rotation?: Vec3;
  /** Composition seconds. */
  readonly start?: number;
  readonly attachment?:
    | { readonly instance: string; readonly anchor: string }
    | { readonly instance: string; readonly root: true };
}

export interface ParticleEffectSpec {
  readonly seed: number;
  readonly context?: ParticleContextInput;
  readonly emitters: readonly ParticleEmitterInstance[];
}

interface Specs {
  particle_visual: ParticleVisualSpec;
  particle_emitter: ParticleEmitterSpec;
  particle_effect: ParticleEffectSpec;
}

export interface ParticleDef<K extends ParticleKind> {
  readonly $def: K;
  readonly key: string;
  readonly spec: Specs[K];
}
export interface ParticleFamily<
  K extends ParticleKind,
  S extends Schema = Schema,
> {
  readonly $def: "particle_family";
  readonly of: K;
  readonly key: string;
  readonly config: S;
  // biome-ignore lint/suspicious/noExplicitAny: the schema type is erased once a family is stored
  readonly factory: (params: any) => Specs[K];
}
export interface ParticleUse<K extends ParticleKind> {
  readonly $def: "particle_use";
  readonly of: K;
  readonly family: ParticleFamily<K>;
  readonly input: Readonly<Record<string, unknown>>;
}

export type ParticleRef<K extends ParticleKind> =
  ParticleDef<K> | ParticleUse<K>;
export type ParticleVisualRef = ParticleRef<"particle_visual">;
export type ParticleEmitterRef = ParticleRef<"particle_emitter">;
export type ParticleEffectRef = ParticleRef<"particle_effect">;

const tagged = <T extends object>(value: T): T => {
  tagOrigin(value);
  return Object.freeze(value);
};

const definition = <K extends ParticleKind>(
  kind: K,
  input: Specs[K] & { readonly key: string },
): ParticleDef<K> => {
  const { key, ...spec } = input;
  return tagged({ $def: kind, key, spec: spec as unknown as Specs[K] });
};

export const particleVisual = (
  v: ParticleVisualSpec & { readonly key: string },
): ParticleDef<"particle_visual"> => definition("particle_visual", v);
export const particleEmitter = (
  e: ParticleEmitterSpec & { readonly key: string },
): ParticleDef<"particle_emitter"> => definition("particle_emitter", e);
export const particleEffect = (
  f: ParticleEffectSpec & { readonly key: string },
): ParticleDef<"particle_effect"> => definition("particle_effect", f);

const family = <K extends ParticleKind, S extends Schema>(
  of: K,
  key: string,
  config: S,
  factory: (params: ConfigOf<S>) => Specs[K],
): ParticleFamily<K, S> =>
  tagged({
    $def: "particle_family" as const,
    of,
    key,
    config,
    factory: factory as ParticleFamily<K, S>["factory"],
  });

export const defineParticleVisual = <const S extends Schema>(
  key: string,
  config: S,
  factory: (params: ConfigOf<S>) => ParticleVisualSpec,
): ParticleFamily<"particle_visual", S> =>
  family("particle_visual", key, config, factory);
export const defineParticleEmitter = <const S extends Schema>(
  key: string,
  config: S,
  factory: (params: ConfigOf<S>) => ParticleEmitterSpec,
): ParticleFamily<"particle_emitter", S> =>
  family("particle_emitter", key, config, factory);
export const defineParticleEffect = <const S extends Schema>(
  key: string,
  config: S,
  factory: (params: ConfigOf<S>) => ParticleEffectSpec,
): ParticleFamily<"particle_effect", S> =>
  family("particle_effect", key, config, factory);

/** One configuration of a family. Defaults are filled and validated when resolved. */
export const configureParticle = <K extends ParticleKind, S extends Schema>(
  of: ParticleFamily<K, S>,
  input: ConfigInput<S> = {} as ConfigInput<S>,
): ParticleUse<K> =>
  Object.freeze({
    $def: "particle_use",
    of: of.of,
    family: of as unknown as ParticleFamily<K>,
    input: input as Readonly<Record<string, unknown>>,
  });

export interface ParticleProfileSpec {
  readonly projection?: "orthographic";
  readonly elevation: number;
  readonly directions?: number;
  readonly views?: readonly {
    readonly name: string;
    readonly azimuth: number;
  }[];
  readonly orientations?: readonly {
    readonly name: string;
    readonly rotation: Vec3;
  }[];
  readonly pixelsPerUnit: number;
  readonly fps: number;
  readonly ambient?: number;
  readonly lightingSpace?: "world" | "asset" | "camera";
  readonly lights?: readonly {
    readonly direction: Vec3;
    readonly intensity: number;
  }[];
}
export interface ParticleProfileDef {
  readonly $def: "particle_profile";
  readonly key: string;
  readonly spec: ParticleProfileSpec;
}
/** A sprite profile for particles: camera and lighting only (no depth range or channels). */
export const particleProfile = (
  p: ParticleProfileSpec & { readonly key: string },
): ParticleProfileDef => {
  const { key, ...spec } = p;
  return tagged({ $def: "particle_profile" as const, key, spec });
};
