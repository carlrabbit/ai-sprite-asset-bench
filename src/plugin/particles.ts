// Native particle operations: evaluate, preview and produce one resolved particle visual or
// effect. Data only comes in. A physical context is an owned realized project named by the
// caller; it is read (and put back at its previous time), never changed. Without a context no
// project is created, selected or read.

import { toBase64 } from "../authoring/wire";
import { LengthBudget, RESPONSE_BUDGET } from "../domain/budget";
import { IDENTITY, type Mat3, matQuat, mulVec } from "../domain/math";
import {
  assertListable,
  BAKED_FRAME_DIR,
  BAKED_KIND,
  BAKED_SCHEMA_VERSION,
  type BakedContext,
  bakedManifestOf,
} from "../particles/baked";
import { composite, type OpaqueLayer } from "../particles/composite";
import {
  attachmentKey,
  createEvaluator,
  type Evaluator,
  type Frame,
  type FrameProvider,
  type Particle,
} from "../particles/evaluate";
import { opaqueLayer } from "../particles/occlusion";
import {
  closureOf,
  EFFECT_DATA_FILE,
  effectDataOf,
  manifestOf,
  PARTICLE_SCHEMA_VERSION,
  type ResourceRecord,
  resourceSlots,
} from "../particles/package";
import {
  assertLattice,
  EMPTY_CROP,
  orientationMatrix,
  particleBox,
  particleCrop,
  renderVisual,
  unionCrop,
} from "../particles/scene";
import { particleFrameCount, particleTiming } from "../particles/timing";
import {
  type ParticleBundle,
  ParticleError,
  parseParticleBundle,
  type ResolvedAttachment,
  type ResolvedParticleProfile,
} from "../particles/types";
import { type AnimationTiming, encodeApngBytes } from "../preview/apng";
import { type CameraBasis, type Crop, cameraBasis } from "../preview/camera";
import { encodePngBytes } from "../preview/production";
import { quatMatrix, timeProblem } from "../realize/motion";
import type { EmitFile } from "./local-operations";
import { evaluateAt, readInstances } from "./motion";
import {
  contextRecord,
  imageBudget,
  type Outcome,
  runExclusive,
} from "./operations";
import {
  captureViewports,
  gatherScene,
  PreviewError,
  renderView,
} from "./preview";
import {
  deflater,
  PackageWriter,
  ProductionError,
  prepareDestination,
} from "./production";
import { inProject } from "./realizer";
import { MotionError } from "./solve";

export interface ParticleRequest {
  /** Data-only resolved closure of the target and its profile. */
  readonly bundle: unknown;
  readonly target: {
    readonly kind: "particle_visual" | "particle_effect";
    readonly variantId: string;
  };
  /** Owned key of the realized physical context; required exactly when the effect names one. */
  readonly contextKey?: string;
  readonly occurrenceId?: string;
}

export interface EvaluateParticlesRequest extends ParticleRequest {
  readonly times: readonly number[];
}

/** An interval of an effect; `fps` defaults to the profile's, `loop` to false. */
export interface ParticleInterval {
  readonly from: number;
  readonly to: number;
  readonly fps?: number;
  readonly loop?: boolean;
}

export interface PreviewParticlesRequest extends ParticleRequest {
  /** One still sample (default 0); not together with `animate`. */
  readonly time?: number;
  readonly animate?: ParticleInterval;
  readonly views?: readonly string[];
  readonly orientations?: readonly string[];
}

export interface ProduceParticlesRequest extends ParticleRequest {
  readonly outputDir: string;
  readonly interactive?: boolean;
  /** Bake the complete effect over this interval instead of writing its resource package. */
  readonly animate?: ParticleInterval;
}

export interface ParticleImage {
  readonly view: string;
  readonly orientation: string;
  readonly width: number;
  readonly height: number;
  /** Top-left pixel relative to the projected scene origin, y down. */
  readonly offset: readonly [number, number];
}

export interface ParticleStill extends ParticleImage {
  /** Base64 PNG, or `pngFile` when the caller takes binary files. */
  readonly png?: string;
  readonly pngFile?: string;
}

export interface ParticleAnimation extends ParticleImage {
  readonly apng?: string;
  readonly apngFile?: string;
  readonly frames: number;
  readonly playSeconds: number;
}

