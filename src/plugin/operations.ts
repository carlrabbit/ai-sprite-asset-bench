// Reusable realization operations. Transport independent: plain data in, plain data out, no CDP,
// no UI, no MCP. The plugin exposes them through `AiSpriteAssetBench` and the editor action.

import {
  compile,
  type Diagnostic,
  formatDiagnostic,
  type ResolvedModel,
} from "../dsl";
import {
  ORIENTATION_DEFAULT_PPU,
  ORIENTATION_ELEVATION,
  ORIENTATION_VIEWS,
  type ViewSpec,
} from "../preview/camera";
import type { SheetView } from "../preview/sheet";
import {
  type EvaluatedAnchors,
  planRealization,
  type RealizationPlan,
  type RealizeDiagnostic,
  type RealizeOptions,
  type RealizeTarget,
  resolveDeclarationId,
} from "../realize/plan";
import { hostApi } from "./native";
import {
  captureViewports,
  composeSheet,
  encodePng,
  FLAT_LIGHTING,
  gatherScene,
  type Lighting,
  lightingOf,
  PreviewError,
  renderView,
} from "./preview";
import {
  activate,
  buildProject,
  closeProject,
  HOST_SCALE,
  IK_TOLERANCE,
  type IkOutcome,
  inProject,
  isOpen,
  type Owned,
  ProjectContextError,
  repose,
  restoreSelection,
} from "./realizer";

export type FailurePhase =
  | "source"
  | "target"
  | "realize"
  | "lifecycle"
  | "host"
  | "persistence"
  | "preview";

export interface Failure {
  readonly phase: FailurePhase;
  readonly code: string;
  readonly message: string;
  /** Ownership key of the target the failure belongs to, when known. */
  readonly key?: string;
  readonly diagnostics?: readonly (Diagnostic | RealizeDiagnostic)[];
  /** Native projects this operation could not dispose of and that are still open (uuids). */
  readonly leftoverProjects?: readonly string[];
}

export type Outcome<T> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly failure: Failure };

export interface RealizeRequest {
  /** Source snapshot: document path -> text. Only the entries and their explicit imports are read. */
  readonly snapshot: Readonly<Record<string, string>>;
  readonly entries: readonly string[];
  readonly target: RealizeTarget;
  readonly options?: RealizeOptions;
  /** Explicit authorization to replace the generated project this target already owns. */
  readonly replace?: boolean;
  /** Ownership key; defaults to `<kind>:<qualified declaration id>`. */
  readonly key?: string;
}

export interface Summary {
  readonly key: string;
  readonly projectUuid: string;
  readonly target: RealizationPlan["target"];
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
}>;

interface Record_ {
  readonly owned: Owned;
  readonly model: ResolvedModel;
  readonly target: RealizeTarget;
  readonly options: RealizeOptions;
}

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
  return run;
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
    registry.delete(key);
    return undefined;
  }
  return r;
}

