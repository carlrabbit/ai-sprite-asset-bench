// Recursive component resolution: reusable references, parameters, variants, children, frame
// alignment, placement groups, partitions and regions. Pure and deterministic: the result is a
// frame-free tree (`Resolved`) which `flatten` turns into asset-space pieces and regions.

import type { Manifest } from "./manifest";
import type { OperationFn, OperationKind, Picker } from "./ops/contracts";
import { bindOperation } from "./ops/invoke";
import { type PlaceCommon, type PlaceResult, regionOf } from "./ops/placement";
import { bindParams, substitute } from "./params";
import {
  alignFrames,
  type Box,
  boxOf,
  compose,
  type FitCandidate,
  type Frame,
  frameOf,
  IDENTITY_FRAME,
  quarterRot,
  type Rot,
  requireVec,
  transformBox,
  unionBox,
  type V3,
} from "./spatial";
import {
  type ChildNode,
  isObj,
  type ParsedComponent,
  parseComponent,
} from "./spec";
import {
  AuthoringError,
  type ComponentGeometry,
  type Diagnostic,
  type Json,
  type Piece,
  type RegionSpec,
  type SourceRef,
  type VoxelGeo,
} from "./types";
import type { Vocabulary } from "./vocab";

export type Implementation = (
  params: Record<string, unknown>,
) => ComponentGeometry;
export type { OperationFn, OperationKind } from "./ops/contracts";

/** Everything the resolver needs from a library, with implementations already imported. */
export interface Registry {
  readonly vocab: Vocabulary;
  manifest(id: string): Manifest | undefined;
  /** Parsed source JSON of an assembly/model manifest. */
  source(id: string): Json | undefined;
  implementation(id: string): Implementation | undefined;
  /**
   * Library-relative directory of the reusable's selected source document (base of the source's
   * relative references such as voxel geometry); "" when it has no source.
   */
  sourceDir(id: string): string;
  /** A concrete voxel geometry declared in a source document (path relative to `at.dir`). */
  voxel(at: SourceRef, key: string, ref: string): VoxelGeo;
  /**
   * The implementation selected by a canonical operation id of an operation kind, with its
   * manifest. Throws an actionable diagnostic for unknown ids, wrong kinds or missing implementations.
   */
  operation<K extends OperationKind>(
    kind: K,
    id: string,
  ): { manifest: Manifest; fn: OperationFn[K] };
}

export interface Resolved {
  readonly use?: string;
  readonly pieces: readonly Piece[];
  /** Concrete voxel geometries (real per-cell occupancy), alongside generated solids. */
  readonly voxels: readonly VoxelGeo[];
  readonly regions: readonly RegionSpec[];
  readonly children: readonly {
    readonly key: string;
    readonly frame: Frame;
    readonly node: Resolved;
    readonly partition?: string;
    readonly partitionMap?: Readonly<Record<string, string>>;
    /**
     * Intent authored on this invocation (a whole local record, possibly empty). It replaces the
     * reusable's own local intent for this instance only; it never reaches descendants.
     */
    readonly intent?: Record<string, Json>;
  }[];
  readonly effects: readonly {
    readonly region: string;
    readonly use: string;
    readonly parameters?: Record<string, Json>;
  }[];
  readonly partitions: readonly {
    readonly name: string;
    readonly priority: number;
  }[];
  readonly partition?: string;
  readonly envelope?: Box;
  readonly intent?: Record<string, Json>;
  readonly properties: Readonly<Record<string, string | number | boolean>>;
  readonly parameters: Readonly<Record<string, Json>>;
  readonly placements: readonly PlacementReport[];
  readonly bounds: Box | null;
}
export interface PlacementReport {
  readonly key: string;
  readonly op: string;
  readonly requested: number | null;
  readonly placed: number;
  readonly unplaced: number;
  readonly reason: string | null;
  readonly capacity: number | null;
}

const MAX_DEPTH = 16;
export const DEFAULT_PARTITION = "main";