export interface SampledFrame {
  readonly instance: string;
  readonly anchor: string | null;
  readonly time: number;
  readonly position: readonly number[];
  readonly rotation: readonly number[];
}

export type EvaluateParticlesResult = Outcome<{
  readonly evaluation: {
    readonly target: string;
    readonly occurrenceId: string;
    readonly horizon: number | null;
    readonly samples: readonly {
      readonly time: number;
      readonly particles: readonly Particle[];
    }[];
    readonly frames: readonly SampledFrame[];
  };
}>;

export type PreviewParticlesResult = Outcome<{
  readonly preview: {
    readonly target: string;
    readonly profile: string;
    readonly occurrenceId: string;
    readonly samples: readonly {
      readonly time: number;
      readonly particles: number;
    }[];
    readonly views: readonly ParticleStill[];
    readonly animations: readonly ParticleAnimation[];
    readonly elapsedMs: number;
  };
}>;

interface PublishedPackage {
  readonly outputDir: string;
  readonly manifestPath: string;
  readonly schemaVersion: number;
  readonly target: string;
  readonly bytesWritten: number;
  readonly elapsedMs: number;
}

export interface ResourceProduction extends PublishedPackage {
  readonly resources: number;
  readonly effectData: boolean;
}

export interface BakedProduction extends PublishedPackage {
  readonly kind: typeof BAKED_KIND;
  /** Orientation and view sequences, each of `frames` PNG files. */
  readonly sequences: number;
  readonly frames: number;
  readonly playSeconds: number;
}

export type ProduceParticlesResult = Outcome<{
  readonly production: ResourceProduction | BakedProduction;
}>;

/** Fewer characters than any sample or frame entry of a result document serializes to. */
const MIN_SAMPLE_CHARS = 32;
const MAX_SAMPLES = RESPONSE_BUDGET / MIN_SAMPLE_CHARS;

const tooLong = (): never =>
  bad(
    "particle.response-too-large",
    "the result exceeds one result document; ask for fewer times, views, orientations or frames",
  );

const failure = (e: unknown) => {
  const code =
    e instanceof ParticleError ||
    e instanceof PreviewError ||
    e instanceof ProductionError ||
    e instanceof MotionError
      ? e.code
      : "particle.failed";
  return {
    ok: false as const,
    failure: {
      phase: "particles" as const,
      code,
      message: e instanceof Error ? e.message : String(e),
    },
  };
};

const bad = (code: string, message: string): never => {
  throw new ParticleError(code, message);
};

interface Loaded {
  readonly bundle: ParticleBundle;
  readonly evaluator: Evaluator | null;
  readonly context: NonNullable<ReturnType<typeof contextRecord>> | null;
  readonly contextKey: string | null;
  readonly occurrence: string;
}

