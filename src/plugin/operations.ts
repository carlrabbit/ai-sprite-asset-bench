// Reusable realization operations. Caller independent: plain data in, plain data out, no CDP,
// no UI, no files of the caller. The plugin exposes them through `AiSpriteAssetBench` and the editor action.

import { restFrames } from "../authoring/faces";
import { toBase64 } from "../authoring/wire";
import {
  type CompileResult,
  compileBundle,
  type Diagnostic,
  formatDiagnostic,
  type ResolvedModel,
} from "../domain";
import {
  BudgetError,
  fitCount,
  imageFits,
  LengthBudget,
  RESPONSE_BUDGET,
} from "../domain/budget";
import { IDENTITY, type Mat3, matQuat } from "../domain/math";
import {
  EDITOR_MAX_STRING_LENGTH,
  MAX_BUFFER_BYTES,
} from "../domain/representation";
import {
  type AnimationFrameTime,
  type AnimationTiming,
  animationFrameCount,
  animationTiming,
  CanvasRangeError,
  encodeApngBytes,
  registerFrames,
} from "../preview/apng";
import {
  ORIENTATION_DEFAULT_PPU,
  ORIENTATION_ELEVATION,
  ORIENTATION_VIEWS,
  type ViewSpec,
} from "../preview/camera";
import {
  estimateManifestBytes,
  type FramePlan,
  MANIFEST_CHAR_LIMIT,
  MANIFEST_SCHEMA_VERSION,
  type Manifest,
  ManifestBudget,
  type ManifestEvent,
  type ManifestSprite,
  oneCycle,
  ProductionRangeError,
  pathWidths,
} from "../preview/production";
import type { SheetView } from "../preview/sheet";
import { apply, type Frame } from "../realize/frames";
import { MotionRangeError, timeProblem } from "../realize/motion";
import {
  type EvaluatedAnchors,
  type MotionRequest,
  type PlanInstance,
  planRealization,
  type RealizationPlan,
  type RealizeDiagnostic,
  type RealizeOptions,
  type RealizeTarget,
  resolveDeclarationId,
} from "../realize/plan";
import {
  manifestOf,
  recolorMaterialsOf,
  type Schedule,
  SpatialCollector,
  scheduleOf,
} from "../spatial/produce";
import {
  attachDetail,
  type DetailState,
  disposeDetail,
  liveDetailCount,
  prepareDetail,
} from "./detail";
import type { EmitFile } from "./local-operations";
import {
  type Evaluation,
  evaluateAt,
  eventsFor,
  freezePlacements,
  type MotionSession,
  readInstances,
  readSample,
  type SceneSample,
} from "./motion";
import { hostApi } from "./native";
import {
  captureViewports,
  composeSheet,
  encodePng,
  encodePngFile,
  FLAT_LIGHTING,
  gatherScene,
  type Lighting,
  layoutSheet,
  lightingOf,
  PreviewError,
  renderView,
} from "./preview";
import {
  addSamples,
  basesOf,
  captureFrame,
  deflater,
  layersOf,
  nativeScene,
  newInstances,
  PackageWriter,
  ProductionError,
  prepareDestination,
} from "./production";
import {
  activate,
  buildProject,
  closeProject,
  HOST_SCALE,
  IK_ORIENTATION_TOLERANCE,
  IK_TOLERANCE,
  type IkOutcome,
  inProject,
  isOpen,
  type Owned,
  ProjectContextError,
  repose,
  restoreSelection,
} from "./realizer";
import { MotionError } from "./solve";

export type FailurePhase =
  | "particles"
  | "source"
  | "target"
  | "realize"
  | "lifecycle"
  | "host"
  | "persistence"
  | "preview"
  | "motion"
  | "production";

export interface Failure {
  readonly phase: FailurePhase;
  readonly code: string;
  readonly message: string;
  /** Ownership key of the target the failure belongs to, when known. */
  readonly key?: string;
  readonly diagnostics?: readonly (Diagnostic | RealizeDiagnostic)[];
  /** Native projects this operation could not dispose of and that are still open (uuids). */
  readonly leftoverProjects?: readonly string[];
  /** Production: files/directories of this call that could not be removed after a failure (no manifest exists). */
  readonly incompleteOutput?: readonly string[];
}

export type Outcome<T> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly failure: Failure };

export interface RealizeRequest {
  /** Data-only declaration bundle (untrusted; validated and compiled before any native change). */
  readonly bundle: unknown;
  readonly target: RealizeTarget;
  readonly options?: RealizeOptions;
  /** Explicit authorization to replace the generated project this target already owns. */
  readonly replace?: boolean;
  /** Ownership key; defaults to `<kind>:<qualified declaration id>`. */
  readonly key?: string;
  /** Optional versioned appearance-detail extension (see src/authoring/wire.ts); validated before any native mutation. */
  readonly authoring?: unknown;
}

/** What time-based state the generated project actually represents. */
export interface MotionState {
  /** false: rest, a named static pose or static inspection (no time axis). */
  readonly evaluated: boolean;
  /** false: a failed transition could not be undone; the native model is not a reliable sample. */
  readonly valid: boolean;
  /** Why the state is unreliable (both the original and the restoration error), or null. */
  readonly invalid: string | null;
  readonly mode: "static" | "clip" | "composition";
  readonly animation: string | null;
  /** The time the editor model currently represents (the playhead). */
  readonly time: number | null;
  /** Clip duration (standalone) or composition duration. */
  readonly duration: number | null;
  /** Standalone clip only. */
  readonly loop: boolean | null;
  /** Composition times are 0..duration; a standalone clip accepts any finite time >= 0. */
  readonly timeDomain: "bounded" | "unbounded" | null;
  readonly clips: RealizationPlan["motion"]["clips"];
  readonly playing: boolean;
}

export interface Summary {
  readonly key: string;
  readonly projectUuid: string;
  readonly target: RealizationPlan["target"];
  readonly motion: MotionState;
  readonly instances: readonly string[];
  readonly counts: {
    readonly groups: number;
    readonly cubes: number;
    readonly locators: number;
    readonly nullObjects: number;
    readonly textures: number;
    readonly collections: number;
  };
  readonly hostScale: number;
  readonly ikTolerance: number;
}

export type RealizeResult = Outcome<{
  readonly summary: Summary;
  readonly warnings: readonly RealizeDiagnostic[];
  readonly ik: readonly IkOutcome[];
  readonly motion: RealizationPlan["motion"];
  /** Present for an animated target: the evaluated state at the realized time. */
  readonly sample?: SceneSample;
}>;

interface Record_ {
  readonly owned: Owned;
  readonly model: ResolvedModel;
  /** Static pose mode may replace the target (an animation ends when a named pose is set). */
  target: RealizeTarget;
  readonly options: RealizeOptions;
  /** Motion state; null for a static (rest, named pose or static inspection) project. */
  session: MotionSession | null;
}

/**
 * Narrow seam to the interactive playback module (which depends on this one): lets operations
 * report playback state and stop playback before a deliberate seek or a static pose.
 */
export const playbackHooks: {
  playing(key: string): boolean;
  stop(key: string, reason: string): void;
} = {
  playing: () => false,
  stop: () => {},
};

const registry = new Map<string, Record_>();

const fail = (
  phase: FailurePhase,
  code: string,
  message: string,
  extra: Partial<Failure> = {},
): { ok: false; failure: Failure } => ({
  ok: false,
  failure: { phase, code, message, ...extra },
});

/**
 * Native operations on the editor's selected-project globals must not interleave: product
 * operations run one after another (a later call waits for the earlier one).
 */
let tail: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T> | T): Promise<T> {
  const run = tail.then(fn, fn);
  tail = run.catch(() => {});
  // Whatever an operation did (or failed to do), observers of the current state refresh.
  void run.then(emitChange, emitChange);
  return run;
}

const changeListeners = new Set<() => void>();
function emitChange(): void {
  for (const l of [...changeListeners]) {
    try {
      l();
    } catch {}
  }
}
/** Observe operation outcomes (the editor panel). Returns the unsubscribe function. */
export function onOperationsChange(fn: () => void): () => void {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
}

export interface SelectedMotion {
  readonly key: string;
  readonly time: number | null;
  readonly duration: number;
  readonly loop: boolean;
  readonly valid: boolean;
  readonly invalid: string | null;
}

/**
 * The generated animated project that is currently selected in the editor, or null (an unrelated
 * tab, a static generated project, nothing open). Reads only; never selects anything.
 */
export function selectedMotion(): SelectedMotion | null {
  const uuid = hostApi().getProject()?.uuid;
  if (!uuid) return null;
  for (const [key, r] of registry) {
    if (!r.session || r.owned.project.uuid !== uuid || !isOpen(r.owned.project))
      continue;
    const m = motionState(r.owned, r.session);
    return {
      key,
      time: m.time,
      duration: r.owned.plan.motion.duration as number,
      loop: m.loop === true,
      valid: m.valid,
      invalid: m.invalid,
    };
  }
  return null;
}

const contextFailure = (
  e: unknown,
  code: string,
  fallbackPhase: FailurePhase,
  key?: string,
) => {
  if (e instanceof ProjectContextError)
    return fail("lifecycle", "lifecycle.project-context", e.message, {
      ...(key ? { key } : {}),
      ...(e.leftover.length ? { leftoverProjects: e.leftover } : {}),
    });
  return fail(fallbackPhase, code, errorMessage(e), key ? { key } : {});
};

function record(key: string): Record_ | undefined {
  const r = registry.get(key);
  if (r && !isOpen(r.owned.project)) {
    // Closed outside this plugin: forget the association and release the owner's detail data and GPU textures.
    disposeDetail(r.owned.detail);
    registry.delete(key);
    return undefined;
  }
  return r;
}

/**
 * Projects whose native geometry is not known to represent their recorded state: a transition
 * or evaluation failed and its restoration failed too. Cleared by the next successful evaluation
 * or pose of the project (which rewrites the native state), never by time passing.
 */
const unreliable = new WeakMap<Owned, string>();

class RestoreFailure extends Error {
  constructor(
    readonly original: unknown,
    readonly restore: unknown,
  ) {
    super(
      `${errorMessage(original)}; and putting the previous state back failed: ${errorMessage(restore)}`,
    );
  }
}

function motionState(owned: Owned, session: MotionSession | null): MotionState {
  const m = owned.plan.motion;
  const invalid = unreliable.get(owned) ?? null;
  return {
    evaluated: m.evaluated,
    valid: invalid === null,
    invalid,
    mode: m.mode,
    animation: owned.plan.target.animation,
    time: session && invalid === null ? session.time : null,
    duration: m.evaluated ? m.duration : null,
    loop:
      m.mode === "clip"
        ? ((m.clips[0] as { loop: boolean }).loop ?? null)
        : null,
    timeDomain: m.domain ? (m.domain.bounded ? "bounded" : "unbounded") : null,
    clips: m.clips,
    playing: playbackHooks.playing(owned.key),
  };
}

function summarize(owned: Owned, session: MotionSession | null): Summary {
  const H = hostApi();
  let groups = 0;
  let cubes = 0;
  let locators = 0;
  let nulls = 0;
  for (const i of owned.instances.values()) {
    groups += 1 + i.bones.size;
    cubes += i.cubes.length;
    locators += i.anchors.size;
    nulls += i.poles.size + i.controllers.size;
  }
  void H;
  return {
    key: owned.key,
    projectUuid: owned.project.uuid,
    target: owned.plan.target,
    motion: motionState(owned, session),
    instances: owned.plan.instances.map((i) => i.name),
    counts: {
      groups,
      cubes,
      locators,
      nullObjects: nulls,
      textures: owned.textures.size,
      collections: owned.collections.size,
    },
    hostScale: HOST_SCALE,
    ikTolerance: IK_TOLERANCE,
  };
}

const errorMessage = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

/**
 * Compile the bundle, plan the target and (only if both succeed) create a new Generic Model
 * project. A target that already owns a project needs `replace`: the replacement is built first and
 * the previous owned project is closed only after the candidate succeeded; on any failure the
 * previous project is left as it was and an incomplete candidate is discarded.
 */
