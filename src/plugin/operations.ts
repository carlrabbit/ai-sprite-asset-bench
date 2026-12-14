// Reusable realization operations. Transport independent: plain data in, plain data out, no CDP,
// no UI, no MCP. The plugin exposes them through `AiSpriteAssetBench` and the editor action.

import {
  compile,
  type Diagnostic,
  formatDiagnostic,
  type ResolvedModel,
} from "../dsl";
import {
  planRealization,
  type RealizationPlan,
  type RealizeDiagnostic,
  type RealizeOptions,
  type RealizeTarget,
} from "../realize/plan";
import { hostApi, type NativeProject } from "./native";
import {
  buildProject,
  discard,
  HOST_SCALE,
  IK_TOLERANCE,
  type IkOutcome,
  type Owned,
  repose,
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

function isOpen(project: NativeProject): boolean {
  return hostApi().ModelProject.all.some((p) => p.uuid === project.uuid);
}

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
export async function realize(req: RealizeRequest): Promise<RealizeResult> {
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
  let built: Awaited<ReturnType<typeof buildProject>>;
  try {
    built = await buildProject(key, plan, key);
  } catch (e) {
    // The candidate was discarded by the builder; put the user's selection back.
    try {
      if (selectedBefore && isOpen(selectedBefore)) selectedBefore.select();
    } catch {}
    return fail(
      "host",
      "host.build-failed",
      `native realization failed for '${key}': ${errorMessage(e)}`,
      { key },
    );
  }
  if (previous) {
    discard(previous.owned);
    registry.delete(key);
    built.owned.project.select();
  }
  registry.set(key, {
    owned: built.owned,
    model: compiled.model,
    target: req.target,
    options,
  });
  const warnings: RealizeDiagnostic[] = [...plan.warnings];
  for (const o of built.ik)
    if (o.status === "unsatisfied") warnings.push(ikWarning(o));
  return {
    ok: true,
    summary: summarize(built.owned),
    warnings,
    ik: built.ik,
    motion: plan.motion,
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
): Outcome<{
  readonly ik: readonly IkOutcome[];
  readonly warnings: readonly RealizeDiagnostic[];
  readonly summary: Summary;
}> {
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
    const ik = repose(r.owned, planned.plan);
    const warnings: RealizeDiagnostic[] = [...planned.plan.warnings];
    for (const o of ik)
      if (o.status === "unsatisfied") warnings.push(ikWarning(o));
    return { ok: true, ik, warnings, summary: summarize(r.owned) };
  } catch (e) {
    return fail(
      "host",
      "host.pose-failed",
      `static pose failed for '${key}': ${errorMessage(e)}`,
      { key },
    );
  }
}

const fileExists = (path: string): boolean => {
  let found = false;
  hostApi().Blockbench.read([path], { errorbox: false }, () => {
    found = true;
  });
  return found;
};

export interface SaveRequest {
  readonly key: string;
  /** Absolute destination chosen by the caller. */
  readonly path: string;
  /** Explicit authorization to replace an existing file. */
  readonly overwrite?: boolean;
}

/** Save an owned project with Blockbench's native project codec; textures are embedded. */
export function save(
  req: SaveRequest,
): Outcome<{ readonly path: string; readonly bytes: number }> {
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
  try {
    if (fileExists(req.path) && !req.overwrite)
      return fail(
        "persistence",
        "persistence.exists",
        `'${req.path}' exists; pass overwrite to replace it`,
        { key: req.key },
      );
    const H = hostApi();
    const before = H.getProject();
    const project = r.owned.project;
    project.select();
    try {
      const content = H.Codecs.project.compile();
      H.Blockbench.writeFile(req.path, { content });
      project.save_path = req.path;
      project.saved = true;
      return { ok: true, path: req.path, bytes: content.length };
    } finally {
      if (before && before.uuid !== project.uuid && isOpen(before))
        before.select();
    }
  } catch (e) {
    return fail(
      "persistence",
      "persistence.write-failed",
      `could not save '${req.path}': ${errorMessage(e)}`,
      { key: req.key },
    );
  }
}

/** Open a native .bbmodel for inspection. The result is an ordinary open project, not an owned target. */
export function open(
  path: string,
): Outcome<{ readonly projectUuid: string; readonly name: string }> {
  const H = hostApi();
  try {
    let loaded = false;
    H.Blockbench.read([path], { errorbox: false }, (files) => {
      const file = files[0];
      if (!file) return;
      H.loadModelFile(file);
      loaded = true;
    });
    const project = H.getProject();
    if (!loaded || !project)
      return fail(
        "persistence",
        "persistence.open-failed",
        `could not open '${path}'`,
      );
    return { ok: true, projectUuid: project.uuid, name: project.name };
  } catch (e) {
    return fail(
      "persistence",
      "persistence.open-failed",
      `could not open '${path}': ${errorMessage(e)}`,
    );
  }
}

/** Close an owned generated project (explicit; the plugin never closes projects on its own). */
export function release(key: string): Outcome<object> {
  const r = record(key);
  if (!r)
    return fail(
      "lifecycle",
      "lifecycle.unknown-key",
      `no open generated project for '${key}'`,
      { key },
    );
  discard(r.owned);
  registry.delete(key);
  return { ok: true };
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