/** Validate the request against the data and, for a context, the owned project. Reads only. */
function load(req: ParticleRequest): Loaded {
  const bundle = parseParticleBundle(req.bundle);
  if (
    req.target?.kind !== bundle.target.kind ||
    req.target.variantId !== bundle.target.variantId
  )
    bad(
      "particle.target-mismatch",
      `the request targets ${JSON.stringify(req.target)} but the bundle resolves ${JSON.stringify(bundle.target)}`,
    );
  const occurrence = req.occurrenceId ?? "default";
  if (typeof occurrence !== "string" || occurrence.length === 0)
    bad("particle.bad-request", "occurrenceId must be a non-empty string");
  const evaluator =
    bundle.target.kind === "particle_effect"
      ? createEvaluator(bundle, bundle.target.variantId)
      : null;
  const wanted = evaluator?.effect.context ?? null;
  if (!wanted) {
    if (req.contextKey !== undefined)
      bad(
        "particle.unexpected-context",
        "the target names no physical context; omit contextKey",
      );
    return { bundle, evaluator, context: null, contextKey: null, occurrence };
  }
  const key = req.contextKey;
  if (key === undefined)
    return bad(
      "particle.context-required",
      `the effect needs its context ${wanted.kind} '${wanted.id}' realized; pass its contextKey`,
    );
  const context = contextRecord(key);
  if (!context)
    return bad(
      "particle.unknown-context",
      `no open generated project for '${key}'`,
    );
  const plan = context.owned.plan;
  const have = plan.target;
  if (
    have.kind !== wanted.kind ||
    have.id !== wanted.id ||
    (have.animation ?? null) !== (wanted.animation ?? null) ||
    (have.pose ?? null) !== (wanted.pose ?? null)
  )
    bad(
      "particle.context-mismatch",
      `'${key}' realizes ${have.kind} '${have.id}' (animation ${have.animation ?? "none"}, pose ${have.pose ?? "none"}), not the effect's context ${wanted.kind} '${wanted.id}' (animation ${wanted.animation ?? "none"}, pose ${wanted.pose ?? "none"})`,
    );
  if (context.unreliable)
    bad(
      "particle.context-unreliable",
      `the native model of '${key}' is not a reliable state (${context.unreliable})`,
    );
  if (context.staticInspection && plan.motion.clips.length > 0)
    bad(
      "particle.context-static",
      `'${key}' is a structure-only inspection of a moving composition; realize it without staticInspection`,
    );
  for (const e of evaluator?.effect.emitters ?? []) {
    const a = e.attachment;
    if (!a) continue;
    const instance = plan.instances.find((i) => i.name === a.instance);
    if (!instance)
      bad(
        "particle.unknown-instance",
        `the context has no instance '${a.instance}' (it has: ${plan.instances.map((i) => i.name).join(", ")})`,
      );
    else if (
      "anchor" in a &&
      !instance.anchors.some((x) => x.name === a.anchor)
    )
      bad(
        "particle.unknown-anchor",
        `instance '${a.instance}' has no anchor '${a.anchor}' (it has: ${instance.anchors.map((x) => x.name).join(", ") || "none"})`,
      );
  }
  return { bundle, evaluator, context, contextKey: key, occurrence };
}

/** The evaluated time of the context at a scene time: a finished composition holds its end. */
function contextTime(context: NonNullable<Loaded["context"]>, t: number) {
  const motion = context.owned.plan.motion;
  if (!context.session) return 0;
  const domain = motion.domain;
  const at = domain?.bounded ? Math.min(t, domain.duration) : t;
  const problem = domain ? timeProblem(domain, at) : null;
  if (problem) bad("particle.time-invalid", problem);
  return at;
}

/**
 * Visit context states in one section: evaluate each needed native time, hand it to `body`, and
 * put the previous time, selection and viewports back, also after a failure.
 */
function inContext(
  context: NonNullable<Loaded["context"]>,
  times: readonly number[],
  body: (contextTime: number) => void,
): void {
  const { owned, session } = context;
  const restoreViewports = captureViewports();
  const prior = session?.time;
  let error: unknown;
  let restoreError: unknown;
  try {
    inProject(owned.project, "sampling the particle context", () => {
      try {
        for (const t of times) {
          if (session) evaluateAt(owned, session, t);
          body(t);
        }
      } catch (e) {
        error = e;
      }
      if (session) {
        try {
          evaluateAt(owned, session, prior as number);
          context.setUnreliable(undefined);
        } catch (e) {
          restoreError = e;
        }
      }
    });
  } catch (e) {
    error ??= e;
  }
  restoreViewports();
  if (restoreError !== undefined) {
    const why = `the previous time ${prior} could not be put back: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`;
    context.setUnreliable(why);
    bad("particle.restore-failed", why);
  }
  if (error !== undefined) throw error;
}

/** Attachment frames of the current native state, in meters. */
function readFrames(
  context: NonNullable<Loaded["context"]>,
  wanted: readonly ResolvedAttachment[],
): Map<string, Frame> {
  const read = readInstances(context.owned, context.owned.plan);
  return new Map(
    wanted.map((a) => {
      const instance = read.find((i) => i.name === a.instance);
      const sample =
        "root" in a
          ? instance?.root
          : instance?.anchors.find((x) => x.name === a.anchor);
      if (!sample)
        return bad(
          "particle.unknown-anchor",
          `the context has no ${JSON.stringify(a)}`,
        );
      return [
        attachmentKey(a),
        { r: quatMatrix(sample.rotation), t: sample.position },
      ];
    }),
  );
}