export interface Context {
  readonly registry: Registry;
  readonly diagnostics: Diagnostic[];
  readonly stack: readonly string[];
  /** The source document that relative references (voxel geometry) of the current spec resolve against. */
  readonly source?: SourceRef;
}

const emptyResolved = (): Resolved => ({
  pieces: [],
  voxels: [],
  regions: [],
  children: [],
  effects: [],
  partitions: [],
  properties: {},
  parameters: {},
  placements: [],
  bounds: null,
});

function boundsOf(
  pieces: readonly Piece[],
  children: Resolved["children"],
  voxels: readonly VoxelGeo[] = [],
): Box | null {
  let b: Box | null = null;
  const add = (x: Box): void => {
    b = b ? unionBox(b, x) : x;
  };
  for (const p of pieces) add(p.box);
  for (const v of voxels) add(v.bounds);
  for (const c of children)
    if (c.node.bounds) add(transformBox(c.frame, c.node.bounds));
  return b;
}

/** Resolve a reusable model reference with parameter and variant bindings. */
export function resolveUse(
  ctx: Context,
  id: string,
  given: Record<string, Json> | undefined,
  variant: string | undefined,
  at: string,
): Resolved {
  const m = ctx.registry.manifest(id);
  if (!m)
    throw new AuthoringError(
      "model.unknown-reusable",
      `unknown reusable '${id}'`,
      at,
    );
  if (
    !["fixed_model", "parametric_model", "assembly", "construction"].includes(
      m.kind,
    )
  )
    throw new AuthoringError(
      "model.not-a-model",
      `'${id}' is a ${m.kind}, not a model or construction that can be used as a component`,
      at,
    );
  if (ctx.stack.includes(id))
    throw new AuthoringError(
      "model.cycle",
      `component cycle: ${[...ctx.stack, id].join(" -> ")}`,
      at,
    );
  if (ctx.stack.length >= MAX_DEPTH)
    throw new AuthoringError(
      "model.too-deep",
      `component nesting deeper than ${MAX_DEPTH}`,
      at,
    );
  const inner: Context = {
    ...ctx,
    stack: [...ctx.stack, id],
    source: { root: "library", dir: ctx.registry.sourceDir(id) },
  };
  const src = ctx.registry.source(id);
  let variants: Record<string, Record<string, Json>> = {};
  if (src && isObj(src) && isObj(src.variants))
    variants = src.variants as Record<string, Record<string, Json>>;
  let base: Record<string, Json> = {};
  if (variant !== undefined) {
    const v = variants[variant];
    if (!v)
      throw new AuthoringError(
        "model.unknown-variant",
        `'${id}' has no variant '${variant}' (known: ${Object.keys(variants).join(", ") || "none"})`,
        at,
      );
    base = v;
  }
  const refExists = (
    rid: string,
    kinds: readonly string[] | undefined,
  ): string | null => {
    const rm = ctx.registry.manifest(rid);
    if (!rm) return `references unknown reusable '${rid}'`;
    if (kinds && !kinds.includes(rm.kind))
      return `reusable '${rid}' is a ${rm.kind}; expected ${kinds.join(" or ")}`;
    return null;
  };
  const bindings = bindParams(
    m.parameters ?? [],
    { ...base, ...(given ?? {}) },
    `${at}<${id}>`,
    refExists,
  );
  const impl = ctx.registry.implementation(id);
  let out: Resolved;
  if (impl) {
    const g = impl(bindings as Record<string, unknown>);
    out = {
      ...emptyResolved(),
      use: id,
      pieces: g.pieces,
      voxels: g.voxels ?? [],
      regions: g.regions,
      parameters: bindings,
      properties: { ...(g.properties ?? {}), ...(m.properties ?? {}) },
      ...(g.envelope ? { envelope: g.envelope } : {}),
      bounds: boundsOf(g.pieces, [], g.voxels),
    };
  } else if (src !== undefined) {
    const {
      variants: _v,
      parameters: _p,
      ...rest
    } = src as Record<string, Json>;
    const spec = substitute(rest, bindings, `${at}<${id}>`);
    out = {
      ...resolveSpec(
        inner,
        parseComponent(spec, ctx.registry.vocab, `${at}<${id}>`),
        `${at}<${id}>`,
      ),
      use: id,
      parameters: bindings,
    };
    out = {
      ...out,
      properties: { ...out.properties, ...(m.properties ?? {}) },
    };
  } else
    throw new AuthoringError(
      "model.no-source",
      `'${id}' has neither a source nor an implementation`,
      at,
    );
  checkEnvelope(out, at);
  return out;
}