function summarize(owned: Owned): Summary {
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
 * Compile the snapshot, plan the target and (only if both succeed) create a new Generic Model
 * project. A target that already owns a project needs `replace`: the replacement is built first and
 * the previous owned project is closed only after the candidate succeeded; on any failure the
 * previous project is left as it was and an incomplete candidate is discarded.
 */
export function realize(req: RealizeRequest): Promise<RealizeResult> {
  return exclusive(() => realizeNow(req));
}

async function realizeNow(req: RealizeRequest): Promise<RealizeResult> {
  let compiled: ReturnType<typeof compile>;
  try {
    compiled = compile(req.snapshot, { entries: req.entries });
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
  const planned = planRealization(compiled.model, req.target, options);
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
  const H = hostApi();
  const selectedBefore = H.getProject();
  const replan = (evaluated: EvaluatedAnchors): RealizationPlan | null => {
    const again = planRealization(
      compiled.model,
      req.target,
      options,
      evaluated,
    );
    return again.ok ? again.plan : null;
  };
  let built: Awaited<ReturnType<typeof buildProject>>;
  try {
    built = await buildProject(key, plan, key, replan);
  } catch (e) {
    // The builder disposed of the candidate (or reported what it could not); put the selection back.
    restoreSelection(selectedBefore);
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
    restoreSelection(selectedBefore);
    return lost("before the previous project was replaced", false);
  }
  if (previous) {
    const problem = await closeProject(previous.owned.project);
    if (problem) {
      // The previous project is still open and stays owned; dispose only the abandoned candidate.
      const cleanup = await closeProject(built.owned.project);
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
    registry.delete(key);
    if (!isOpen(candidate)) {
      restoreSelection(selectedBefore);
      return lost("while the previous project was being closed", true);
    }
  }
  registry.set(key, {
    owned: built.owned,
    model: compiled.model,
    target: req.target,
    options,
  });
  // The new generated project is the selected one (closing the old one restores the selection it had).
  const warnings: RealizeDiagnostic[] = [...plan.warnings, ...built.warnings];
  try {
    activate(candidate, "showing the realized project");
  } catch (e) {
    if (!isOpen(candidate)) {
      // Gone, not merely unselectable: forget the stale association.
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
  return {
    ok: true,
    summary: summarize(built.owned),
    warnings,
    ik: built.ik,
    motion: built.owned.plan.motion,
  };
}

function ikWarning(o: IkOutcome): RealizeDiagnostic {
  return {
    severity: "warning",
    code: "realize.ik-unsatisfied",
    message: `IK chain '${o.instance}.${o.chain}' did not reach its target: ${o.error.toFixed(4)} units short (target is ${o.distanceFromRoot.toFixed(4)} from the chain root, chain reach ${o.reach.toFixed(4)}, native tolerance ${IK_TOLERANCE})`,
    member: `${o.instance}.${o.chain}`,
  };
}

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
    try {
      const ik = inProject(r.owned.project, `posing '${key}'`, () =>
        repose(r.owned, planned.plan),
      );
      const warnings: RealizeDiagnostic[] = [...planned.plan.warnings];
      for (const o of ik)
        if (o.status === "unsatisfied") warnings.push(ikWarning(o));
      return { ok: true as const, ik, warnings, summary: summarize(r.owned) };
    } catch (e) {
      return contextFailure(e, "host.pose-failed", "host", key);
    }
  });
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
    const problem = await closeProject(r.owned.project);
    if (problem)
      return fail(
        "lifecycle",
        "lifecycle.close-failed",
        `could not release '${key}': ${problem}; it stays open and owned`,
        { key },
      );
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
      summary: summarize(r.owned),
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
  registry.clear();
}

// ---- validate / list_projects --------------------------------------------------------------------

export interface DeclarationInfo {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly document: string;
  readonly line: number;
  /** Production profiles: what a preview request can select. */
  readonly profile?: {
    readonly views: readonly { name: string; azimuth: number }[];
    readonly elevation: number;
    readonly pixelsPerUnit: number;
    readonly lightingSpace: string;
    readonly ambient: number;
    readonly channels: readonly string[];
  };
}

/**
 * Compile a source snapshot with the same compiler realization uses. Creates, selects and changes
 * no native project; the result is diagnostics plus the declarations that can be targeted.
 */
export function validate(req: {
  readonly snapshot: Readonly<Record<string, string>>;
  readonly entries: readonly string[];
}): Outcome<{
  readonly documents: readonly string[];
  readonly declarations: readonly DeclarationInfo[];
  readonly warnings: readonly Diagnostic[];
}> {
  let compiled: ReturnType<typeof compile>;
  try {
    compiled = compile(req.snapshot, { entries: req.entries });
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
      line: d.span.line,
      ...(d.kind === "production"
        ? {
            profile: {
              views: d.views.map((v) => ({ name: v.name, azimuth: v.azimuth })),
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
}

export interface PreviewView {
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
    readonly evaluated: false;
    readonly clips: number;
    readonly constraints: number;
  };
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
  };
  readonly origin: readonly [number, number, number];
  readonly hostScale: number;
  readonly views: readonly PreviewView[];
  readonly sheet?: {
    readonly png: string;
    readonly width: number;
    readonly height: number;
    readonly sheetScale: number;
    readonly columns: number;
    readonly cells: readonly {
      readonly view: number;
      readonly label: string;
      readonly cell: { x: number; y: number; width: number; height: number };
      readonly image: { x: number; y: number; width: number; height: number };
      readonly origin: readonly [number, number];
    }[];
  };
  readonly warnings: readonly RealizeDiagnostic[];
}

export type PreviewResult = Outcome<{ readonly preview: PreviewData }>;

/**
 * Render an owned generated project offscreen. The whole operation is one synchronous native
 * section inside the exclusive operation lane: nothing else changes the project while views are
 * evaluated, rendered and encoded. The editor viewport, selection and the project's saved state
 * are not touched; an orientation preview of a posed asset re-lays the project out at rest and
 * always puts the previous pose back (even on failure).
 */
export function preview(req: PreviewRequest): Promise<PreviewResult> {
  return exclusive(() => previewNow(req));
}

function previewNow(req: PreviewRequest): PreviewResult {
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
    all = prod.views.map((v) => ({
      index: v.index,
      name: v.name,
      azimuth: v.azimuth,
    }));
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
    };
    if (prod.depthCompatible)
      warnings.push({
        severity: "warning",
        code: "preview.color-only",
        message: `profile '${prod.id}' requests color+depth: this is a color preview only. Depth range [${prod.depthRange.min}, ${prod.depthRange.max}], fps ${prod.fps} and channels stay authoritative for future production and are not rendered here`,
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

  if (
    (req.includeViews ?? true) === false &&
    !(req.sheet ?? selected.length > 1)
  )
    return bad(
      "preview.no-output",
      "this request would return no image: includeViews is false and no contact sheet is produced (a single view has no sheet unless sheet is true). Enable includeViews or request a sheet",
    );

  const plan0 = r.owned.plan;
  const needRest = mode === "orientation" && plan0.target.pose !== null;
  const kind = plan0.target.kind;
  const renderState = {
    pose: plan0.target.pose,
    rest: kind === "asset" && plan0.target.pose === null,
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

  let rendered: { job: ViewSpec; view: ReturnType<typeof renderView> }[];
  const restoreViewports = captureViewports();
  try {
    // Native mesh geometry exists only for the selected project, so the owned project is selected for
    // the duration of this synchronous section and the previous selection is given back afterwards
    // (the same context rule every other native operation follows).
    rendered = inProject(r.owned.project, `rendering '${req.key}'`, () => {
      let rendered:
        | {
            job: (typeof selected)[number];
            view: ReturnType<typeof renderView>;
          }[]
        | undefined;
      let renderError: unknown;
      try {
        // The temporary rest transition is part of the protected section: it can fail after
        // mutating native state, and the restoration below must then still run.
        if (restPlan) repose(r.owned, restPlan);
        const scene = gatherScene(r.owned);
        if (scene.length === 0)
          throw new PreviewError(
            "preview.no-geometry",
            "the realized project contains no cuboids to render",
          );
        rendered = selected.map((job) => ({
          job,
          view: renderView(
            r.owned,
            scene,
            { azimuth: job.azimuth, elevation },
            ppu,
            lighting,
            padding,
          ),
        }));
      } catch (e) {
        renderError = e;
      }
      // Always put the previous pose back; a failed restoration is surfaced, never swallowed.
      if (restPlan) {
        try {
          repose(r.owned, plan0);
        } catch (e) {
          throw new PreviewError(
            "preview.restore-failed",
            `the previous pose of '${req.key}' could not be put back: ${errorMessage(e)}${
              renderError === undefined
                ? ""
                : ` (the preview itself had failed first: ${errorMessage(renderError)})`
            }`,
          );
        }
      }
      if (renderError !== undefined) throw renderError;
      return rendered ?? [];
    });
  } catch (e) {
    restoreViewports();
    if (e instanceof PreviewError) return bad(e.code, e.message);
    if (e instanceof ProjectContextError)
      return contextFailure(e, "preview.failed", "preview", req.key);
    return bad("preview.failed", `preview failed: ${errorMessage(e)}`);
  }
  restoreViewports();

  try {
    const includeViews = req.includeViews ?? true;
    const views: PreviewView[] = rendered.map(({ job, view }) => ({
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
        ? {
            png: encodePng({
              width: view.width,
              height: view.height,
              data: view.rgba,
            }),
          }
        : {}),
    }));
    const wantSheet = req.sheet ?? rendered.length > 1;
    let sheet: PreviewData["sheet"];
    if (wantSheet) {
      const sheetViews: SheetView[] = rendered.map(({ job, view }) => ({
        label: `${job.name} ${job.azimuth}`.toUpperCase(),
        image: { width: view.width, height: view.height, data: view.rgba },
        offset: view.offset,
      }));
      const composed = composeSheet(sheetViews, { sheetScale });
      sheet = {
        png: encodePng(composed.image),
        width: composed.image.width,
        height: composed.image.height,
        sheetScale: composed.layout.sheetScale,
        columns: composed.layout.columns,
        cells: composed.layout.cells.map((c) => ({
          view: (rendered[c.index] as { job: ViewSpec }).job.index,
          label: c.label,
          cell: c.cell,
          image: c.image,
          origin: c.origin,
        })),
      };
    }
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
    return {
      ok: true,
      preview: {
        key: req.key,
        target: { kind, id: plan0.target.id },
        mode,
        pose: renderState.pose,
        rest: renderState.rest,
        staticInspection,
        motion: {
          evaluated: false,
          clips: motion.clips.length,
          constraints: motion.constraints.length,
        },
        colorOnly: true,
        ...(profileInfo ? { profile: profileInfo } : {}),
        origin: [0, 0, 0],
        hostScale: HOST_SCALE,
        views,
        ...(sheet ? { sheet } : {}),
        warnings,
      },
    };
  } catch (e) {
    if (e instanceof PreviewError) return bad(e.code, e.message);
    return bad("preview.failed", `preview failed: ${errorMessage(e)}`);
  }
}