/** Frames needed to evaluate the given times, keyed by context time. */
function requestsFor(l: Loaded, times: readonly number[]) {
  const wanted = new Map<number, Map<string, ResolvedAttachment>>();
  const context = l.context;
  if (!context || !l.evaluator) return wanted;
  for (const time of times)
    for (const r of l.evaluator.frameRequests(time, l.occurrence)) {
      const at = contextTime(context, r.time);
      const set = wanted.get(at) ?? new Map();
      set.set(attachmentKey(r.attachment), r.attachment);
      wanted.set(at, set);
    }
  return wanted;
}

const providerOf =
  (l: Loaded, frames: ReadonlyMap<number, Map<string, Frame>>): FrameProvider =>
  (attachment, time) => {
    const context = l.context as NonNullable<Loaded["context"]>;
    const frame = frames
      .get(contextTime(context, time))
      ?.get(attachmentKey(attachment));
    return frame ?? bad("particle.context-required", "a frame was not sampled");
  };

function checkTimes(times: readonly unknown[]): number[] {
  if (!Array.isArray(times) || times.length === 0)
    bad("particle.bad-request", "times must be a non-empty list of seconds");
  // every sample travels in the response: refuse before evaluating them
  if (times.length > MAX_SAMPLES) tooLong();
  for (const t of times)
    if (typeof t !== "number" || !(Number.isFinite(t) && t >= 0))
      bad("particle.time-invalid", `invalid time ${String(t)}`);
  return times as number[];
}

function evaluateNow(req: EvaluateParticlesRequest): EvaluateParticlesResult {
  const l = load(req);
  const evaluator =
    l.evaluator ??
    bad("particle.bad-request", "only an effect is evaluated over time");
  const times = checkTimes(req.times);
  const frames = new Map<number, Map<string, Frame>>();
  const sampled: SampledFrame[] = [];
  const wanted = requestsFor(l, times);
  if (l.context && wanted.size > 0) {
    const context = l.context;
    inContext(
      context,
      [...wanted.keys()].sort((a, b) => a - b),
      (at) => {
        const attachments = [...(wanted.get(at)?.values() ?? [])];
        const read = readFrames(context, attachments);
        frames.set(at, read);
        for (const a of attachments) {
          const f = read.get(attachmentKey(a)) as Frame;
          sampled.push({
            instance: a.instance,
            anchor: "root" in a ? null : a.anchor,
            time: at,
            position: [...f.t],
            rotation: [...matQuat(f.r)],
          });
        }
      },
    );
  }
  const provider = providerOf(l, frames);
  const budget = new LengthBudget(RESPONSE_BUDGET);
  const samples = times.map((time) => {
    const sample = {
      time,
      particles: evaluator.at(time, l.occurrence, provider),
    };
    if (!budget.addJson(sample)) tooLong();
    return sample;
  });
  return {
    ok: true,
    evaluation: {
      target: l.bundle.target.variantId,
      occurrenceId: l.occurrence,
      horizon: evaluator.horizon,
      samples,
      frames: sampled,
    },
  };
}

function pick<T extends { name: string }>(
  all: readonly T[],
  names: readonly string[] | undefined,
  what: string,
): { item: T; index: number }[] {
  const indexed = all.map((item, index) => ({ item, index }));
  if (names === undefined) return indexed;
  const unknown = names.filter((n) => !all.some((x) => x.name === n));
  if (names.length === 0 || unknown.length > 0)
    bad(
      "particle.bad-request",
      `unknown or empty ${what} selection ${JSON.stringify(names)}; available: ${all.map((x) => x.name).join(", ")}`,
    );
  return indexed.filter((x) => names.includes(x.item.name));
}

/** One orientation and view of the profile, as every frame of it is drawn. */
interface Sample {
  readonly view: ResolvedParticleProfile["views"][number];
  readonly viewIndex: number;
  readonly orientation: ResolvedParticleProfile["orientations"][number];
  readonly basis: CameraBasis;
  readonly turn: Mat3;
}