function checkEnvelope(r: Resolved, at: string): void {
  if (!r.envelope || !r.bounds) return;
  const e = r.envelope;
  const b = r.bounds;
  const outside =
    b.min[0] < e.min[0] ||
    b.min[1] < e.min[1] ||
    b.min[2] < e.min[2] ||
    b.max[0] > e.max[0] ||
    b.max[1] > e.max[1] ||
    b.max[2] > e.max[2];
  if (outside)
    throw new AuthoringError(
      "model.outside-envelope",
      `occupied bounds ${JSON.stringify([b.min, b.max])} exceed the declared envelope ${JSON.stringify([e.min, e.max])}`,
      at,
    );
}

interface RegionLookup {
  own: ReadonlyMap<string, RegionSpec>;
  children: ReadonlyMap<string, Resolved["children"][number]>;
}
/** Resolve "regionId" (own) or "childKey:regionId" (a region of an earlier child) to a region in this component's frame. */
function lookupRegion(l: RegionLookup, ref: string, at: string): RegionSpec {
  const i = ref.indexOf(":");
  if (i < 0) {
    const r = l.own.get(ref);
    if (!r)
      throw new AuthoringError(
        "model.unknown-region",
        `unknown region '${ref}' (own regions: ${[...l.own.keys()].join(", ") || "none"})`,
        at,
      );
    return r;
  }
  const key = ref.slice(0, i);
  const rest = ref.slice(i + 1);
  const c = l.children.get(key);
  if (!c)
    throw new AuthoringError(
      "model.unknown-child",
      `region reference '${ref}' names '${key}', which is not an earlier child`,
      at,
    );
  const r = c.node.regions.find((x) => x.id === rest);
  if (!r)
    throw new AuthoringError(
      "model.unknown-region",
      `child '${key}' has no region '${rest}' (has: ${c.node.regions.map((x) => x.id).join(", ") || "none"})`,
      at,
    );
  return { ...r, frame: compose(c.frame, r.frame) };
}

function resolveChildSource(ctx: Context, c: ChildNode, at: string): Resolved {
  if (c.use !== undefined)
    return resolveUse(
      ctx,
      c.use,
      c.parameters as Record<string, Json> | undefined,
      c.variant,
      at,
    );
  const inline = c.inline as Record<string, Json>;
  const parsed = parseComponent(inline, ctx.registry.vocab, at);
  const r = resolveSpec(ctx, parsed, at);
  checkEnvelope(r, at);
  return r;
}