export function realize(req: RealizeRequest): Promise<RealizeResult> {
  return exclusive(() => realizeNow(req));
}

async function realizeNow(req: RealizeRequest): Promise<RealizeResult> {
  let compiled: CompileResult;
  try {
    compiled = compileBundle(req.bundle);
  } catch (e) {
    return fail(
      "source",
      "source.exception",
      `compiler failure: ${errorMessage(e)}`,
    );
  }
  if (!compiled.ok) {
    return fail(
      "source",
      "source.invalid",
      `source has ${compiled.diagnostics.filter((d) => d.severity === "error").length} error(s): ${compiled.diagnostics.map(formatDiagnostic).join("; ")}`,
      { diagnostics: compiled.diagnostics },
    );
  }
  const options = req.options ?? {};
  let planned = planRealization(compiled.model, req.target, options);
  // Motion: the project is built from the time-zero baseline (no follow/plant), so initial
  // placement is computed from full evaluated anchors; the requested time is evaluated after
  // placement is frozen (see `finalize`).
  let baseline: MotionRequest | undefined;
  const wantedTime = planned.ok ? planned.plan.motion.time : null;
  if (planned.ok && planned.plan.motion.evaluated) {
    baseline = {
      time: 0,
      skip: new Set(planned.plan.motion.constraints.map((_, i) => i)),
    };
    planned = planRealization(
      compiled.model,
      req.target,
      options,
      undefined,
      baseline,
    );
  }
  if (!planned.ok) {
    const first = planned.diagnostics[0];
    const targeting =
      first?.code === "realize.unknown-target" ||
      first?.code === "realize.ambiguous-target";
    return fail(
      targeting ? "target" : "realize",
      first?.code ?? "realize.failed",
      planned.diagnostics.map((d) => d.message).join("; "),
      { diagnostics: planned.diagnostics },
    );
  }
  const plan = planned.plan;
  const key = req.key ?? `${plan.target.kind}:${plan.target.id}`;
  const previous = record(key);
  if (previous && !req.replace) {
    return fail(
      "lifecycle",
      "lifecycle.target-exists",
      `target '${key}' already owns an open generated project; pass replace to replace it`,
      { key },
    );
  }
  let detail: DetailState | undefined;
  if (req.authoring !== undefined) {
    const prepared = prepareDetail(req.authoring, plan);
    if (!prepared.ok)
      return fail("realize", "authoring.invalid", prepared.error, { key });
    detail = prepared.state;
  }
  const H = hostApi();
  const selectedBefore = H.getProject();
  const replan = (evaluated: EvaluatedAnchors): RealizationPlan | null => {
    const again = planRealization(
      compiled.model,
      req.target,
      options,
      evaluated,
      baseline,
    );
    return again.ok ? again.plan : null;
  };
  let session: MotionSession | null = null;
  const sessionTarget: RealizeTarget = {
    kind: plan.target.kind,
    id: plan.target.id,
    ...(plan.target.pose ? { pose: plan.target.pose } : {}),
    ...(plan.target.animation ? { animation: plan.target.animation } : {}),
  };
  let evaluation: Evaluation | undefined;
  let built: Awaited<ReturnType<typeof buildProject>>;
  try {
    built = await buildProject(key, plan, key, replan, {
      ...(detail
        ? {
            detail: (owned: Owned) =>
              attachDetail(owned, detail as DetailState),
          }
        : {}),
      ...(plan.motion.evaluated
        ? {
            finalize: (owned: Owned) => {
              const s: MotionSession = {
                model: compiled.model,
                target: sessionTarget,
                options,
                placements: freezePlacements(owned.plan),
                plants: new Map(),
                time: 0,
                last: null,
              };
              evaluation = evaluateAt(owned, s, wantedTime ?? 0);
              session = s;
              return {
                ik: evaluation.ik,
                warnings: [...evaluation.plan.warnings],
              };
            },
          }
        : {}),
    });
  } catch (e) {
    // The builder disposed of the candidate (or reported what it could not); put the selection back.
    disposeDetail(detail);
    restoreSelection(selectedBefore);
    if (e instanceof MotionError)
      return fail("motion", e.code, e.message, { key });
    if (e instanceof ProjectContextError)
      return contextFailure(e, "host.build-failed", "host", key);
    return fail(
      "host",
      "host.build-failed",
      `native realization failed for '${key}': ${errorMessage(e)}`,
      { key },
    );
  }
  const candidate = built.owned.project;
  const lost = (detail: string, previousClosed: boolean) =>
    fail(
      "lifecycle",
      "lifecycle.candidate-lost",
      `the new generated project for '${key}' no longer exists ${detail}; ${previousClosed ? "the previous generated project had already been closed, so no generated project remains for this target" : "the previous generated project was left open and owned"}`,
      { key },
    );
  // Local check: a closed or vanished candidate is never reported as a realization.
  if (!isOpen(candidate)) {
    disposeDetail(detail);
    restoreSelection(selectedBefore);
    return lost("before the previous project was replaced", false);
  }
  if (previous) {
    playbackHooks.stop(key, "the project is being replaced");
    const problem = await closeProject(previous.owned.project);
    if (problem) {
      // The previous project is still open and stays owned; dispose only the abandoned candidate.
      const cleanup = await closeProject(built.owned.project);
      disposeDetail(detail);
      restoreSelection(selectedBefore);
      return fail(
        "lifecycle",
        "lifecycle.close-failed",
        `could not replace '${key}': ${problem}; the previous generated project stays open and owned${cleanup ? `; additionally the new candidate could not be closed: ${cleanup}` : ""}`,
        {
          key,
          ...(cleanup ? { leftoverProjects: [built.owned.project.uuid] } : {}),
        },
      );
    }
    disposeDetail(previous.owned.detail);
    registry.delete(key);
    if (!isOpen(candidate)) {
      restoreSelection(selectedBefore);
      return lost("while the previous project was being closed", true);
    }
  }
  registry.set(key, {
    owned: built.owned,
    model: compiled.model,
    target: sessionTarget,
    options,
    session,
  });
  // The new generated project is the selected one (closing the old one restores the selection it had).
  const warnings: RealizeDiagnostic[] = [...plan.warnings, ...built.warnings];
  try {
    activate(candidate, "showing the realized project");
  } catch (e) {
    if (!isOpen(candidate)) {
      // Gone, not merely unselectable: forget the stale association and release its detail data.
      disposeDetail(built.owned.detail);
      registry.delete(key);
      restoreSelection(selectedBefore);
      return lost("when it was selected", Boolean(previous));
    }
    // Open but not selectable: ownership stays recoverable, the outcome says it is not the active tab.
    warnings.push({
      severity: "warning",
      code: "lifecycle.not-selected",
      message: `the generated project for '${key}' is open and owned but could not be made the selected project: ${errorMessage(e)}`,
      member: key,
    });
  }
  for (const o of built.ik)
    if (o.status === "unsatisfied") warnings.push(ikWarning(o));
  let sample: SceneSample | undefined;
  if (session && evaluation) {
    try {
      sample = inProject(built.owned.project, `reading '${key}'`, () =>
        readSample(
          built.owned,
          session as MotionSession,
          evaluation as Evaluation,
        ),
      );
    } catch (e) {
      warnings.push({
        severity: "warning",
        code: "motion.sample-unavailable",
        message: `the evaluated state could not be read back: ${errorMessage(e)}`,
        member: key,
      });
    }
  }
  return {
    ok: true,
    summary: summarize(built.owned, session),
    warnings,
    ik: built.ik,
    motion: built.owned.plan.motion,
    ...(sample ? { sample } : {}),
  };
}

function ikWarning(o: IkOutcome, time?: number | null): RealizeDiagnostic {
  const when = time === undefined || time === null ? "" : ` at time ${time}`;
  const by =
    o.driver === "follow" || o.driver === "plant" ? ` (${o.driver})` : "";
  const angle = o.oriented
    ? `; orientation off ${o.oriented.orientationError.toFixed(4)} rad (tolerance ${IK_ORIENTATION_TOLERANCE}) at ${o.oriented.anchor === null ? "the end pivot" : `anchor '${o.oriented.anchor}'`}`
    : "";
  return {
    severity: "warning",
    code: "realize.ik-unsatisfied",
    message: `IK chain '${o.instance}.${o.chain}'${by}${when} did not reach its target${angle}: ${o.error.toFixed(4)} units short (target is ${o.distanceFromRoot.toFixed(4)} from the chain root, chain reach ${o.reach.toFixed(4)}, native tolerance ${IK_TOLERANCE}); expected ${fmt3(o.target)}, achieved ${fmt3(o.end)}`,
    member: `${o.instance}.${o.chain}`,
  };
}

const fmt3 = (v: readonly number[]): string =>
  `(${v.map((x) => x.toFixed(4)).join(", ")})`;

/** Re-evaluate a named static pose (or rest) on an owned asset project, always starting from rest. */
export function setPose(
  key: string,
  pose: string | null,
): Promise<
  Outcome<{
    readonly ik: readonly IkOutcome[];
    readonly warnings: readonly RealizeDiagnostic[];
    readonly summary: Summary;
  }>
> {
  return exclusive(() => {
    const r = record(key);
    if (!r)
      return fail(
        "lifecycle",
        "lifecycle.unknown-key",
        `no open generated project for '${key}'`,
        { key },
      );
    if (r.target.kind !== "asset")
      return fail(
        "realize",
        "realize.pose-not-allowed",
        "named poses apply to asset targets; compositions take instance poses from their source",
        { key },
      );
    // A named pose (or rest) is static inspection: it ends any clip evaluation of this project.
    const next: RealizeTarget =
      pose === null
        ? { kind: "asset", id: r.target.id }
        : { kind: "asset", id: r.target.id, pose };
    const planned = planRealization(r.model, next, r.options);
    if (!planned.ok) {
      const first = planned.diagnostics[0];
      return fail(
        first?.code === "realize.unknown-target" ? "target" : "realize",
        first?.code ?? "realize.failed",
        planned.diagnostics.map((d) => d.message).join("; "),
        { key, diagnostics: planned.diagnostics },
      );
    }
    const prior = { plan: r.owned.plan, time: r.session?.time ?? null };
    try {
      playbackHooks.stop(key, "a static pose was set");
      const ik = inProject(r.owned.project, `posing '${key}'`, () => {
        try {
          return repose(r.owned, planned.plan);
        } catch (e) {
          // The layout may be half-written: put the previous state back before reporting.
          try {
            if (r.session) evaluateAt(r.owned, r.session, prior.time as number);
            else repose(r.owned, prior.plan);
          } catch (re) {
            throw new RestoreFailure(e, re);
          }
          throw e;
        }
      });
      unreliable.delete(r.owned);
      r.target = next;
      r.session = null;
      const warnings: RealizeDiagnostic[] = [...planned.plan.warnings];
      for (const o of ik)
        if (o.status === "unsatisfied") warnings.push(ikWarning(o));
      return {
        ok: true as const,
        ik,
        warnings,
        summary: summarize(r.owned, r.session),
      };
    } catch (e) {
      if (e instanceof RestoreFailure) {
        unreliable.set(r.owned, e.message);
        return fail(
          "motion",
          "motion.restore-failed",
          `setting the pose failed and the previous state could not be restored; '${key}' is marked unreliable until it is evaluated or posed again: ${e.message}`,
          { key },
        );
      }
      if (e instanceof MotionError)
        return fail(
          "motion",
          e.code,
          `${e.message} (the previous state was restored)`,
          { key },
        );
      if (e instanceof ProjectContextError)
        return contextFailure(e, "host.pose-failed", "host", key);
      return fail(
        "host",
        "host.pose-failed",
        `${errorMessage(e)} (the previous state was restored)`,
        { key },
      );
    }
  });
}

// ---- motion: evaluate / set_time ---------------------------------------------------------------------

/** Run a unit of native work in the exclusive operation lane (used by interactive playback). */
export const runExclusive = <T>(fn: () => Promise<T> | T): Promise<T> =>
  exclusive(fn);