function samplesOf(
  profile: ResolvedParticleProfile,
  views: ReturnType<typeof pick<ResolvedParticleProfile["views"][number]>>,
  turns: ReturnType<
    typeof pick<ResolvedParticleProfile["orientations"][number]>
  >,
): Sample[] {
  return turns.flatMap((o) =>
    views.map((v) => ({
      view: v.item,
      viewIndex: v.index,
      orientation: o.item,
      basis: cameraBasis(v.item.azimuth, profile.elevation),
      turn: orientationMatrix(o.item.rotation),
    })),
  );
}

/** The opaque image and exact depth of the context's current native state, per sample. */
function opaqueLayers(
  context: NonNullable<Loaded["context"]>,
  profile: ResolvedParticleProfile,
  samples: readonly Sample[],
): OpaqueLayer[] {
  const lighting = {
    ambient: profile.ambient,
    space: profile.lightingSpace,
    lights: profile.lights,
    unlit: false,
  };
  const scene = gatherScene(context.owned);
  return samples.map((s) => {
    const { turn } = s;
    const image = renderView(
      context.owned,
      scene,
      { azimuth: s.view.azimuth, elevation: profile.elevation },
      profile.pixelsPerUnit,
      lighting,
      0,
      imageBudget(),
      undefined,
      turn,
    );
    return opaqueLayer({
      image,
      boxes: scene.map((c) =>
        turn === IDENTITY ? c.corners : c.corners.map((p) => mulVec(turn, p)),
      ),
      basis: s.basis,
      pixelsPerUnit: profile.pixelsPerUnit,
    });
  });
}

const boxesOf = (
  particles: readonly Particle[],
  profile: ResolvedParticleProfile,
  s: Sample,
) => particles.map((p) => particleBox(p, profile, s.basis, s.turn));

/** One frame of a sample: the particles over, or only hidden by, the opaque layer. */
function drawFrame(
  boxes: ReturnType<typeof boxesOf>,
  profile: ResolvedParticleProfile,
  s: Sample,
  crop: Crop,
  layer: OpaqueLayer | undefined,
  particlesOnly: boolean,
): Uint8ClampedArray {
  return composite({
    particles: boxes,
    basis: s.basis,
    pixelsPerUnit: profile.pixelsPerUnit,
    crop,
    ambient: profile.ambient,
    ...(layer ? { opaque: layer, particlesOnly } : {}),
    maxBytes: imageBudget(),
  });
}

/** The interval of a request, with the profile's defaults; refused before anything is sampled. */
function intervalOf(
  animate: ParticleInterval,
  profile: ResolvedParticleProfile,
) {
  const { from, to } = animate;
  const fps = animate.fps ?? profile.fps;
  const loop = animate.loop ?? false;
  if (
    typeof from !== "number" ||
    typeof to !== "number" ||
    typeof fps !== "number" ||
    typeof loop !== "boolean"
  )
    bad(
      "particle.bad-request",
      "animate takes numbers 'from', 'to' and 'fps' and a boolean 'loop'",
    );
  const checked = <T>(fn: () => T): T => {
    try {
      return fn();
    } catch (e) {
      return bad(
        "particle.bad-request",
        e instanceof Error ? e.message : String(e),
      );
    }
  };
  return {
    count: checked(() => particleFrameCount(from, to, fps, loop)),
    timing: (): AnimationTiming =>
      checked(() => particleTiming(from, to, fps, loop)),
  };
}