function addReserved(spec: unknown, at: string): Box[] {
  if (spec === undefined) return [];
  if (!Array.isArray(spec))
    throw new AuthoringError(
      "place.bad-reserved",
      "reserved must be a list of {min_cm, size_cm}",
      at,
    );
  return spec.map((b, i) => {
    if (!isObj(b))
      throw new AuthoringError(
        "place.bad-reserved",
        "reserved entries need min_cm and size_cm",
        `${at}[${i}]`,
      );
    return boxOf(
      requireVec(b.min_cm, `${at}[${i}].min_cm`),
      requireVec(b.size_cm, `${at}[${i}].size_cm`),
    );
  });
}
const num = (
  o: Record<string, Json>,
  k: string,
  at: string,
): number | undefined => {
  const v = o[k];
  if (v === undefined) return undefined;
  if (typeof v !== "number" || !Number.isSafeInteger(v))
    throw new AuthoringError(
      "place.bad-option",
      `'${k}' must be an integer`,
      at,
    );
  return v;
};
const strip = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** Resolve a `place` group into one child per placed instance. */
function resolvePlace(
  ctx: Context,
  c: ChildNode,
  lookup: RegionLookup,
  at: string,
): { children: Resolved["children"][number][]; report: PlacementReport } {
  const p = c.place as Record<string, Json>;
  const known = [
    "use",
    "region",
    "candidates",
    "options",
    "count",
    "select",
    "orientations",
    "reserved",
    "step_cm",
    "fixed_kind",
    "require_all",
    "partition",
  ];
  for (const k of Object.keys(p))
    if (!known.includes(k))
      throw new AuthoringError(
        "spec.unknown-field",
        `unknown place field '${k}'`,
        at,
      );
  const op = p.use;
  if (typeof op !== "string")
    throw new AuthoringError(
      "place.no-op",
      "place needs 'use': the canonical id of a placement operation (e.g. placement.supported_population)",
      at,
    );
  const placement = ctx.registry.operation("placement", op);
  if (typeof p.region !== "string")
    throw new AuthoringError(
      "place.no-region",
      "place needs a 'region' reference",
      at,
    );
  const region = lookupRegion(lookup, p.region, at);
  if (region.kind !== "box")
    throw new AuthoringError(
      "place.bad-region",
      `region '${p.region}' is a ${region.kind}; placement needs a box region`,
      at,
    );
  if (
    !region.support &&
    placement.manifest.context?.some((x) => x.requires === "support")
  )
    throw new AuthoringError(
      "place.no-support",
      `${op} places items on a designated support face, but region '${p.region}' has none; author \`"support": true\` on the region (support face = local Z = 0), or use an operation that does not require support`,
      at,
    );
  if (!Array.isArray(p.candidates) || p.candidates.length === 0)
    throw new AuthoringError(
      "place.no-candidates",
      "place needs a non-empty candidates list",
      at,
    );
  const cands = (p.candidates as Json[]).map((cd, i) => {
    if (!isObj(cd) || typeof cd.use !== "string")
      throw new AuthoringError(
        "place.bad-candidate",
        "candidates need {use, parameters?, variant?}",
        `${at}.candidates[${i}]`,
      );
    const node = resolveUse(
      ctx,
      cd.use,
      isObj(cd.parameters) ? cd.parameters : undefined,
      typeof cd.variant === "string" ? cd.variant : undefined,
      `${at}.candidates[${i}]`,
    );
    if (!node.bounds)
      throw new AuthoringError(
        "place.empty-candidate",
        `candidate '${cd.use}' has no occupied bounds`,
        `${at}.candidates[${i}]`,
      );
    return {
      node,
      fit: {
        bounds: node.bounds,
        ...(node.envelope ? { envelope: node.envelope } : {}),
      } as FitCandidate,
    };
  });
  const step = p.step_cm;
  const stepV: V3 = Array.isArray(step)
    ? requireVec(step, `${at}.step_cm`)
    : typeof step === "number"
      ? [step, step, step]
      : [1, 1, 1];
  const orientations = Array.isArray(p.orientations)
    ? ((p.orientations as Json[]).map((o, i) =>
        quarterRot(requireVec(o, `${at}.orientations[${i}]`)),
      ) as Rot[])
    : undefined;
  const o = bindOperation(
    placement.manifest,
    (isObj(p.options) ? p.options : {}) as Record<string, Json>,
    `${at}.options`,
  );
  const count = num(p, "count", at);
  const selDecl = isObj(p.select)
    ? (p.select as Record<string, Json>)
    : undefined;
  let selector: ((n: number) => Picker) | undefined;
  if (selDecl) {
    for (const k of Object.keys(selDecl))
      if (k !== "use" && k !== "options")
        throw new AuthoringError(
          "spec.unknown-field",
          `unknown select field '${k}' (use, options)`,
          at,
        );
    if (typeof selDecl.use !== "string")
      throw new AuthoringError(
        "place.bad-select",
        "select needs 'use': the canonical id of a selection operation (e.g. selection.weighted)",
        at,
      );
    const so = ctx.registry.operation("selection", selDecl.use);
    const sopts = bindOperation(
      so.manifest,
      (isObj(selDecl.options) ? selDecl.options : {}) as Record<string, Json>,
      `${at}.select`,
    );
    selector = (n) => so.fn(n, sopts);
  }
  const common: PlaceCommon = strip({
    candidates: cands.map((x) => x.fit),
    region: regionOf(region.size, stepV, 0),
    reserved: addReserved(p.reserved, `${at}.reserved`),
    orientations,
    selector,
    count,
    fixedKind: p.fixed_kind === true ? true : undefined,
  }) as PlaceCommon;
  const res: PlaceResult = placement.fn(common, o);
  if (p.require_all === true && res.unplaced > 0)
    throw new AuthoringError(
      "place.unplaced",
      `${res.unplaced} of ${res.requested} could not be placed: ${res.reason}`,
      at,
    );
  if (res.unplaced > 0)
    ctx.diagnostics.push({
      severity: "warning",
      code: "place.unplaced",
      message: `${res.unplaced} of ${res.requested} not placed: ${res.reason}`,
      path: at,
    });
  const out = res.placements.map((pl, n) => ({
    key: `${c.key}.${n}`,
    frame: compose(region.frame, pl.frame),
    node: (cands[pl.candidate] as { node: Resolved }).node,
    ...(typeof p.partition === "string" ? { partition: p.partition } : {}),
    ...(c.intent ? { intent: c.intent as Record<string, Json> } : {}),
  }));
  return {
    children: out,
    report: {
      key: c.key,
      op,
      requested: res.requested,
      placed: res.placements.length,
      unplaced: res.unplaced,
      reason: res.reason,
      capacity: res.capacity,
    },
  };
}