/**
 * What particle operations may read of an owned project used as their physical context, and how
 * they report that it no longer represents its recorded state. Call inside `runExclusive`.
 */
export function contextRecord(key: string) {
  const r = record(key);
  if (!r) return undefined;
  return {
    owned: r.owned,
    session: r.session,
    staticInspection: Boolean(r.options.staticInspection),
    unreliable: unreliable.get(r.owned),
    setUnreliable(reason: string | undefined): void {
      if (reason === undefined) unreliable.delete(r.owned);
      else {
        playbackHooks.stop(key, "the native state is unreliable");
        unreliable.set(r.owned, reason);
      }
    },
  };
}
export const imageBudget = (): number => budgets.image;

/** Identity and time axis of an owned animated project, or undefined (not open / not animated). */
export function motionInfo(key: string):
  | {
      readonly uuid: string;
      /** The evaluated time the native model shows; null while the state is unreliable. */
      readonly time: number | null;
      /** The last time recorded internally: the recovery value, never an evaluated time. */
      readonly recorded: number;
      /** Why the native state is unreliable, or null when valid. */
      readonly invalid: string | null;
      readonly duration: number;
      readonly loop: boolean;
    }
  | undefined {
  const r = record(key);
  if (!r?.session) return undefined;
  const m = r.owned.plan.motion;
  const invalid = unreliable.get(r.owned) ?? null;
  return {
    uuid: r.owned.project.uuid,
    time: invalid === null ? r.session.time : null,
    recorded: r.session.time,
    invalid,
    duration: m.duration,
    loop: m.mode === "clip" ? Boolean(m.clips[0]?.loop) : false,
  };
}

/**
 * The representation limits in force: one response frame and one image buffer. Only tests narrow
 * them (see `setBudgetsForTest`). A request that does not fit is refused with the largest count
 * that did, so the caller can split it.
 */
const budgets = { response: RESPONSE_BUDGET, image: MAX_BUFFER_BYTES };
export function setBudgetsForTest(
  limits: { response?: number; image?: number } | null,
): void {
  budgets.response = limits?.response ?? RESPONSE_BUDGET;
  budgets.image = limits?.image ?? MAX_BUFFER_BYTES;
}

/** Fewer characters than any animation frame's timing entry serializes to. */
const MIN_FRAME_CHARS = 32;

/** The refusal for an accumulation that passed its budget; names the count that would fit. */
function overBudget(
  code: string,
  used: number,
  done: number,
  total: number,
  what: string,
): BudgetError {
  const fits = fitCount(used, done, budgets.response);
  return new BudgetError(
    code,
    `the result for ${total} ${what} is larger than one result document can carry (${budgets.response} characters; about ${used} after ${done} ${what}); split the request into calls of about ${fits} or fewer ${what}`,
  );
}

export interface SampleWarnings {
  readonly warnings: readonly RealizeDiagnostic[];
}
export type SampledScene = SceneSample & SampleWarnings;

function sampleWarnings(
  s: Pick<SceneSample, "ik" | "time">,
): RealizeDiagnostic[] {
  return s.ik
    .filter((o) => o.status === "unsatisfied")
    .map((o) => ikWarning(o, s.time));
}

type Sampling =
  | {
      readonly ok: true;
      readonly scenes: SampledScene[];
    }
  | { readonly ok: false; readonly failure: Failure };

/**
 * Evaluate several times of an animated project inside one selected-project section. The prior
 * evaluated time is always put back (`restore`), also after a failed time; an unrecoverable
 * restoration is reported with its own code instead of being swallowed. `body` runs after each
 * evaluation while that state is live (rendering reads the native scene there).
 */