function previewNow(
  req: PreviewParticlesRequest,
  emit: EmitFile | undefined,
): PreviewParticlesResult {
  const t0 = performance.now();
  const l = load(req);
  const profile = l.bundle.profile;
  const views = pick(profile.views, req.views, "view");
  const turns = pick(profile.orientations, req.orientations, "orientation");
  const deflate = deflater();
  const response = new LengthBudget(RESPONSE_BUDGET);
  // binary files are bounded by the file system; only inline base64 counts against the result
  const inline = (bytes: Uint8Array): string => {
    const text = toBase64(bytes);
    if (!response.add(text.length)) tooLong();
    return text;
  };
  const png = (bytes: Uint8Array) =>
    emit ? { pngFile: emit("png", bytes) } : { png: inline(bytes) };
  const done = (
    samples: { time: number; particles: number }[],
    stills: ParticleStill[],
    animations: ParticleAnimation[],
  ): PreviewParticlesResult => ({
    ok: true,
    preview: {
      target: l.bundle.target.variantId,
      profile: profile.id,
      occurrenceId: l.occurrence,
      samples,
      views: stills,
      animations,
      elapsedMs: Math.round(performance.now() - t0),
    },
  });

  if (!l.evaluator) {
    if (req.time !== undefined || req.animate)
      bad("particle.bad-request", "a particle visual has no time");
    const visual = closureOf(l.bundle).visuals[0];
    if (!visual) return bad("particle.bad-request", "no visual to show");
    const stills = turns.flatMap((o) =>
      views.map((v): ParticleStill => {
        const image = renderVisual(
          visual,
          profile,
          o.index,
          v.index,
          "base",
          imageBudget(),
        );
        return {
          view: v.item.name,
          orientation: o.item.name,
          width: image.width,
          height: image.height,
          offset: image.offset,
          ...png(
            encodePngBytes(image.width, image.height, image.data, deflate),
          ),
        };
      }),
    );
    return done([], stills, []);
  }

  const evaluator = l.evaluator;
  if (req.time !== undefined && req.animate)
    bad("particle.bad-request", "give either time or animate");
  const loop = req.animate?.loop ?? false;
  let timing: AnimationTiming | null = null;
  if (req.animate) {
    const interval = intervalOf(req.animate, profile);
    // decided from the count, before any frame entry exists
    if (interval.count > MAX_SAMPLES) tooLong();
    timing = interval.timing();
  }
  const times = checkTimes(
    timing ? timing.frames.map((f) => f.time) : [req.time ?? 0],
  );
  const samples = samplesOf(profile, views, turns);

  // ---- context: attachment frames and the opaque images, read while the native state is live
  const frames = new Map<number, Map<string, Frame>>();
  const opaque = new Map<number, OpaqueLayer[]>();
  const wanted = requestsFor(l, times);
  const context = l.context;
  if (context) {
    const stills = new Set(times.map((t) => contextTime(context, t)));
    const needed = [...new Set([...stills, ...wanted.keys()])].sort(
      (a, b) => a - b,
    );
    inContext(context, needed, (at) => {
      const attachments = [...(wanted.get(at)?.values() ?? [])];
      if (attachments.length > 0)
        frames.set(at, readFrames(context, attachments));
      if (stills.has(at))
        opaque.set(at, opaqueLayers(context, profile, samples));
    });
  }

  // ---- particles
  const provider = providerOf(l, frames);
  const particles = times.map((t) => evaluator.at(t, l.occurrence, provider));
  const counts = times.map((time, i) => ({
    time,
    particles: (particles[i] as Particle[]).length,
  }));
  const stills: ParticleStill[] = [];
  const animations: ParticleAnimation[] = [];
  samples.forEach((s, i) => {
    const boxes = particles.map((list) => boxesOf(list, profile, s));
    const layers = times.map((t) =>
      context ? opaque.get(contextTime(context, t))?.[i] : undefined,
    );
    // one registered canvas for every frame: particles and context over the whole interval
    let union: Crop | null = null;
    boxes.forEach((list, k) => {
      union = unionCrop(
        union,
        particleCrop(list, s.basis, profile.pixelsPerUnit),
      );
      const layer = layers[k];
      if (layer)
        union = unionCrop(union, {
          x: layer.offset[0],
          y: layer.offset[1],
          width: layer.width,
          height: layer.height,
        });
    });
    const crop: Crop = union ?? EMPTY_CROP;
    assertLattice(crop);
    const draw = (k: number) =>
      drawFrame(
        boxes[k] as ReturnType<typeof boxesOf>,
        profile,
        s,
        crop,
        layers[k],
        false,
      );
    const image: ParticleImage = {
      view: s.view.name,
      orientation: s.orientation.name,
      width: crop.width,
      height: crop.height,
      offset: [crop.x, crop.y],
    };
    if (!timing) {
      stills.push({
        ...image,
        ...png(encodePngBytes(crop.width, crop.height, draw(0), deflate)),
      });
      return;
    }
    const apng = encodeApngBytes(
      crop.width,
      crop.height,
      timing.frames.map((f, k) => ({
        data: draw(k),
        delayNum: f.delayNum,
        delayDen: f.delayDen,
      })),
      loop,
      deflate,
    );
    animations.push({
      ...image,
      ...(emit ? { apngFile: emit("apng", apng) } : { apng: inline(apng) }),
      frames: timing.frames.length,
      playSeconds: timing.playSeconds,
    });
  });
  return done(counts, stills, animations);
}