function childFrame(
  c: ChildNode,
  node: Resolved,
  lookup: RegionLookup,
  at: string,
): Frame {
  if (c.attach) {
    const dest = lookupRegion(lookup, c.attach.to, at);
    if (dest.kind !== "frame")
      throw new AuthoringError(
        "model.attach-kind",
        `attach target '${c.attach.to}' must be a frame region, not ${dest.kind}`,
        at,
      );
    const src = node.regions.find((r) => r.id === c.attach?.frame);
    if (src?.kind !== "frame")
      throw new AuthoringError(
        "model.attach-kind",
        `child '${c.key}' has no frame region '${c.attach.frame}'`,
        at,
      );
    const f = alignFrames(dest.frame, src.frame);
    const off = c.attach.offsetCm ?? [0, 0, 0];
    return { r: f.r, t: [f.t[0] + off[0], f.t[1] + off[1], f.t[2] + off[2]] };
  }
  return frameOf(c.positionCm ?? [0, 0, 0], c.quarterTurns ?? [0, 0, 0]);
}

/** Resolve a parsed component (own geometry, regions and children). */
export function resolveSpec(
  ctx: Context,
  s: ParsedComponent,
  at: string,
): Resolved {
  const regions = [...s.regions];
  const own = new Map(regions.map((r) => [r.id, r] as const));
  const kids: Resolved["children"][number][] = [];
  const kidMap = new Map<string, Resolved["children"][number]>();
  const reports: PlacementReport[] = [];
  const lookup: RegionLookup = { own, children: kidMap };
  for (const c of s.children) {
    const cat = `${at}/${c.key}`;
    if (
      kidMap.has(c.key) ||
      [...kidMap.keys()].some((k) => k.startsWith(`${c.key}.`))
    )
      throw new AuthoringError(
        "spec.duplicate-key",
        `child key '${c.key}' collides with a placed instance`,
        cat,
      );
    if (c.place) {
      const { children, report } = resolvePlace(ctx, c, lookup, cat);
      reports.push(report);
      for (const k of children) {
        kids.push(k);
        kidMap.set(k.key, k);
      }
      continue;
    }
    const node = resolveChildSource(ctx, c, cat);
    const frame = childFrame(c, node, lookup, cat);
    const kid = {
      key: c.key,
      frame,
      node,
      ...(c.partition ? { partition: c.partition } : {}),
      ...(c.partitionMap ? { partitionMap: c.partitionMap } : {}),
      ...(c.intent ? { intent: c.intent as Record<string, Json> } : {}),
    };
    kids.push(kid);
    kidMap.set(c.key, kid);
    for (const e of c.expose ?? []) {
      const r = node.regions.find((x) => x.id === e.region);
      if (!r)
        throw new AuthoringError(
          "model.unknown-region",
          `child '${c.key}' has no region '${e.region}' to expose`,
          cat,
        );
      if (own.has(e.as))
        throw new AuthoringError(
          "spec.duplicate-region",
          `exposed region id '${e.as}' already exists`,
          cat,
        );
      const ex = { ...r, id: e.as, frame: compose(frame, r.frame) };
      regions.push(ex);
      own.set(e.as, ex);
    }
  }
  const where = ctx.source ?? { root: "library", dir: "" };
  const voxels = s.voxels.map((v) => ctx.registry.voxel(where, v.key, v.ref));
  const bounds = boundsOf(s.pieces, kids, voxels);
  return {
    pieces: s.pieces,
    voxels,
    regions,
    children: kids,
    bounds,
    effects: s.effects.map((e) => ({
      region: e.region,
      use: e.use,
      ...(e.parameters
        ? { parameters: e.parameters as Record<string, Json> }
        : {}),
    })),
    partitions: s.partitions,
    ...(s.partition ? { partition: s.partition } : {}),
    ...(s.envelope
      ? { envelope: { min: s.envelope.min, max: s.envelope.max } }
      : {}),
    ...(s.intent ? { intent: s.intent as Record<string, Json> } : {}),
    properties: s.properties,
    parameters: {},
    placements: reports,
  };
}

