// The consumer package of a baked particle effect: the complete evaluated effect as registered
// straight-alpha RGBA PNG frames per orientation and view, with everything playback needs in the
// manifest (written last). No particle data, no evaluator input, no opaque context color, no depth.
// Pure: the host only writes the bytes.

import type { AnimationTiming } from "../preview/apng";
import type { Crop } from "../preview/camera";
import { MANIFEST_CHAR_LIMIT } from "../preview/production";
import {
  type ParticleBundle,
  ParticleError,
  type ResolvedEffect,
} from "./types";

export const BAKED_KIND = "baked_particle_effect";
export const BAKED_SCHEMA_VERSION = 1;
export const BAKED_FRAME_DIR = "frames";

export const BAKED_CONVENTIONS = {
  projection: "orthographic",
  distance: "m",
  time: "s",
  angles: "degrees",
  color: "sRGB",
  blend: "linear-source-over",
  alpha: "straight",
  offset:
    "top-left pixel of every frame of a sequence relative to the projected scene origin, y down",
  content:
    "particles only; the opaque context hides particles behind it and contributes no color",
  playback:
    "show frame i for frames[i].durationSeconds, in order; 'once' ends after the last frame, sampled exactly at animation.toSeconds; 'loop' repeats from frame 0 and omits that endpoint (a repetition, not a seamless simulation)",
} as const;

/** The physical context an effect was evaluated in, identified without any native name or key. */
export interface BakedContext {
  readonly kind: "asset" | "composition";
  readonly id: string;
  readonly animation: string | null;
  readonly pose: string | null;
  /** Authored motion of the context; a bounded one holds its terminal state afterwards. */
  readonly timeline: {
    readonly durationSeconds: number;
    readonly bounded: boolean;
  } | null;
}

export interface BakedFrame {
  readonly index: number;
  /** Scene time the frame was evaluated at, seconds. */
  readonly timeSeconds: number;
  readonly durationSeconds: number;
}

export interface BakedSequence {
  /** Index into `profile.orientations`. */
  readonly orientationIndex: number;
  /** Index into `profile.views`. */
  readonly directionIndex: number;
  readonly width: number;
  readonly height: number;
  readonly offset: readonly [number, number];
  /** One PNG per entry of `frames`, in the same order. */
  readonly framePaths: readonly string[];
}

export interface BakedManifest {
  readonly schemaVersion: typeof BAKED_SCHEMA_VERSION;
  readonly kind: typeof BAKED_KIND;
  readonly target: string;
  readonly definitionId: string;
  readonly seed: number;
  readonly occurrenceId: string;
  readonly context: BakedContext | null;
  readonly conventions: typeof BAKED_CONVENTIONS;
  readonly profile: ParticleBundle["profile"];
  readonly animation: {
    readonly fromSeconds: number;
    readonly toSeconds: number;
    readonly fps: number;
    readonly playback: "once" | "loop";
    /** Sum of the frame durations. */
    readonly playSeconds: number;
  };
  readonly frames: readonly BakedFrame[];
  readonly sequences: readonly BakedSequence[];
}

/** Fewer characters than any frame path of the manifest serializes to. */
const MIN_PATH_CHARS = 24;

/** Refuse, before anything is evaluated, a frame count that no manifest could list. */
export function assertListable(frames: number, sequences: number): void {
  if (!(frames * sequences * MIN_PATH_CHARS <= MANIFEST_CHAR_LIMIT))
    throw new ParticleError(
      "particle.too-large",
      `${frames} frames in each of ${sequences} orientation and view sequences cannot be listed in one package; use a shorter interval, a lower fps or fewer orientations or views`,
    );
}

const pad = (n: number): string => String(n).padStart(4, "0");

export const bakedFramePath = (
  orientationIndex: number,
  directionIndex: number,
  frame: number,
): string =>
  `${BAKED_FRAME_DIR}/${pad(orientationIndex)}-${pad(directionIndex)}-${pad(frame)}.png`;

export function bakedManifestOf(input: {
  readonly profile: ParticleBundle["profile"];
  readonly effect: ResolvedEffect;
  readonly occurrenceId: string;
  readonly context: BakedContext | null;
  readonly timing: AnimationTiming;
  /** Canvas of each sequence, in orientation-major, view-minor profile order. */
  readonly crops: readonly Crop[];
}): BakedManifest {
  const { profile, effect, timing, crops } = input;
  const views = profile.views.length;
  return {
    schemaVersion: BAKED_SCHEMA_VERSION,
    kind: BAKED_KIND,
    target: effect.variantId,
    definitionId: effect.definitionId,
    seed: effect.seed,
    occurrenceId: input.occurrenceId,
    context: input.context,
    conventions: BAKED_CONVENTIONS,
    profile,
    animation: {
      fromSeconds: timing.from,
      toSeconds: timing.to,
      fps: timing.fps,
      playback: timing.loop ? "loop" : "once",
      playSeconds: timing.playSeconds,
    },
    frames: timing.frames.map((f, index) => ({
      index,
      timeSeconds: f.time,
      durationSeconds: f.delayNum / f.delayDen,
    })),
    sequences: crops.map((crop, i) => {
      const orientationIndex = Math.floor(i / views);
      const directionIndex = i % views;
      return {
        orientationIndex,
        directionIndex,
        width: crop.width,
        height: crop.height,
        offset: [crop.x, crop.y],
        framePaths: timing.frames.map((_, k) =>
          bakedFramePath(orientationIndex, directionIndex, k),
        ),
      };
    }),
  };
}