/**
 * Create the package directory, let `fill` write its files and give the manifest, and publish that
 * last. A failure removes what this call created, or reports what it could not remove.
 */
function publishPackage(
  outputDir: string,
  writer: PackageWriter,
  subdirs: readonly string[],
  fill: () => string,
): { manifestPath: string } | Extract<ProduceParticlesResult, { ok: false }> {
  try {
    writer.begin(subdirs);
    return { manifestPath: writer.publish(fill()) };
  } catch (e) {
    const { leftover } = writer.abort();
    const f = failure(e);
    return {
      ok: false,
      failure: {
        ...f.failure,
        message: `${f.failure.message}. ${
          leftover.length
            ? `The package directory '${outputDir}' is INCOMPLETE and has no manifest.json; could not remove: ${leftover.join(", ")}`
            : "No package was published; the files this call created were removed."
        }`,
        ...(leftover.length ? { incompleteOutput: leftover } : {}),
      },
    };
  }
}

function bakedContext(l: Loaded): BakedContext | null {
  const named = l.evaluator?.effect.context;
  if (!named || !l.context) return null;
  const domain = l.context.owned.plan.motion.domain;
  return {
    kind: named.kind,
    id: named.id,
    animation: named.animation ?? null,
    pose: named.pose ?? null,
    timeline:
      l.context.session && domain
        ? { durationSeconds: domain.duration, bounded: domain.bounded }
        : null,
  };
}

/**
 * Bake the complete effect: one registered sequence of particle-only frames per orientation and
 * view. Frames are evaluated, drawn and written one at a time; nothing of a frame is retained.
 */
function bakeNow(
  req: ProduceParticlesRequest,
  animate: ParticleInterval,
  t0: number,
): ProduceParticlesResult {
  const l = load(req);
  const evaluator =
    l.evaluator ??
    bad(
      "particle.bad-request",
      "a particle visual has no time; bake an effect",
    );
  const profile = l.bundle.profile;
  const samples = samplesOf(
    profile,
    pick(profile.views, undefined, "view"),
    pick(profile.orientations, undefined, "orientation"),
  );
  const interval = intervalOf(animate, profile);
  assertListable(interval.count, samples.length);
  const timing = interval.timing();
  const times = timing.frames.map((f) => f.time);
  const writer = new PackageWriter(
    prepareDestination(req.outputDir, req.interactive === true),
  );

  // ---- attachment frames, then the canvas of each sequence: particles over the whole interval
  const context = l.context;
  const frames = new Map<number, Map<string, Frame>>();
  const wanted = requestsFor(l, times);
  if (context && wanted.size > 0)
    inContext(
      context,
      [...wanted.keys()].sort((a, b) => a - b),
      (at) => {
        frames.set(
          at,
          readFrames(context, [...(wanted.get(at)?.values() ?? [])]),
        );
      },
    );
  const provider = providerOf(l, frames);
  const unions: (Crop | null)[] = samples.map(() => null);
  for (const t of times) {
    const particles = evaluator.at(t, l.occurrence, provider);
    samples.forEach((s, i) => {
      unions[i] = unionCrop(
        unions[i] ?? null,
        particleCrop(
          boxesOf(particles, profile, s),
          s.basis,
          profile.pixelsPerUnit,
        ),
      );
    });
  }
  const crops = unions.map((u) => u ?? EMPTY_CROP);
  crops.forEach(assertLattice);

  const manifest = bakedManifestOf({
    profile,
    effect: evaluator.effect,
    occurrenceId: l.occurrence,
    context: bakedContext(l),
    timing,
    crops,
  });
  const json = `${JSON.stringify(manifest)}\n`;

  // ---- frames, grouped by the context state that hides them
  const deflate = deflater();
  const draw = (indices: readonly number[], layers?: OpaqueLayer[]) => {
    for (const k of indices) {
      const particles = evaluator.at(
        times[k] as number,
        l.occurrence,
        provider,
      );
      samples.forEach((s, i) => {
        const crop = crops[i] as Crop;
        const data = drawFrame(
          boxesOf(particles, profile, s),
          profile,
          s,
          crop,
          layers?.[i],
          true,
        );
        writer.write(
          manifest.sequences[i]?.framePaths[k] as string,
          encodePngBytes(crop.width, crop.height, data, deflate),
        );
      });
    }
  };
  const published = publishPackage(
    req.outputDir,
    writer,
    [BAKED_FRAME_DIR],
    () => {
      if (!context) draw(times.map((_, k) => k));
      else {
        const states = new Map<number, number[]>();
        times.forEach((t, k) => {
          const at = contextTime(context, t);
          const indices = states.get(at) ?? [];
          states.set(at, indices);
          indices.push(k);
        });
        inContext(
          context,
          [...states.keys()].sort((a, b) => a - b),
          (at) =>
            draw(
              states.get(at) as number[],
              opaqueLayers(context, profile, samples),
            ),
        );
      }
      return json;
    },
  );
  if ("ok" in published) return published;
  return {
    ok: true,
    production: {
      outputDir: req.outputDir,
      manifestPath: published.manifestPath,
      schemaVersion: BAKED_SCHEMA_VERSION,
      kind: BAKED_KIND,
      target: l.bundle.target.variantId,
      sequences: samples.length,
      frames: times.length,
      playSeconds: timing.playSeconds,
      bytesWritten: writer.bytes,
      elapsedMs: Math.round(performance.now() - t0),
    },
  };
}