// ---- flattening ----------------------------------------------------------------------------------

export interface AssetPiece {
  /** Component path, e.g. `shelf/board`. */
  readonly component: string;
  readonly key: string;
  /** Component-local box and the composed component frame (local -> asset). */
  readonly local: Box;
  readonly frame: Frame;
  /** Occupied box in the asset frame. */
  readonly box: Box;
  readonly material: string;
  readonly cellCm?: 1 | 10 | 100;
  readonly partition: string;
  /** Concrete voxel geometry (when present `material` is unused: materials live in the geometry). */
  readonly voxels?: VoxelGeo;
}
export interface AssetRegion {
  readonly component: string;
  /** Qualified `<component path>:<id>`. */
  readonly ref: string;
  readonly spec: RegionSpec;
  /** Region frame in the asset frame. */
  readonly frame: Frame;
}
export interface AssetComponent {
  readonly path: string;
  readonly use?: string;
  readonly frame: Frame;
  readonly bounds: Box | null;
  readonly intent?: Record<string, Json>;
  readonly properties: Readonly<Record<string, string | number | boolean>>;
  readonly parameters: Readonly<Record<string, Json>>;
  readonly placements: readonly PlacementReport[];
}
export interface AssetEffect {
  readonly component: string;
  readonly region: string;
  readonly use: string;
  readonly parameters?: Record<string, Json>;
}
export interface FlatAsset {
  readonly pieces: readonly AssetPiece[];
  readonly regions: readonly AssetRegion[];
  readonly components: readonly AssetComponent[];
  readonly effects: readonly AssetEffect[];
  readonly partitions: readonly { name: string; priority: number }[];
  readonly bounds: Box | null;
}