function sampleSection(
  r: Record_,
  key: string,
  times: readonly number[],
  restore: boolean,
  body?: (ev: Evaluation, index: number) => void,
  budget?: LengthBudget,
  inspect?: Inspection,
): Sampling {
  const session = r.session as MotionSession;
  const prior = session.time;
  const restoreViewports = captureViewports();
  const scenes: SampledScene[] = [];
  let error: unknown;
  let restoreError: unknown;
  let wrote = false;
  try {
    inProject(r.owned.project, `evaluating '${key}'`, () => {
      wrote = true;
      try {
        times.forEach((t, i) => {
          const ev = evaluateAt(r.owned, session, t);
          const read = readSample(r.owned, session, ev, inspect?.joints);
          const sample = inspect?.instances
            ? {
                ...read,
                instances: read.instances.filter((x) =>
                  inspect.instances?.has(x.name),
                ),
              }
            : read;
          const scene = { ...sample, warnings: sampleWarnings(sample) };
          // Account the sample's real UTF-8 size now; a refusal restores the prior state below.
          if (budget && !budget.addJson(scene))
            throw overBudget(
              "motion.response-too-large",
              budget.used,
              i + 1,
              times.length,
              "times",
            );
          scenes.push(scene);
          body?.(ev, i);
        });
      } catch (e) {
        error = e;
      }
      if (restore || error !== undefined) {
        try {
          evaluateAt(r.owned, session, prior);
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
    playbackHooks.stop(key, "the native state is unreliable");
    const why = `the previous time ${prior} of '${key}' could not be put back: ${errorMessage(restoreError)}${error === undefined ? "" : ` (the evaluation had failed first: ${errorMessage(error)})`}`;
    unreliable.set(r.owned, why);
    return {
      ok: false,
      failure: {
        phase: "motion",
        code: "motion.restore-failed",
        message: `${why}; the editor model does not reliably represent any time until it is evaluated again (set_time or evaluate)`,
        key,
      },
    };
  }
  // The last evaluation that ran wrote a known time to the native model.
  if (wrote) unreliable.delete(r.owned);
  if (error !== undefined) {
    if (error instanceof MotionError || error instanceof BudgetError)
      return {
        ok: false,
        failure: {
          phase: "motion",
          code: error.code,
          message: error.message,
          key,
        },
      };
    if (error instanceof ProjectContextError)
      return contextFailure(error, "motion.failed", "motion", key);
    return {
      ok: false,
      failure: {
        phase: "motion",
        code: "motion.evaluation-failed",
        message: `evaluation failed: ${errorMessage(error)}; the previous state at time ${prior} was restored`,
        key,
      },
    };
  }
  return { ok: true, scenes };
}

function animatedRecord(
  key: string,
):
  | { ok: true; r: Record_ & { session: MotionSession } }
  | { ok: false; failure: Failure } {
  const r = record(key);
  if (!r)
    return fail(
      "lifecycle",
      "lifecycle.unknown-key",
      `no open generated project for '${key}'`,
      { key },
    );
  if (!r.session)
    return fail(
      "motion",
      "motion.not-animated",
      `'${key}' is not an animated project (it is a static rest/pose/inspection realization); realize an asset with an animation, or a composition without staticInspection`,
      { key },
    );
  return { ok: true, r: r as Record_ & { session: MotionSession } };
}

function checkTimes(
  r: Record_ & { session: MotionSession },
  key: string,
  times: readonly unknown[],
): { ok: true; times: number[] } | { ok: false; failure: Failure } {
  const domain = r.owned.plan.motion.domain;
  if (!Array.isArray(times) || times.length === 0)
    return fail(
      "motion",
      "motion.bad-request",
      "times must be a non-empty list of seconds",
      { key },
    );
  for (const t of times) {
    const problem = domain ? timeProblem(domain, t) : "no time axis";
    if (problem) return fail("motion", "motion.time-invalid", problem, { key });
  }
  return { ok: true, times: [...times] as number[] };
}

export interface EvaluateRequest {
  readonly key: string;
  /** Exact times in seconds, evaluated in the order given. */
  readonly times: readonly number[];
  /** Also list event occurrences in this closed interval of seconds. */
  readonly events?: { readonly from: number; readonly to: number };
  /**
   * Inspection: add the rig description of the selected instances (bones, rest frames, part
   * bindings, anchors, IK chains) and, per sample, the evaluated world frame of the selected joints.
   */
  readonly inspect?: {
    readonly instances?: readonly string[];
    readonly joints?: "all" | readonly string[];
  };
}

interface Inspection {
  readonly instances?: ReadonlySet<string>;
  readonly joints?: ReadonlySet<string> | "all";
}

/** Static rig facts of one instance, in the asset's own rest space (meters). */
export interface RigInspection {
  readonly instance: string;
  readonly asset: string;
  readonly rig: string;
  readonly bones: readonly {
    readonly name: string;
    readonly parent: string | null;
    /** Rest world position and unit quaternion in asset space. */
    readonly position: readonly number[];
    readonly rotation: readonly number[];
    /** Rest offset from the parent joint, meters. */
    readonly length: number;
  }[];
  readonly anchors: readonly {
    readonly name: string;
    readonly bone: string;
    readonly position: readonly number[];
  }[];
  readonly chains: readonly {
    readonly name: string;
    readonly bones: readonly string[];
    readonly segmentLengths: readonly number[];
    readonly reach: number;
    readonly pole: readonly number[];
  }[];
  readonly parts: readonly { readonly name: string; readonly bone: string }[];
}

function rigInspection(inst: PlanInstance): RigInspection {
  const frames = restFrames(inst);
  return {
    instance: inst.name,
    asset: inst.asset,
    rig: inst.rig,
    bones: inst.bones.map((b) => {
      const f = frames.get(b.name) as Frame;
      return {
        name: b.name,
        parent: b.parent,
        position: f.t,
        rotation: matQuat(f.r),
        length: b.parent ? Math.hypot(...b.rest.position) : 0,
      };
    }),
    anchors: inst.anchors.map((a) => ({
      name: a.name,
      bone: a.bone,
      position: apply(
        frames.get(a.bone) as Frame,
        a.position,
      ) as readonly number[],
    })),
    chains: inst.chains.map((c) => ({
      name: c.name,
      bones: c.bones,
      segmentLengths: c.segmentLengths,
      reach: c.reach,
      pole: c.pole,
    })),
    parts: inst.parts.map((x) => ({ name: x.name, bone: x.bone })),
  };
}

export type EvaluateResult = Outcome<{
  readonly key: string;
  readonly motion: MotionState;
  /** One entry per requested time, in request order. */
  readonly samples: readonly SampledScene[];
  /** Present when `inspect` was requested. */
  readonly rigs?: readonly RigInspection[];
  readonly events?: {
    readonly from: number;
    readonly to: number;
    readonly occurrences: ReturnType<typeof eventsFor>;
  };
}>;

/**
 * Observational sampling: evaluate exact times of an owned animated project and report the
 * scene (roots, anchors, clip clocks, IK and constraint outcomes) without changing the editor:
 * the evaluated time, selection, camera and saved state are as before.
 */
export function evaluate(req: EvaluateRequest): Promise<EvaluateResult> {
  return exclusive(() => evaluateNow(req));
}

function evaluateNow(req: EvaluateRequest): EvaluateResult {
  const a = animatedRecord(req.key);
  if (!a.ok) return a;
  const { r } = a;
  const checked = checkTimes(r, req.key, req.times);
  if (!checked.ok) return checked;
  let range: { from: number; to: number } | undefined;
  if (req.events) {
    const { from, to } = req.events;
    const domain = r.owned.plan.motion.domain;
    const bad = [from, to]
      .map((v) => (domain ? timeProblem(domain, v) : null))
      .find(Boolean);
    if (bad)
      return fail("motion", "motion.time-invalid", `events interval: ${bad}`, {
        key: req.key,
      });
    if (from > to)
      return fail(
        "motion",
        "motion.time-invalid",
        `events interval is reversed (from ${from} > to ${to})`,
        { key: req.key },
      );
    range = { from, to };
  }
  // Events are pure: enumerate (and validate the range) before any native state is touched. The
  // response budget is shared: the events take their (estimated, then actual) bytes first.
  const budget = new LengthBudget(budgets.response);
  let events: ReturnType<typeof eventsFor> | undefined;
  if (range) {
    try {
      events = eventsFor(
        r.session,
        r.owned.plan,
        range.from,
        range.to,
        budget.limit,
      );
      if (!budget.addJson(events))
        return fail(
          "motion",
          "motion.events-too-many",
          `the ${events.length} event occurrences alone serialize to more than one result document can carry (${budget.limit} characters); request a narrower interval`,
          { key: req.key },
        );
    } catch (e) {
      if (e instanceof MotionRangeError)
        return fail("motion", e.code, e.message, { key: req.key });
      throw e;
    }
  }
  let inspect: Inspection | undefined;
  let rigs: RigInspection[] | undefined;
  if (req.inspect) {
    const instances = r.owned.plan.instances;
    const wanted = req.inspect.instances;
    const missing = (wanted ?? []).filter(
      (n) => !instances.some((i) => i.name === n),
    );
    const selected = instances.filter(
      (i) => !wanted || wanted.includes(i.name),
    );
    const joints = req.inspect.joints;
    const unknown = Array.isArray(joints)
      ? joints.filter(
          (n) => !selected.some((i) => i.bones.some((b) => b.name === n)),
        )
      : [];
    if (missing.length > 0 || unknown.length > 0)
      return fail(
        "motion",
        "motion.unknown-selection",
        missing.length > 0
          ? `unknown instance(s) ${missing.join(", ")}; available: ${instances.map((i) => i.name).join(", ")}`
          : `unknown joint(s) ${unknown.join(", ")}; available: ${[...new Set(selected.flatMap((i) => i.bones.map((b) => b.name)))].join(", ")}`,
        { key: req.key },
      );
    inspect = {
      ...(wanted ? { instances: new Set(wanted) } : {}),
      ...(joints ? { joints: joints === "all" ? "all" : new Set(joints) } : {}),
    };
    rigs = selected.map(rigInspection);
    if (!budget.addJson(rigs))
      return fail(
        "motion",
        "motion.response-too-large",
        "the rig description alone exceeds one result document; select fewer instances",
        { key: req.key },
      );
  }
  const sampling = sampleSection(
    r,
    req.key,
    checked.times,
    true,
    undefined,
    budget,
    inspect,
  );
  if (!sampling.ok) return sampling;
  const result = {
    ok: true as const,
    key: req.key,
    motion: motionState(r.owned, r.session),
    samples: sampling.scenes,
    ...(rigs ? { rigs } : {}),
    ...(range && events ? { events: { ...range, occurrences: events } } : {}),
  };
  // Final verification of the accumulated total against the real serialized bytes.
  const total = JSON.stringify(result).length;
  if (total > EDITOR_MAX_STRING_LENGTH)
    return fail(
      "motion",
      "motion.response-too-large",
      `the serialized result is ${total} characters, more than one result document can carry (${EDITOR_MAX_STRING_LENGTH}); split the request`,
      { key: req.key },
    );
  return result;
}

export interface SetTimeRequest {
  readonly key: string;
  readonly time: number;
}

export type SetTimeResult = Outcome<{
  readonly key: string;
  readonly motion: MotionState;
  readonly sample: SampledScene;
}>;

/**
 * Deliberate editor mutation: put an owned animated project at an exact time (the playhead).
 * Stops active interactive playback. A failed evaluation restores the previous time.
 */
export function setTime(req: SetTimeRequest): Promise<SetTimeResult> {
  return exclusive(() => seekNow(req.key, req.time, { stopPlayback: true }));
}

/** Lane-internal seek (also used by interactive playback ticks, which keep playing). */
export function seekNow(
  key: string,
  time: number,
  options: { stopPlayback: boolean },
): SetTimeResult {
  const a = animatedRecord(key);
  if (!a.ok) return a;
  const { r } = a;
  const checked = checkTimes(r, key, [time]);
  if (!checked.ok) return checked;
  if (options.stopPlayback)
    playbackHooks.stop(key, "the time was set explicitly");
  const sampling = sampleSection(r, key, checked.times, false);
  if (!sampling.ok) return sampling;
  return {
    ok: true,
    key,
    motion: motionState(r.owned, r.session),
    sample: sampling.scenes[0] as SampledScene,
  };
}

/**
 * Whether a destination exists. `Blockbench.read` only calls back on success and logs the failure,
 * so a missing callback alone cannot tell "absent" from "unreadable". The logged error code is
 * captured for the duration of the call: ENOENT is absence, anything else is reported.
 */
function destinationState(path: string): "exists" | "absent" | string {
  let found = false;
  let code: string | undefined;
  let detail = "";
  const original = console.error;
  console.error = (...args: unknown[]) => {
    const err = args[0] as { code?: string; message?: string } | undefined;
    if (err && typeof err === "object" && err.code) {
      code = err.code;
      detail = err.message ?? "";
    }
  };
  try {
    hostApi().Blockbench.read([path], { errorbox: false }, () => {
      found = true;
    });
  } finally {
    console.error = original;
  }
  if (found) return "exists";
  if (code === "ENOENT") return "absent";
  return `cannot establish whether '${path}' exists (${code ?? "no error information"}${detail ? `: ${detail}` : ""})`;
}

export interface SaveRequest {
  readonly key: string;
  /** Absolute destination chosen by the caller. */
  readonly path: string;
  /** Explicit authorization to replace an existing file. */
  readonly overwrite?: boolean;
}

/**
 * Save an owned project with Blockbench's native project codec. Texture bitmaps are embedded
 * explicitly (not left to the global embed-textures setting). Success is reported only after the
 * write completed.
 */
export function save(
  req: SaveRequest,
): Promise<Outcome<{ readonly path: string; readonly bytes: number }>> {
  return exclusive(() => {
    const r = record(req.key);
    if (!r)
      return fail(
        "lifecycle",
        "lifecycle.unknown-key",
        `no open generated project for '${req.key}'`,
        { key: req.key },
      );
    if (!/\.bbmodel$/i.test(req.path))
      return fail(
        "persistence",
        "persistence.extension",
        `native project files use the .bbmodel extension: '${req.path}'`,
        { key: req.key },
      );
    const state = destinationState(req.path);
    if (state === "exists" && !req.overwrite)
      return fail(
        "persistence",
        "persistence.exists",
        `'${req.path}' exists; pass overwrite to replace it`,
        { key: req.key },
      );
    if (state !== "exists" && state !== "absent")
      return fail("persistence", "persistence.destination-unknown", state, {
        key: req.key,
      });
    try {
      return inProject(r.owned.project, `saving '${req.key}'`, () => {
        const H = hostApi();
        const content = H.Codecs.project.compile({ bitmaps: true });
        let written = false;
        H.Blockbench.writeFile(req.path, { content }, () => {
          written = true;
        });
        if (!written)
          return fail(
            "persistence",
            "persistence.write-failed",
            `Blockbench did not confirm writing '${req.path}'`,
            { key: req.key },
          );
        r.owned.project.save_path = req.path;
        r.owned.project.saved = true;
        return { ok: true as const, path: req.path, bytes: content.length };
      });
    } catch (e) {
      return contextFailure(
        e,
        "persistence.write-failed",
        "persistence",
        req.key,
      );
    }
  });
}

const samePath = (a: string, b: string): boolean =>
  a.replace(/\\/g, "/").toLowerCase() === b.replace(/\\/g, "/").toLowerCase();

/**
 * Open a native .bbmodel for inspection. The result is an ordinary open project, not an owned
 * target. Success means the selected project is the one this file produced (or the already open
 * project that was loaded from it); unusable content is reported and leaves no stray project.
 */
export function open(path: string): Promise<
  Outcome<{
    readonly projectUuid: string;
    readonly name: string;
    readonly alreadyOpen: boolean;
  }>
> {
  return exclusive(async () => {
    const H = hostApi();
    const failure = (message: string, extra: Partial<Failure> = {}) =>
      fail("persistence", "persistence.open-failed", message, extra);
    const prior = H.getProject();
    const known = new Set(H.ModelProject.all.map((p) => p.uuid));
    const state = destinationState(path);
    if (state === "absent") return failure(`'${path}' does not exist`);
    if (state !== "exists") return failure(state);
    let file: { name: string; path: string; content: string } | undefined;
    H.Blockbench.read([path], { errorbox: false }, (files) => {
      file = files[0];
    });
    if (!file) return failure(`could not read '${path}'`);
    // The editor would raise a dialog (and may leave a half-built project) for content that is not
    // a native project, so require the minimum structure first.
    let parsed: { meta?: { model_format?: unknown } } | undefined;
    try {
      parsed = JSON.parse(String(file.content));
    } catch {}
    if (!parsed || typeof parsed !== "object" || !parsed.meta)
      return failure(`'${path}' is not a valid Blockbench project (.bbmodel)`);
    const cleanup = async (): Promise<string[]> => {
      const left: string[] = [];
      for (const p of H.ModelProject.all.filter((x) => !known.has(x.uuid)))
        if (await closeProject(p)) left.push(p.uuid);
      restoreSelection(prior);
      return left;
    };
    try {
      H.loadModelFile(file);
    } catch (e) {
      const left = await cleanup();
      return failure(`could not open '${path}': ${errorMessage(e)}`, {
        ...(left.length ? { leftoverProjects: left } : {}),
      });
    }
    const project = H.getProject();
    const matches =
      project !== null &&
      samePath(project.save_path ?? "", path) &&
      isOpen(project);
    if (!project || !matches) {
      const left = await cleanup();
      return failure(
        `Blockbench did not open '${path}' as a project (the content was rejected)`,
        left.length ? { leftoverProjects: left } : {},
      );
    }
    return {
      ok: true as const,
      projectUuid: project.uuid,
      name: project.name,
      alreadyOpen: known.has(project.uuid),
    };
  });
}

/** Close an owned generated project (explicit; the plugin never closes projects on its own). */
export function release(key: string): Promise<Outcome<object>> {
  return exclusive(async () => {
    const r = record(key);
    if (!r)
      return fail(
        "lifecycle",
        "lifecycle.unknown-key",
        `no open generated project for '${key}'`,
        { key },
      );
    playbackHooks.stop(key, "the project was released");
    const problem = await closeProject(r.owned.project);
    if (problem)
      return fail(
        "lifecycle",
        "lifecycle.close-failed",
        `could not release '${key}': ${problem}; it stays open and owned`,
        { key },
      );
    disposeDetail(r.owned.detail);
    registry.delete(key);
    return { ok: true as const };
  });
}

export interface Description {
  readonly summary: Summary;
  /** Source identity -> native uuid, for every native object the realization created. */
  readonly identities: readonly { kind: string; name: string; uuid: string }[];
  readonly collections: readonly {
    name: string;
    children: readonly string[];
  }[];
  readonly textures: readonly {
    material: string;
    uuid: string;
    name: string;
  }[];
}

export function describe(
  key: string,
): Outcome<{ readonly description: Description }> {
  const r = record(key);
  if (!r)
    return fail(
      "lifecycle",
      "lifecycle.unknown-key",
      `no open generated project for '${key}'`,
      { key },
    );
  const ids: { kind: string; name: string; uuid: string }[] = [];
  for (const i of r.owned.instances.values()) {
    ids.push({ kind: "frame", name: i.frame.name, uuid: i.frame.uuid });
    for (const g of i.bones.values())
      ids.push({ kind: "bone", name: g.name, uuid: g.uuid });
    for (const c of i.cubes)
      ids.push({ kind: "cube", name: c.name, uuid: c.uuid });
    for (const l of i.anchors.values())
      ids.push({ kind: "anchor", name: l.name, uuid: l.uuid });
    for (const n of i.poles.values())
      ids.push({ kind: "pole", name: n.name, uuid: n.uuid });
    for (const n of i.controllers.values())
      ids.push({ kind: "controller", name: n.name, uuid: n.uuid });
  }
  const byUuid = new Map(ids.map((x) => [x.uuid, x.name]));
  return {
    ok: true,
    description: {
      summary: summarize(r.owned, r.session),
      identities: ids,
      collections: [...r.owned.collections.values()].map((c) => ({
        name: c.name,
        children: c.children.map((u) => byUuid.get(u) ?? u),
      })),
      textures: [...r.owned.textures.entries()].map(([material, t]) => ({
        material,
        uuid: t.uuid,
        name: t.name,
      })),
    },
  };
}

export function ownedKeys(): string[] {
  return [...registry.keys()].filter((k) => record(k));
}

/** Forget every association (plugin unload). Open projects are never closed or modified. */
export function clearOwnership(): void {
  for (const r of registry.values()) disposeDetail(r.owned.detail);
  registry.clear();
}

export const detailLiveCount = (): number => liveDetailCount();

/** Test seam: stored size and upload counters of an owner's appearance (null without appearance). */
export function detailInfo(
  key: string,
): (DetailState["stats"] & { gpuTextures: number; disposed: boolean }) | null {
  const d = registry.get(key)?.owned.detail;
  if (!d) return null;
  return { ...d.stats, gpuTextures: d.gpu.size * 2, disposed: d.disposed };
}

// ---- validate / list_projects --------------------------------------------------------------------

export interface DeclarationInfo {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly document: string;
  /** Production profiles: what a preview request can select. */
  readonly profile?: {
    readonly views: readonly { name: string; azimuth: number }[];
    readonly orientations: readonly {
      name: string;
      rotationDegrees: readonly number[];
    }[];
    readonly elevation: number;
    readonly pixelsPerUnit: number;
    readonly lightingSpace: string;
    readonly ambient: number;
    readonly channels: readonly string[];
  };
}

/**
 * Compile a declaration bundle with the same compiler realization uses. Creates, selects and changes
 * no native project; the result is diagnostics plus the declarations that can be targeted.
 */
export function validate(req: { readonly bundle: unknown }): Outcome<{
  readonly documents: readonly string[];
  readonly declarations: readonly DeclarationInfo[];
  readonly warnings: readonly Diagnostic[];
}> {
  let compiled: CompileResult;
  try {
    compiled = compileBundle(req.bundle);
  } catch (e) {
    return fail(
      "source",
      "source.exception",
      `compiler failure: ${errorMessage(e)}`,
    );
  }
  if (!compiled.ok) {
    const errors = compiled.diagnostics.filter((d) => d.severity === "error");
    return fail(
      "source",
      "source.invalid",
      `source has ${errors.length} error(s): ${compiled.diagnostics.map(formatDiagnostic).join("; ")}`,
      { diagnostics: compiled.diagnostics },
    );
  }
  const declarations = compiled.model.declarations.map(
    (d): DeclarationInfo => ({
      id: d.id,
      kind: d.kind,
      name: d.name,
      document: d.document,
      ...(d.kind === "production"
        ? {
            profile: {
              views: d.views.map((v) => ({ name: v.name, azimuth: v.azimuth })),
              orientations: d.orientations.map((o) => ({
                name: o.name,
                rotationDegrees: o.rotationDegrees,
              })),
              elevation: d.elevation,
              pixelsPerUnit: d.pixelsPerUnit,
              lightingSpace: d.lightingSpace,
              ambient: d.ambient,
              channels: d.channels,
            },
          }
        : {}),
    }),
  );
  return {
    ok: true,
    documents: compiled.model.documents,
    declarations,
    warnings: compiled.diagnostics,
  };
}

export interface ProjectInfo {
  readonly uuid: string;
  readonly name: string;
  readonly selected: boolean;
  /** Ownership key when this is a generated project of this plugin. */
  readonly key: string | null;
  readonly target: { readonly kind: string; readonly id: string } | null;
  readonly pose: string | null;
  readonly animation: string | null;
  /** Time-based state of a generated project (null for projects this plugin did not generate). */
  readonly motion: MotionState | null;
  readonly saved: boolean;
  readonly savePath: string;
}

/** Every open native project; generated ones carry their ownership key and target. */
export function listProjects(): {
  readonly ownedKeys: readonly string[];
  readonly projects: readonly ProjectInfo[];
} {
  const H = hostApi();
  const selected = H.getProject()?.uuid;
  const byUuid = new Map<string, [string, Record_]>();
  for (const k of ownedKeys()) {
    const r = registry.get(k);
    if (r) byUuid.set(r.owned.project.uuid, [k, r]);
  }
  return {
    ownedKeys: ownedKeys(),
    projects: H.ModelProject.all.map((p): ProjectInfo => {
      const own = byUuid.get(p.uuid);
      return {
        uuid: p.uuid,
        name: p.name,
        selected: p.uuid === selected,
        key: own?.[0] ?? null,
        target: own
          ? {
              kind: own[1].owned.plan.target.kind,
              id: own[1].owned.plan.target.id,
            }
          : null,
        pose: own?.[1].owned.plan.target.pose ?? null,
        animation: own?.[1].owned.plan.target.animation ?? null,
        motion: own ? motionState(own[1].owned, own[1].session) : null,
        saved: p.saved,
        savePath: p.save_path,
      };
    }),
  };
}

// ---- preview ----------------------------------------------------------------------------------------

export interface PreviewRequest {
  /** Ownership key of a generated project (the realize summary's `key`). */
  readonly key: string;
  /** `profile` renders the resolved production profile's views; `orientation` the standard rest-pose four views. */
  readonly mode?: "profile" | "orientation";
  /** Production declaration (qualified id, or a name unique in the compiled workspace). Required for `profile`. */
  readonly profile?: string;
  /** Subset of view names; the result keeps the declaration (or orientation) order. */
  readonly views?: readonly string[];
  /** Profile mode: subset of orientation sample names (default all); declaration order is kept. */
  readonly orientations?: readonly string[];
  /** Orientation only: pixels per physical unit (default 64). Profile previews always use the profile's scale. */
  readonly pixelsPerUnit?: number;
  /** Integer transparent padding on every side of every view (default 0). */
  readonly padding?: number;
  /** Compose a labeled contact sheet (default: when more than one view is rendered). */
  readonly sheet?: boolean;
  /** Integer nearest-neighbor enlargement of the contact sheet (default 1). */
  readonly sheetScale?: number;
  /** Return each view's own PNG (default true). */
  readonly includeViews?: boolean;
  /**
   * Animated projects: render exactly this time (seconds) instead of the editor's current state.
   * Nonmutating: the editor is left at the time it was at.
   */
  readonly time?: number;
  /** Animated projects: render these exact times in the order given (a temporal contact sheet). */
  readonly times?: readonly number[];
  /**
   * Animated projects, profile mode: play the interval `[from, to]` (default the whole duration)
   * at `fps` (default the profile's) as one registered APNG per view. A standalone looping clip
   * loops by default; `loop` overrides.
   */
  readonly animate?: {
    readonly from?: number;
    readonly to?: number;
    readonly fps?: number;
    readonly loop?: boolean;
  };
}

export interface PreviewView {
  /** Index of the requested time in `times` (0 for a single state). */
  readonly timeIndex: number;
  /** Evaluated time in seconds; null for a static project. */
  readonly time: number | null;
  /** The profile's orientation sample this image shows. */
  readonly orientationIndex: number;
  readonly orientation: string;
  /** Direction (view) index and name. */
  readonly index: number;
  readonly name: string;
  readonly azimuth: number;
  readonly elevation: number;
  readonly pixelsPerUnit: number;
  readonly width: number;
  readonly height: number;
  /** Integer top-left of the image relative to the projected origin. */
  readonly offset: readonly [number, number];
  readonly coveredPixels: number;
  /** Base64 PNG (RGBA8, straight alpha); absent when views were not requested. */
  readonly png?: string;
  /** The same PNG as a file of the caller's operation directory, instead of `png`. */
  readonly pngFile?: string;
}

export interface PreviewData {
  readonly key: string;
  readonly target: { readonly kind: string; readonly id: string };
  readonly mode: "profile" | "orientation";
  /** Named static pose that was rendered, or null for rest. */
  readonly pose: string | null;
  /** The rendered state is the rest pose of a standalone asset. */
  readonly rest: boolean;
  readonly staticInspection: boolean;
  readonly motion: {
    readonly evaluated: boolean;
    readonly clips: number;
    readonly constraints: number;
    readonly mode?: "clip" | "composition";
    readonly animation?: string | null;
  };
  /** Animated projects: the times rendered, in order (view entries and sheet cells are time-major). */
  readonly times?: readonly number[];
  /** Animated projects: the evaluated scene of each rendered time (roots, anchors, clocks, IK). */
  readonly samples?: readonly (SampledScene & { readonly timeIndex: number })[];
  readonly colorOnly: true;
  readonly profile?: {
    readonly id: string;
    readonly elevation: number;
    readonly pixelsPerUnit: number;
    readonly ambient: number;
    readonly lightingSpace: string;
    readonly lights: readonly {
      direction: readonly number[];
      intensity: number;
    }[];
    readonly channels: readonly string[];
    /** Every view name the profile declares, selected or not. */
    readonly views: readonly string[];
    readonly orientations: readonly {
      readonly index: number;
      readonly name: string;
      readonly rotationDegrees: readonly number[];
    }[];
  };
  readonly origin: readonly [number, number, number];
  readonly hostScale: number;
  readonly views: readonly PreviewView[];
  readonly sheet?: {
    readonly png?: string;
    readonly pngFile?: string;
    readonly width: number;
    readonly height: number;
    readonly sheetScale: number;
    readonly columns: number;
    readonly cells: readonly {
      readonly timeIndex: number;
      readonly orientationIndex: number;
      readonly view: number;
      readonly label: string;
      readonly cell: { x: number; y: number; width: number; height: number };
      readonly image: { x: number; y: number; width: number; height: number };
      readonly origin: readonly [number, number];
    }[];
  };
  readonly warnings: readonly RealizeDiagnostic[];
  /** Animated preview requests: one registered APNG per selected orientation and view (no per-view PNGs). */
  readonly animations?: readonly {
    readonly orientationIndex: number;
    readonly orientation: string;
    readonly index: number;
    readonly name: string;
    readonly azimuth: number;
    readonly elevation: number;
    readonly pixelsPerUnit: number;
    /** Canvas shared by every frame: the union of the frame crops; `offset` is its top-left. */
    readonly width: number;
    readonly height: number;
    readonly offset: readonly [number, number];
    readonly timing: AnimationTiming;
    /** Base64 APNG (RGBA8, straight alpha). */
    readonly apng?: string;
    /** The same APNG as a file of the caller's operation directory, instead of `apng`. */
    readonly apngFile?: string;
  }[];
}

export type PreviewResult = Outcome<{ readonly preview: PreviewData }>;

/**
 * Render an owned generated project offscreen. The whole operation is one synchronous native
 * section inside the exclusive operation lane: nothing else changes the project while views are
 * evaluated, rendered and encoded. The editor viewport, selection and the project's saved state
 * are not touched; an orientation preview of a posed asset re-lays the project out at rest and
 * always puts the previous pose back (even on failure).
 */
/** One orientation sample of a preview. */
interface OrientationSpec {
  readonly index: number;
  readonly name: string;
  readonly matrix: Mat3;
}
const UNTURNED: OrientationSpec = {
  index: 0,
  name: "identity",
  matrix: IDENTITY,
};

export function preview(
  req: PreviewRequest,
  /** Deliver encoded images as binary files instead of base64 strings in the result. */
  emit?: EmitFile,
): Promise<PreviewResult> {
  return exclusive(() => previewNow(req, emit));
}

function previewNow(req: PreviewRequest, emit?: EmitFile): PreviewResult {
  const r = record(req.key);
  if (!r)
    return fail(
      "lifecycle",
      "lifecycle.unknown-key",
      `no open generated project for '${req.key}'`,
      { key: req.key },
    );
  const bad = (code: string, message: string) =>
    fail("preview", code, message, { key: req.key });
  const mode = req.mode ?? "profile";
  if (mode !== "profile" && mode !== "orientation")
    return bad("preview.bad-request", `unknown preview mode '${String(mode)}'`);
  const padding = req.padding ?? 0;
  if (!Number.isInteger(padding) || padding < 0)
    return bad("preview.bad-request", "padding must be a non-negative integer");
  const sheetScale = req.sheetScale ?? 1;
  if (!Number.isInteger(sheetScale) || sheetScale < 1)
    return bad("preview.bad-request", "sheetScale must be a positive integer");

  let all: readonly ViewSpec[];
  // the standard orientation preview is the single unrotated sample
  let turns: readonly OrientationSpec[] = [UNTURNED];
  let elevation: number;
  let ppu: number;
  let lighting: Lighting;
  let profileInfo: PreviewData["profile"];
  const warnings: RealizeDiagnostic[] = [];
  if (mode === "profile") {
    if (!req.profile)
      return bad(
        "preview.bad-request",
        "profile mode needs a production profile (qualified id or unique name)",
      );
    if (req.pixelsPerUnit !== undefined)
      return bad(
        "preview.bad-request",
        "pixelsPerUnit applies to orientation previews only; a profile preview uses the profile's scale (author another profile for another scale)",
      );
    const id = resolveDeclarationId(r.model, "production", req.profile);
    if (!id.ok)
      return fail(
        "target",
        id.diagnostic.code.replace("realize.", "preview."),
        id.diagnostic.message,
        { key: req.key, diagnostics: [id.diagnostic] },
      );
    const prod = r.model.find("production", id.id);
    if (!prod)
      return bad("preview.unknown-profile", `no production '${req.profile}'`);
    if (!prod.visual)
      return bad(
        "preview.no-visual-output",
        `profile '${prod.id}' declares no views: it produces only spatial outputs, so there is nothing to preview (use produce)`,
      );
    all = prod.views.map((v) => ({
      index: v.index,
      name: v.name,
      azimuth: v.azimuth,
    }));
    turns = prod.orientations;
    elevation = prod.elevation;
    ppu = prod.pixelsPerUnit;
    lighting = lightingOf(prod);
    profileInfo = {
      id: prod.id,
      elevation: prod.elevation,
      pixelsPerUnit: prod.pixelsPerUnit,
      ambient: prod.ambient,
      lightingSpace: prod.lightingSpace,
      lights: prod.lights.map((l) => ({
        direction: l.unitDirection,
        intensity: l.intensity,
      })),
      channels: prod.channels,
      views: prod.views.map((v) => v.name),
      orientations: prod.orientations.map((o) => ({
        index: o.index,
        name: o.name,
        rotationDegrees: o.rotationDegrees,
      })),
    };
    if (prod.depthCompatible)
      warnings.push({
        severity: "warning",
        code: "preview.color-only",
        message: `profile '${prod.id}' requests color+depth: this is a combined color preview only. Depth range [${prod.depthRange.min}, ${prod.depthRange.max}], fps ${prod.fps} and channels apply to the produce operation (independent partitions with matching depth PNGs) and are not rendered here`,
        target: req.key,
      });
  } else {
    if (req.profile)
      return bad(
        "preview.bad-request",
        "orientation previews are independent of production profiles; omit profile",
      );
    ppu = req.pixelsPerUnit ?? ORIENTATION_DEFAULT_PPU;
    if (!(Number.isFinite(ppu) && ppu > 0))
      return bad("preview.bad-request", "pixelsPerUnit must be positive");
    all = ORIENTATION_VIEWS;
    elevation = ORIENTATION_ELEVATION;
    lighting = FLAT_LIGHTING;
    if (r.owned.plan.target.kind !== "asset")
      return bad(
        "preview.orientation-requires-asset",
        "the standard orientation preview is the rest pose of a standalone asset; this project realizes a composition (use a profile preview for compositions)",
      );
  }

  let selected = all;
  if (req.views) {
    const unknown = req.views.filter((n) => !all.some((v) => v.name === n));
    if (unknown.length > 0)
      return bad(
        "preview.unknown-view",
        `unknown view(s) ${unknown.map((n) => `'${n}'`).join(", ")}; available: ${all.map((v) => v.name).join(", ")}`,
      );
    if (req.views.length === 0)
      return bad("preview.bad-request", "views must not be empty");
    selected = all.filter((v) => req.views?.includes(v.name));
  }

  let turned = turns;
  if (req.orientations) {
    if (mode === "orientation")
      return bad(
        "preview.bad-request",
        "the standard orientation preview is the unrotated rest pose; select orientation samples with a profile preview",
      );
    const unknown = req.orientations.filter(
      (n) => !turns.some((t) => t.name === n),
    );
    if (unknown.length > 0)
      return bad(
        "preview.unknown-orientation",
        `unknown orientation(s) ${unknown.map((n) => `'${n}'`).join(", ")}; available: ${turns.map((t) => t.name).join(", ")}`,
      );
    if (req.orientations.length === 0)
      return bad("preview.bad-request", "orientations must not be empty");
    turned = turns.filter((t) => req.orientations?.includes(t.name));
  }

  const pairs = turned.length * selected.length;
  if (
    (req.includeViews ?? true) === false &&
    !(req.sheet ?? pairs * (req.times?.length ?? 1) > 1)
  )
    return bad(
      "preview.no-output",
      "this request would return no image: includeViews is false and no contact sheet is produced (a single view has no sheet unless sheet is true). Enable includeViews or request a sheet",
    );

  const session = r.session;
  let timing: AnimationTiming | undefined;
  if (req.animate) {
    if (!session)
      return bad(
        "preview.not-animated",
        `'${req.key}' is not an animated project, so it has nothing to play; realize an asset with an animation, or a composition with motion`,
      );
    if (mode !== "profile")
      return bad("preview.bad-request", "animated previews use a profile");
    if (
      req.time !== undefined ||
      req.times !== undefined ||
      req.sheet !== undefined ||
      req.includeViews !== undefined
    )
      return bad(
        "preview.bad-request",
        "an animated preview takes its times from 'animate' and returns no stills or sheet",
      );
    const motion = r.owned.plan.motion;
    const from = req.animate.from ?? 0;
    const to = req.animate.to ?? motion.duration;
    if (!(to <= motion.duration && from >= 0 && from < to))
      return bad(
        "preview.time-invalid",
        `animation interval [${from}, ${to}] must lie within [0, ${motion.duration}] and be non-empty`,
      );
    const prod = r.model.find("production", profileInfo?.id as string);
    // a standalone looping clip loops by default; a composition only when asked to
    const loop =
      req.animate.loop ??
      (motion.mode === "clip" && motion.clips[0]?.loop === true);
    const fps = req.animate.fps ?? (prod?.fps as number);
    try {
      // every frame's timing and sample travel in the response: refuse before building them
      const count = animationFrameCount(from, to, fps, loop);
      if (count * MIN_FRAME_CHARS > budgets.response)
        return bad(
          "preview.response-too-large",
          `${count} animation frames cannot be described in one result document (${budgets.response} characters); animate a shorter interval or lower fps`,
        );
      timing = animationTiming(from, to, fps, loop);
    } catch (e) {
      return bad("preview.bad-request", errorMessage(e));
    }
  }
  const reason = unreliable.get(r.owned);
  if (
    reason &&
    !(session && req.times !== undefined) &&
    !(session && req.time !== undefined) &&
    !timing
  )
    return bad(
      "preview.state-unreliable",
      `the native model of '${req.key}' is not a reliable evaluated state (${reason}); evaluate or set a time (or pose) first, or request explicit time/times`,
    );
  const timeList: readonly number[] | undefined = timing
    ? timing.frames.map((f) => f.time)
    : (req.times ?? (req.time !== undefined ? [req.time] : undefined));
  if (req.times !== undefined && req.time !== undefined)
    return bad("preview.bad-request", "give either time or times, not both");
  if (timeList) {
    if (!session)
      return bad(
        "preview.not-animated",
        `'${req.key}' is not an animated project (static rest/pose/inspection), so it has no times to render; omit time/times, or realize an asset with an animation or a composition without staticInspection`,
      );
    if (mode === "orientation")
      return bad(
        "preview.bad-request",
        "the standard orientation preview is the canonical rest pose of a standalone asset and takes no time; use a profile preview with time/times",
      );
    if (timeList.length === 0)
      return bad("preview.bad-request", "times must list at least one time");
    const domain = r.owned.plan.motion.domain;
    for (const t of timeList) {
      const problem = domain ? timeProblem(domain, t) : "no time axis";
      if (problem) return bad("preview.time-invalid", problem);
    }
    if (new Set(timeList).size !== timeList.length)
      return bad(
        "preview.duplicate-time",
        "times must be distinct (each requested time is one image identity)",
      );
  }

  const plan0 = r.owned.plan;
  // The orientation preview of a posed/animated project is the canonical rest pose.
  const needRest =
    mode === "orientation" && (plan0.target.pose !== null || session !== null);
  const kind = plan0.target.kind;
  const renderState = {
    pose: plan0.target.pose,
    rest: kind === "asset" && plan0.target.pose === null && session === null,
  };
  let restPlan: RealizationPlan | undefined;
  if (needRest) {
    const planned = planRealization(
      r.model,
      { kind: "asset", id: plan0.target.id },
      r.options,
    );
    if (!planned.ok)
      return fail(
        "realize",
        planned.diagnostics[0]?.code ?? "realize.failed",
        planned.diagnostics.map((d) => d.message).join("; "),
        { key: req.key, diagnostics: planned.diagnostics },
      );
    restPlan = planned.plan;
    renderState.pose = null;
    renderState.rest = true;
  }
  if (mode === "orientation") renderState.rest = true;

  interface Rendered {
    turn: OrientationSpec;
    job: ViewSpec;
    view: ReturnType<typeof renderView>;
    timeIndex: number;
    time: number | null;
  }
  let rendered: Rendered[];
  const samples: (SampledScene & { timeIndex: number })[] = [];
  const respBudget = new LengthBudget(budgets.response);
  const priorTime = session?.time ?? null;
  const restoreViewports = captureViewports();
  try {
    // Native mesh geometry exists only for the selected project, so the owned project is selected for
    // the duration of this synchronous section and the previous selection is given back afterwards
    // (the same context rule every other native operation follows).
    rendered = inProject(r.owned.project, `rendering '${req.key}'`, () => {
      const out: Rendered[] = [];
      let renderError: unknown;
      const renderAll = (timeIndex: number, time: number | null): void => {
        const scene = gatherScene(r.owned);
        if (scene.length === 0)
          throw new PreviewError(
            "preview.no-geometry",
            "the realized project contains no cuboids to render",
          );
        for (const turn of turned)
          for (const job of selected) {
            const view = renderView(
              r.owned,
              scene,
              { azimuth: job.azimuth, elevation },
              ppu,
              lighting,
              padding,
              budgets.image,
              undefined,
              turn.matrix,
            );
            out.push({ turn, job, timeIndex, time, view });
          }
      };
      try {
        // The temporary rest/time transitions are part of the protected section: they can fail
        // after mutating native state, and the restoration below must then still run.
        if (restPlan) repose(r.owned, restPlan);
        if (timeList && session) {
          timeList.forEach((t, timeIndex) => {
            const ev = evaluateAt(r.owned, session, t);
            const sample = readSample(r.owned, session, ev);
            const kept = {
              ...sample,
              warnings: sampleWarnings(sample),
              timeIndex,
            };
            if (!respBudget.addJson(kept))
              throw overBudget(
                "preview.response-too-large",
                respBudget.used,
                timeIndex + 1,
                timeList.length,
                "times",
              );
            samples.push(kept);
            renderAll(timeIndex, t);
          });
        } else {
          if (session?.last && !restPlan) {
            const sample = readSample(r.owned, session, session.last);
            samples.push({
              ...sample,
              warnings: sampleWarnings(sample),
              timeIndex: 0,
            });
          }
          renderAll(0, session && !restPlan ? session.time : null);
        }
      } catch (e) {
        renderError = e;
      }
      // Always put the previous state back; a failed restoration is surfaced, never swallowed.
      if (restPlan || timeList) {
        try {
          if (session) evaluateAt(r.owned, session, priorTime as number);
          else repose(r.owned, plan0);
        } catch (e) {
          playbackHooks.stop(req.key, "the native state is unreliable");
          unreliable.set(
            r.owned,
            `a preview could not put the previous state back: ${errorMessage(e)}`,
          );
          throw new PreviewError(
            "preview.restore-failed",
            `the previous state of '${req.key}' could not be put back: ${errorMessage(e)}${
              renderError === undefined
                ? ""
                : ` (the preview itself had failed first: ${errorMessage(renderError)})`
            }`,
          );
        }
      }
      if (restPlan || timeList) unreliable.delete(r.owned);
      if (renderError !== undefined) throw renderError;
      return out;
    });
  } catch (e) {
    restoreViewports();
    if (e instanceof PreviewError || e instanceof BudgetError)
      return bad(e.code, e.message);
    if (e instanceof MotionError)
      return fail("motion", e.code, e.message, { key: req.key });
    if (e instanceof ProjectContextError)
      return contextFailure(e, "preview.failed", "preview", req.key);
    return bad("preview.failed", `preview failed: ${errorMessage(e)}`);
  }
  restoreViewports();

  try {
    const includeViews = !timing && (req.includeViews ?? true);
    const timed = session !== null && !restPlan;
    const refuse = (what: string): PreviewResult =>
      bad(
        "preview.response-too-large",
        `the encoded result (${what}) would be larger than one result document can carry (${budgets.response} characters; ${respBudget.used} so far); request fewer views or times per call, a smaller pixels_per_unit, or no per-view images`,
      );
    const still = (image: Parameters<typeof encodePng>[0]) =>
      emit
        ? { pngFile: emit("png", encodePngFile(image)) }
        : { png: encodePng(image) };
    const views: PreviewView[] = [];
    let animations: PreviewData["animations"];
    if (timing) {
      const played = timing;
      const out: NonNullable<PreviewData["animations"]>[number][] = [];
      for (const { turn, job } of turned.flatMap((turn) =>
        selected.map((job) => ({ turn, job })),
      )) {
        const own = rendered.filter(
          (x) => x.turn.index === turn.index && x.job.index === job.index,
        );
        const canvas = registerFrames(
          own.map(({ view }) => ({
            width: view.width,
            height: view.height,
            data: view.rgba,
            offset: view.offset,
          })),
          budgets.image,
        );
        const bytes = encodeApngBytes(
          canvas.width,
          canvas.height,
          canvas.frames.map((data, i) => ({
            data,
            delayNum: (played.frames[i] as AnimationFrameTime).delayNum,
            delayDen: (played.frames[i] as AnimationFrameTime).delayDen,
          })),
          played.loop,
          deflater(),
        );
        const item = {
          orientationIndex: turn.index,
          orientation: turn.name,
          index: job.index,
          name: job.name,
          azimuth: job.azimuth,
          elevation,
          pixelsPerUnit: ppu,
          width: canvas.width,
          height: canvas.height,
          offset: canvas.offset,
          timing: played,
          ...(emit
            ? { apngFile: emit("apng", bytes) }
            : { apng: toBase64(bytes) }),
        };
        if (!respBudget.addJson(item)) return refuse("the animations");
        out.push(item);
      }
      animations = out;
    }
    for (const { turn, job, view, timeIndex, time } of timing ? [] : rendered) {
      const item: PreviewView = {
        timeIndex,
        time,
        orientationIndex: turn.index,
        orientation: turn.name,
        index: job.index,
        name: job.name,
        azimuth: job.azimuth,
        elevation,
        pixelsPerUnit: ppu,
        width: view.width,
        height: view.height,
        offset: view.offset,
        coveredPixels: view.covered,
        ...(includeViews
          ? still({
              width: view.width,
              height: view.height,
              data: view.rgba,
            })
          : {}),
      };
      // Account the view's real bytes (image text + metadata) before encoding the next one.
      if (!respBudget.addJson(item)) return refuse(`${views.length + 1} views`);
      views.push(item);
    }
    const wantSheet = !timing && (req.sheet ?? rendered.length > 1);
    let sheet: PreviewData["sheet"];
    if (wantSheet) {
      const sheetViews: SheetView[] = rendered.map(
        ({ turn, job, view, time }) => ({
          label:
            `${timed && time !== null ? `T=${time} ` : ""}${turns.length > 1 ? `${turn.name} ` : ""}${job.name} ${job.azimuth}`.toUpperCase(),
          image: { width: view.width, height: view.height, data: view.rgba },
          offset: view.offset,
        }),
      );
      // Time-major cells: one row per time and orientation when several views are shown.
      const columns =
        (timeList?.length ?? 1) * turned.length > 1 && selected.length > 1
          ? Math.min(selected.length, 8)
          : undefined;
      const sheetOptions = { sheetScale, ...(columns ? { columns } : {}) };
      // Preflight from the layout alone: the raw sheet and the encoder's copy must fit before the
      // pixel buffer is allocated (dimension arithmetic only, nothing is created).
      const planned = layoutSheet(sheetViews, sheetOptions);
      if (!imageFits(planned.width, planned.height, budgets.image))
        return bad(
          "preview.response-too-large",
          `the contact sheet would be ${planned.width}x${planned.height} pixels, more raw RGBA than the ${budgets.image} bytes one image buffer can hold; request fewer views or times, a smaller sheet_scale or pixels_per_unit`,
        );
      const composed = composeSheet(sheetViews, sheetOptions);
      sheet = {
        ...still(composed.image),
        width: composed.image.width,
        height: composed.image.height,
        sheetScale: composed.layout.sheetScale,
        columns: composed.layout.columns,
        cells: composed.layout.cells.map((c) => ({
          timeIndex: (rendered[c.index] as Rendered).timeIndex,
          orientationIndex: (rendered[c.index] as Rendered).turn.index,
          view: (rendered[c.index] as Rendered).job.index,
          label: c.label,
          cell: c.cell,
          image: c.image,
          origin: c.origin,
        })),
      };
    }
    if (sheet && !respBudget.add((sheet.png?.length ?? 0) + 2048))
      return refuse("the contact sheet");
    const motion = plan0.motion;
    const staticInspection = Boolean(r.options.staticInspection);
    if (
      kind === "composition" &&
      staticInspection &&
      (motion.clips.length > 0 || motion.constraints.length > 0)
    )
      warnings.push({
        severity: "warning",
        code: "preview.motion-unevaluated",
        message: `static inspection: ${motion.clips.length} clip(s) and ${motion.constraints.length} constraint(s) are not evaluated; the image shows the rest/instance poses only, never an animation frame`,
        target: req.key,
      });
    warnings.push(...plan0.warnings);
    for (const s of samples) warnings.push(...s.warnings);
    const result: PreviewResult = {
      ok: true,
      preview: {
        key: req.key,
        target: { kind, id: plan0.target.id },
        mode,
        pose: renderState.pose,
        rest: renderState.rest,
        staticInspection,
        motion: {
          evaluated: motion.evaluated && !restPlan,
          clips: motion.clips.length,
          constraints: motion.constraints.length,
          ...(session && !restPlan
            ? {
                mode: motion.mode === "clip" ? "clip" : "composition",
                animation: plan0.target.animation,
              }
            : {}),
        },
        ...(timed
          ? {
              times: [...new Set(rendered.map((x) => x.timeIndex))].map(
                (i) =>
                  (rendered.find((x) => x.timeIndex === i) as Rendered)
                    .time as number,
              ),
              samples,
            }
          : {}),
        colorOnly: true,
        ...(profileInfo ? { profile: profileInfo } : {}),
        origin: [0, 0, 0],
        hostScale: HOST_SCALE,
        views,
        ...(sheet ? { sheet } : {}),
        ...(animations ? { animations } : {}),
        warnings,
      },
    };
    // Final verification of the accumulated estimate against the real serialized bytes.
    const total = JSON.stringify(result).length;
    if (total > EDITOR_MAX_STRING_LENGTH)
      return bad(
        "preview.response-too-large",
        `the serialized result is ${total} characters, more than one result document can carry (${EDITOR_MAX_STRING_LENGTH}); request fewer views or times per call`,
      );
    return result;
  } catch (e) {
    if (e instanceof PreviewError) return bad(e.code, e.message);
    if (e instanceof CanvasRangeError)
      return bad("preview.canvas-too-large", e.message);
    return bad("preview.failed", `preview failed: ${errorMessage(e)}`);
  }
}

// ---- production -------------------------------------------------------------------------------------

export interface ProduceRequest {
  /** Ownership key of a generated project (the realize summary's `key`): the realized asset/pose/clip or composition. */
  readonly key: string;
  /** Production declaration (qualified id, or a name unique in the compiled workspace). */
  readonly profile: string;
  /** Absolute path of the NEW package directory; its parent must exist and be writable by the plugin. */
  readonly outputDir: string;
  /**
   * Explicit editor action only: may show the native folder-permission prompt. Command-line
   * invocations never set it (a noninteractive call is refused with setup instructions instead).
   */
  readonly interactive?: boolean;
}

export interface ProductionCounts {
  readonly frames: number;
  readonly orientations: number;
  readonly directions: number;
  readonly layers: number;
  readonly instances: number;
  readonly sprites: number;
  readonly emptySprites: number;
  readonly colorFiles: number;
  readonly depthFiles: number;
  readonly identityFiles: number;
  readonly recolorFiles: number;
  /** Nonempty binary map images (ground and sprite space). */
  readonly mapFiles: number;
  /** Spatial times x orientations. */
  readonly spatialSamples: number;
  readonly components: number;
  readonly events: number;
  readonly bytesWritten: number;
}

export type ProduceResult = Outcome<{
  readonly production: {
    readonly key: string;
    readonly outputDir: string;
    readonly manifestPath: string;
    readonly schemaVersion: number;
    readonly sourceId: string;
    readonly profileId: string;
    readonly target: Manifest["target"];
    readonly durationSeconds: number | null;
    readonly loop: boolean;
    readonly channels: readonly string[];
    readonly counts: ProductionCounts;
    readonly elapsedMs: number;
  };
  readonly warnings: readonly RealizeDiagnostic[];
}>;

/**
 * Produce the engine-independent sprite package of an owned, realized target: every authored
 * render partition in every profile view and frame as individual PNG files, then the manifest.
 * One synchronous native section inside the exclusive lane (evaluation, capture and file writes
 * never interleave with another selected-project mutation); the previous evaluated time,
 * selection and camera are put back, also on failure. Failure leaves no manifest and removes
 * what this call created.
 */
export function produce(req: ProduceRequest): Promise<ProduceResult> {
  return exclusive(() => produceNow(req));
}

const MAX_WARNINGS = 50;
/** Largest identity of the lossless 24-bit identity encoding. */
const MAX_IDENTITY = 0xffffff;

function produceNow(req: ProduceRequest): ProduceResult {
  const t0 = performance.now();
  const r = record(req.key);
  if (!r)
    return fail(
      "lifecycle",
      "lifecycle.unknown-key",
      `no open generated project for '${req.key}'`,
      { key: req.key },
    );
  const bad = (code: string, message: string) =>
    fail("production", code, message, { key: req.key });
  if (typeof req.profile !== "string" || req.profile.length === 0)
    return bad(
      "production.bad-request",
      "production needs a production profile (qualified id or unique name)",
    );
  const id = resolveDeclarationId(r.model, "production", req.profile);
  if (!id.ok)
    return fail(
      "target",
      id.diagnostic.code.replace("realize.", "production."),
      id.diagnostic.message,
      { key: req.key, diagnostics: [id.diagnostic] },
    );
  const prod = r.model.find("production", id.id);
  if (!prod)
    return bad("production.unknown-profile", `no production '${req.profile}'`);

  const plan0 = r.owned.plan;
  const motion = plan0.motion;
  const session = r.session;
  const kind = plan0.target.kind;
  if (
    kind === "composition" &&
    r.options.staticInspection &&
    (motion.clips.length > 0 || motion.constraints.length > 0)
  )
    return bad(
      "production.static-inspection",
      `'${req.key}' is a structure-only inspection of a moving composition (${motion.clips.length} clip(s), ${motion.constraints.length} constraint(s) are not evaluated), so it cannot be produced as evaluated motion. Realize the composition again with replace and without staticInspection`,
    );
  const reason = unreliable.get(r.owned);
  if (reason && !session)
    return bad(
      "production.state-unreliable",
      `the native model of '${req.key}' is not a reliable state (${reason}); set the pose again or realize the target again with replace before producing`,
    );
  if (!motion.evaluated !== (session === null))
    return bad(
      "production.not-production-ready",
      `'${req.key}' is not in a state production can use; realize the target again with replace`,
    );

  // ---- schedule and capacities (pure; nothing touched yet)
  let schedule: Schedule;
  try {
    schedule = scheduleOf(prod, motion);
  } catch (e) {
    if (e instanceof ProductionRangeError || e instanceof ProductionError)
      return bad(e.code, e.message);
    throw e;
  }
  const { duration, loop } = schedule;
  const layers = layersOf(plan0);
  const dirs = prod.views.length;
  const turns = prod.orientations.length;
  const anchors = plan0.instances.reduce((n, i) => n + i.anchors.length, 0);
  const frameCount = schedule.frames.length;
  const sprites = frameCount * turns * dirs * layers.length;
  const estimate = estimateManifestBytes({
    frames: Math.max(frameCount, schedule.spatialTimes.length),
    orientations: turns,
    directions: dirs,
    layers: dirs > 0 ? layers.length : 0,
    instances: plan0.instances.length,
    anchors,
    layerIdChars: dirs > 0 ? layers.reduce((n, l) => n + l.id.length, 0) : 0,
    nameChars: plan0.instances.reduce(
      (n, i) =>
        n + i.name.length + i.anchors.reduce((m, a) => m + a.name.length, 0),
      0,
    ),
  });
  if (!Number.isSafeInteger(sprites) || estimate > MANIFEST_CHAR_LIMIT)
    return bad(
      "production.too-large",
      `${frameCount} frames x ${turns} orientations x ${dirs} directions x ${layers.length} layers (${sprites} sprites) and ${schedule.spatialTimes.length} spatial times need a manifest of about ${estimate} characters, more than one JSON document can be built (${MANIFEST_CHAR_LIMIT}); lower the profile's fps, use fewer orientations or directions, or produce a shorter clip`,
    );
  if (session && motion.domain) {
    const last = schedule.steps.at(-1)?.time ?? 0;
    for (const t of [0, last]) {
      const problem = timeProblem(motion.domain, t);
      if (problem) return bad("production.time-invalid", problem);
    }
  }
  const color = prod.channels.includes("color");
  const depth = prod.depthCompatible;
  const identity = prod.channels.includes("identity");
  const recolor = new Map(
    color
      ? recolorMaterialsOf(plan0).map((m) => [m.materialId, m.id] as const)
      : [],
  );
  // ---- events (pure)
  let events: ManifestEvent[] = [];
  if (session && duration !== null) {
    try {
      // The enumeration itself is bounded by the manifest's byte limit (estimated, then actual).
      const all = eventsFor(session, plan0, 0, duration, MANIFEST_CHAR_LIMIT);
      events = (motion.mode === "clip" ? oneCycle(all) : all).map((o) => ({
        instanceId: o.instance,
        timeSeconds: o.time,
        name: o.name,
        payload: o.payload,
      }));
    } catch (e) {
      if (e instanceof MotionRangeError) return bad(e.code, e.message);
      throw e;
    }
  }

  // ---- identities and map selections (pure; an unknown reference writes nothing)
  // Serialized manifest bytes, accumulated from the actual fragments (identifiers and escaped
  // event payloads included); the fixed parts now, each sample's entries as they are produced.
  const manifestBudget = new ManifestBudget();
  let collector: SpatialCollector;
  try {
    collector = new SpatialCollector(plan0, prod, deflater(), (v) =>
      manifestBudget.add(v),
    );
  } catch (e) {
    if (e instanceof ProductionError) return bad(e.code, e.message);
    throw e;
  }
  if (identity && collector.dictionary.components.length > MAX_IDENTITY)
    return bad(
      "production.too-large",
      `${collector.dictionary.components.length} components exceed the ${MAX_IDENTITY} identities of the identity encoding`,
    );

  // ---- destination and permission (nothing created yet)
  let writer: PackageWriter;
  try {
    writer = new PackageWriter(
      prepareDestination(req.outputDir, req.interactive === true),
    );
  } catch (e) {
    if (e instanceof ProductionError) return bad(e.code, e.message);
    return bad("production.failed", errorMessage(e));
  }
  const dir = req.outputDir;

  const bases = basesOf(prod);
  const widths = pathWidths(frameCount, turns, dirs, layers.length);
  const instances = newInstances(r.model, plan0);
  const tooLarge = (): ProductionError =>
    new ProductionError(
      "production.too-large",
      `the manifest of '${req.key}' would exceed ${MANIFEST_CHAR_LIMIT} characters of serialized metadata (${manifestBudget.used} so far); lower the profile's fps, use fewer orientations or directions, or produce a shorter clip`,
    );
  if (
    !manifestBudget.add({
      layers,
      events,
      instances,
      directions: prod.views,
      orientations: prod.orientations,
      lights: prod.lights,
      components: collector.dictionary.components,
      regions: collector.dictionary.regions,
    })
  ) {
    const e = tooLarge();
    return bad(e.code, e.message);
  }
  const allSprites: ManifestSprite[] = [];
  const warnings: RealizeDiagnostic[] = [...plan0.warnings];
  let more = 0;
  const warn = (w: RealizeDiagnostic): void => {
    if (warnings.length < MAX_WARNINGS) warnings.push(w);
    else more++;
  };
  const priorTime = session?.time ?? null;
  const restoreViewports = captureViewports();
  let error: unknown;
  let restoreError: unknown;
  // True only once the native model was evaluated again at the prior time (restoration succeeded).
  let restored = false;
  try {
    inProject(r.owned.project, `producing '${req.key}'`, () => {
      try {
        writer.begin([
          ...(color ? ["color"] : []),
          ...(depth ? ["depth"] : []),
          ...(identity ? ["identity"] : []),
          ...(recolor.size > 0 ? ["recolor"] : []),
          ...(collector.hasMaps ? ["maps"] : []),
        ]);
        const ctx = {
          owned: r.owned,
          profile: prod,
          layers,
          bases,
          widths,
          writer,
          maxImageBytes: budgets.image,
          dictionary: identity ? collector.dictionary : null,
          recolor,
        };
        // every distinct time is evaluated once, for sprites and physical facts alike
        for (const step of schedule.steps) {
          let sampled: ReturnType<typeof readInstances>;
          if (session) {
            const ev = evaluateAt(r.owned, session, step.time);
            for (const w of sampleWarnings({ time: step.time, ik: ev.ik }))
              warn(w);
            sampled = readInstances(r.owned, ev.plan);
          } else sampled = readInstances(r.owned, r.owned.plan);
          const scene = nativeScene(r.owned);
          if (step.spatial !== null)
            collector.physical(writer, step.spatial, scene);
          if (step.frame === null) continue;
          const frame = schedule.frames[step.frame] as FramePlan;
          const added = color ? captureFrame(ctx, frame) : [];
          allSprites.push(...added);
          addSamples(
            instances,
            sampled,
            step.frame,
            bases,
            prod.pixelsPerUnit,
            prod.orientations,
          );
          collector.visual(writer, step.frame, scene, bases);
          if (
            !manifestBudget.add({
              frame,
              added,
              samples: instances.map((n) => n.samples.slice(-turns)),
            })
          )
            throw tooLarge();
        }
      } catch (e) {
        error = e;
      }
      // The previous evaluated time always goes back, also after a failure; a failed
      // restoration is reported, never swallowed.
      if (session) {
        try {
          evaluateAt(r.owned, session, priorTime as number);
          restored = true;
        } catch (e) {
          restoreError = e;
        }
      }
    });
  } catch (e) {
    error ??= e;
  }
  restoreViewports();
  const removeOutput = (): string[] => writer.abort().leftover;
  const withLeftover = (left: string[], extra: Partial<Failure>) =>
    left.length > 0 ? { ...extra, incompleteOutput: left } : extra;
  if (restoreError !== undefined) {
    playbackHooks.stop(req.key, "the native state is unreliable");
    const detail = `the previous time ${priorTime} of '${req.key}' could not be put back after production: ${errorMessage(restoreError)}${error === undefined ? "" : ` (production had failed first: ${errorMessage(error)})`}`;
    unreliable.set(r.owned, detail);
    const left = removeOutput();
    return fail(
      "production",
      "production.restore-failed",
      `${detail}; the editor model does not reliably represent any time until it is evaluated again (set_time or evaluate). No package was published${left.length ? `; could not remove: ${left.join(", ")}` : ""}`,
      withLeftover(left, { key: req.key }),
    );
  }
  // An existing unreliable marker is cleared only by a successful native restoration; a failure
  // before any evaluation (project selection) leaves it as it was.
  if (session && restored) unreliable.delete(r.owned);
  if (error !== undefined) {
    const left = removeOutput();
    const tail = left.length
      ? ` The package directory '${dir}' is INCOMPLETE and has no manifest.json; these entries of this call could not be removed: ${left.join(", ")}`
      : " No package was published; the files this call created were removed.";
    const extra = withLeftover(left, { key: req.key });
    if (error instanceof ProductionError)
      return fail("production", error.code, `${error.message}.${tail}`, extra);
    if (error instanceof BudgetError)
      return fail(
        "production",
        error.code.replace("preview.", "production."),
        `${error.message}.${tail}`,
        extra,
      );
    if (error instanceof MotionError)
      return fail("motion", error.code, `${error.message}.${tail}`, extra);
    if (error instanceof ProjectContextError) {
      const f = contextFailure(
        error,
        "production.failed",
        "production",
        req.key,
      );
      return fail(
        f.failure.phase,
        f.failure.code,
        `${f.failure.message}.${tail}`,
        { ...f.failure, ...extra },
      );
    }
    return fail(
      "production",
      "production.failed",
      `production failed: ${errorMessage(error)}.${tail}`,
      extra,
    );
  }

  // ---- manifest last, only now that every image and the native restoration succeeded
  const manifest = manifestOf({
    plan: plan0,
    profile: prod,
    schedule,
    sprites: allSprites,
    events,
    instances,
    collector,
    schemaVersion: MANIFEST_SCHEMA_VERSION,
  });
  let manifestPath: string;
  try {
    manifestPath = writer.publish(`${JSON.stringify(manifest)}\n`);
  } catch (e) {
    const left = removeOutput();
    return fail(
      "production",
      "production.write-failed",
      `could not publish the manifest: ${errorMessage(e)}. ${
        left.length
          ? `The package directory '${dir}' is INCOMPLETE and has no manifest.json; could not remove: ${left.join(", ")}`
          : "No package was published; the files this call created were removed."
      }`,
      withLeftover(left, { key: req.key }),
    );
  }
  if (more > 0)
    warnings.push({
      severity: "warning",
      code: "production.more-warnings",
      message: `${more} further warning(s) of the same kinds were not listed`,
      target: req.key,
    });
  const empty = allSprites.filter((s) => s.colorPath === null).length;
  return {
    ok: true,
    production: {
      key: req.key,
      outputDir: dir,
      manifestPath,
      schemaVersion: MANIFEST_SCHEMA_VERSION,
      sourceId: manifest.sourceId,
      profileId: prod.id,
      target: manifest.target,
      durationSeconds: duration,
      loop,
      channels: prod.channels,
      counts: {
        frames: frameCount,
        orientations: turns,
        directions: dirs,
        layers: layers.length,
        instances: instances.length,
        sprites: allSprites.length,
        emptySprites: empty,
        colorFiles: allSprites.length - empty,
        depthFiles: depth ? allSprites.length - empty : 0,
        identityFiles: identity ? allSprites.length - empty : 0,
        recolorFiles: allSprites.filter((s) => s.recolorPath !== null).length,
        mapFiles: collector.mapFiles,
        spatialSamples: schedule.spatialTimes.length * turns,
        components: collector.dictionary.components.length,
        events: events.length,
        bytesWritten: writer.bytes,
      },
      elapsedMs: Math.round(performance.now() - t0),
    },
    warnings,
  };
}