function produceNow(req: ProduceParticlesRequest): ProduceParticlesResult {
  const t0 = performance.now();
  if (req.animate !== undefined) return bakeNow(req, req.animate, t0);
  // the context only proves that the attachments name real things; nothing of it is exported
  const l = load(req);
  const slots = resourceSlots(l.bundle);
  const writer = new PackageWriter(
    prepareDestination(req.outputDir, req.interactive === true),
  );
  const deflate = deflater();
  const published = publishPackage(req.outputDir, writer, ["color"], () => {
    const resources: ResourceRecord[] = slots.map((slot) => {
      const image = renderVisual(
        slot.visual,
        l.bundle.profile,
        slot.orientationIndex,
        slot.directionIndex,
        "neutral",
        imageBudget(),
      );
      writer.write(
        slot.colorPath,
        encodePngBytes(image.width, image.height, image.data, deflate),
      );
      return {
        visualVariantId: slot.visual.variantId,
        orientationIndex: slot.orientationIndex,
        directionIndex: slot.directionIndex,
        colorPath: slot.colorPath,
        width: image.width,
        height: image.height,
        offset: image.offset,
      };
    });
    const data = effectDataOf(l.bundle);
    if (data)
      writer.write(
        EFFECT_DATA_FILE,
        new TextEncoder().encode(`${JSON.stringify(data)}\n`),
      );
    return `${JSON.stringify(manifestOf(l.bundle, resources))}\n`;
  });
  if ("ok" in published) return published;
  return {
    ok: true,
    production: {
      outputDir: req.outputDir,
      manifestPath: published.manifestPath,
      schemaVersion: PARTICLE_SCHEMA_VERSION,
      target: l.bundle.target.variantId,
      resources: slots.length,
      effectData: l.evaluator !== null,
      bytesWritten: writer.bytes,
      elapsedMs: Math.round(performance.now() - t0),
    },
  };
}

const guarded = <T>(fn: () => T): Promise<T | ReturnType<typeof failure>> =>
  runExclusive(() => {
    try {
      return fn();
    } catch (e) {
      return failure(e);
    }
  });

export const evaluateParticles = (
  req: EvaluateParticlesRequest,
): Promise<EvaluateParticlesResult> => guarded(() => evaluateNow(req));

export const previewParticles = (
  req: PreviewParticlesRequest,
  /** Deliver encoded images as binary files instead of base64 strings in the result. */
  emit?: EmitFile,
): Promise<PreviewParticlesResult> => guarded(() => previewNow(req, emit));

export const produceParticles = (
  req: ProduceParticlesRequest,
): Promise<ProduceParticlesResult> => guarded(() => produceNow(req));