export function flatten(root: Resolved, rootName: string): FlatAsset {
  const pieces: AssetPiece[] = [];
  const regions: AssetRegion[] = [];
  const components: AssetComponent[] = [];
  const effects: AssetEffect[] = [];
  const declared = new Map<string, number>();
  const used: string[] = [];
  const declare = (name: string, priority: number, at: string): void => {
    const prev = declared.get(name);
    if (prev !== undefined && prev !== priority)
      throw new AuthoringError(
        "model.partition-priority",
        `partition '${name}' is declared with priorities ${prev} and ${priority}`,
        at,
      );
    declared.set(name, priority);
  };
  const seen = new Set<string>();
  /** Returns the partition-name mapping applied to this node's output. */
  const walk = (
    node: Resolved,
    path: string,
    frame: Frame,
    inherit: string | undefined,
    map: (p: string) => string,
    invoked?: Record<string, Json>,
  ): void => {
    if (seen.has(path))
      throw new AuthoringError(
        "model.duplicate-path",
        `component path '${path}' occurs twice`,
        path,
      );
    seen.add(path);
    const own = map(node.partition ?? inherit ?? DEFAULT_PARTITION);
    for (const p of node.partitions) declare(map(p.name), p.priority, path);
    for (const pc of node.pieces) {
      pieces.push({
        component: path,
        key: pc.key,
        local: pc.box,
        frame,
        box: transformBox(frame, pc.box),
        material: pc.material,
        ...(pc.cellCm ? { cellCm: pc.cellCm } : {}),
        partition: own,
      });
      used.push(own);
    }
    for (const vx of node.voxels) {
      pieces.push({
        component: path,
        key: vx.key,
        local: vx.bounds,
        frame,
        box: transformBox(frame, vx.bounds),
        material: "",
        cellCm: vx.cellCm,
        partition: own,
        voxels: vx,
      });
      used.push(own);
    }
    for (const r of node.regions)
      regions.push({
        component: path,
        ref: `${path}:${r.id}`,
        spec: r,
        frame: compose(frame, r.frame),
      });
    for (const e of node.effects)
      effects.push({
        component: path,
        region: e.region,
        use: e.use,
        ...(e.parameters ? { parameters: e.parameters } : {}),
      });
    components.push({
      path,
      ...(node.use ? { use: node.use } : {}),
      frame,
      bounds: node.bounds ? transformBox(frame, node.bounds) : null,
      ...((invoked ?? node.intent) ? { intent: invoked ?? node.intent } : {}),
      properties: node.properties,
      parameters: node.parameters,
      placements: node.placements,
    });
    for (const c of node.children) {
      const cm = (name: string): string =>
        map(c.partition ?? c.partitionMap?.[name] ?? name);
      walk(
        c.node,
        `${path}/${c.key}`,
        compose(frame, c.frame),
        node.partition ?? inherit,
        c.partition ? () => map(c.partition as string) : cm,
        c.intent,
      );
    }
  };
  walk(root, rootName, IDENTITY_FRAME, undefined, (p) => p);
  // Implicit priorities: declared first, then first-use order after the highest declared value.
  const parts: { name: string; priority: number }[] = [];
  let next = Math.max(-1, ...declared.values()) + 1;
  for (const n of used)
    if (!declared.has(n) && !parts.some((p) => p.name === n))
      parts.push({ name: n, priority: next++ });
  for (const [name, priority] of declared) parts.push({ name, priority });
  // A name can only be used once with one priority; partitions are not duplicated per component.
  const bounds = pieces.reduce<Box | null>(
    (b, p) => (b ? unionBox(b, p.box) : p.box),
    null,
  );
  return {
    pieces,
    regions,
    components,
    effects,
    partitions: parts.sort(
      (a, b) => a.priority - b.priority || (a.name < b.name ? -1 : 1),
    ),
    bounds,
  };
}
