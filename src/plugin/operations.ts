// Reusable realization operations. Transport independent: plain data in, plain data out, no CDP,
// no UI, no MCP. The plugin exposes them through `AiSpriteAssetBench` and the editor action.

import {
  compile,
  type Diagnostic,
  formatDiagnostic,
  type ResolvedModel,
} from "../dsl";
import {
  type EvaluatedAnchors,
  planRealization,
  type RealizationPlan,
  type RealizeDiagnostic,
  type RealizeOptions,
  type RealizeTarget,
} from "../realize/plan";
import { hostApi } from "./native";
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
  "source" | "target" | "realize" | "lifecycle" | "host" | "persistence";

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
