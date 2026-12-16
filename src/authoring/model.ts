// Recursive component resolution: reusable references, configuration, variants, children, frame
// alignment, placement groups, partitions and regions. Pure and deterministic: the result is a
// frame-free tree (`Resolved`) which `flatten` turns into asset-space pieces and regions.

import { bindSchema, type Descriptor, type Schema } from "../author/config";
import type {
  ChildInput,
  ConfigurableModel,
  ConstructionDef,
  Materials,
  ModelDef,
  ModelRef,
  ModelSpec,
  ModelUse,
  OperationDef,
  Picker,
} from "../author/physical";
import type { Manifest } from "./manifest";
import { materialKey } from "./materials";
import { type PlaceCommon, type PlaceResult, regionOf } from "./ops/placement";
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
import { isObj, type ParsedComponent, parseComponent } from "./spec";
import {
  AuthoringError,
  type Diagnostic,
  type Json,
  type Piece,
  type RegionSpec,
  type VoxelGeo,
} from "./types";
import type { Vocabulary } from "./vocab";
import { evaluateGeometry } from "./voxels";

export type OperationKind = OperationDef["$def"];
export type OperationOf<K extends OperationKind> = Extract<
  OperationDef,
  { $def: K }
>;
export type { Descriptor, Schema };

/** Everything the resolver needs from a library. */
export interface Registry {
  readonly vocab: Vocabulary;
  manifest(id: string): Manifest | undefined;
  /**
   * The trusted definition a model or construction reusable exports, evaluated on first use only.
   */
  definition(id: string): ModelDef | ConfigurableModel | ConstructionDef;
  /**
   * The definition of an operation reusable with its manifest. Throws an actionable diagnostic for
   * unknown ids and wrong kinds.
   */
  operation<K extends OperationKind>(
    kind: K,
    id: string,
  ): { manifest: Manifest; def: OperationOf<K> };
  /** `#RRGGBB` for a material key. */
  colorOf(material: string): string;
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
}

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

/** A model invocation: the reference plus the configuration given at the call. */
export interface Invocation {
  readonly use: ModelRef;
  readonly parameters?: Readonly<Record<string, unknown>> | undefined;
  readonly variant?: string | undefined;
  readonly materials?: Materials | undefined;
}

const isUse = (r: ModelRef): r is ModelUse =>
  typeof r === "object" && r !== null && r.$def === "use";

/** Resolve a model reference (library id, typed model or configured use). */
export function resolveUse(
  ctx: Context,
  inv: Invocation,
  at: string,
): Resolved {
  if (isUse(inv.use))
    return resolveUse(
      ctx,
      {
        use: inv.use.model,
        parameters: { ...inv.use.parameters, ...inv.parameters },
        variant: inv.variant ?? inv.use.variant,
        materials: { ...inv.use.materials, ...inv.materials },
      },
      at,
    );
  let id: string | undefined;
  let manifest: Manifest | undefined;
  let definition: ModelDef | ConfigurableModel | ConstructionDef;
  if (typeof inv.use === "string") {
    id = inv.use;
    manifest = ctx.registry.manifest(id);
    if (!manifest)
      throw new AuthoringError(
        "model.unknown-reusable",
        `unknown reusable '${id}'`,
        at,
      );
    if (
      !["fixed_model", "parametric_model", "assembly", "construction"].includes(
        manifest.kind,
      )
    )
      throw new AuthoringError(
        "model.not-a-model",
        `'${id}' is a ${manifest.kind}, not a model or construction that can be used as a component`,
        at,
      );
    if (ctx.stack.includes(id))
      throw new AuthoringError(
        "model.cycle",
        `component cycle: ${[...ctx.stack, id].join(" -> ")}`,
        at,
      );
    definition = ctx.registry.definition(id);
  } else definition = inv.use;
  const name = id ?? (definition as ModelDef).key ?? "model";
  if (ctx.stack.length >= MAX_DEPTH)
    throw new AuthoringError(
      "model.too-deep",
      `component nesting deeper than ${MAX_DEPTH}`,
      at,
    );
  const inner: Context = { ...ctx, stack: [...ctx.stack, name] };
  const where = `${at}<${name}>`;
  const variants =
    definition?.$def === "configurable" ? definition.variants : {};
  let base: Readonly<Record<string, unknown>> = {};
  if (inv.variant !== undefined) {
    const v = variants[inv.variant];
    if (!v)
      throw new AuthoringError(
        "model.unknown-variant",
        `'${name}' has no variant '${inv.variant}' (known: ${Object.keys(variants).join(", ") || "none"})`,
        at,
      );
    base = v;
  }
  const schema: Schema =
    definition?.$def === "configurable" || definition?.$def === "construction"
      ? definition.config
      : {};
  const bindings = bindSchema(
    schema,
    { ...base, ...inv.parameters },
    where,
    (rid, kinds) => {
      const rm = ctx.registry.manifest(rid);
      if (!rm) return `references unknown reusable '${rid}'`;
      if (kinds && !kinds.includes(rm.kind))
        return `reusable '${rid}' is a ${rm.kind}; expected ${kinds.join(" or ")}`;
      return null;
    },
  ) as Record<string, Json>;
  let spec: ModelSpec;
  switch (definition?.$def) {
    case "model":
      spec = definition.spec;
      break;
    case "configurable":
      spec = definition.factory(bindings);
      break;
    case "construction":
      spec = { built: definition.run(bindings) };
      break;
    default:
      throw new AuthoringError(
        "model.no-source",
        `'${name}' does not export a model, configurable model or construction`,
        at,
      );
  }
  let out = resolveSpec(
    inner,
    parseComponent(spec, ctx.registry.vocab, where),
    where,
    inv.materials,
  );
  out = {
    ...out,
    ...(id ? { use: id } : {}),
    parameters: bindings,
    properties: { ...out.properties, ...(manifest?.properties ?? {}) },
  };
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

function resolveChildSource(ctx: Context, c: ChildInput, at: string): Resolved {
  if (c.use !== undefined)
    return resolveUse(
      ctx,
      {
        use: c.use,
        parameters: c.parameters,
        variant: c.variant,
        materials: c.materials,
      },
      at,
    );
  const parsed = parseComponent(c.inline as ModelSpec, ctx.registry.vocab, at);
  const r = resolveSpec(ctx, parsed, at, c.materials);
  checkEnvelope(r, at);
  return r;
}

function reservedBoxes(
  spec: readonly { minCm: V3; sizeCm: V3 }[] | undefined,
  at: string,
): Box[] {
  if (spec === undefined) return [];
  if (!Array.isArray(spec))
    throw new AuthoringError(
      "place.bad-reserved",
      "reserved must be a list of {minCm, sizeCm}",
      at,
    );
  return spec.map((b, i) => {
    if (!isObj(b))
      throw new AuthoringError(
        "place.bad-reserved",
        "reserved entries need minCm and sizeCm",
        `${at}[${i}]`,
      );
    return boxOf(
      requireVec(b.minCm, `${at}[${i}].minCm`),
      requireVec(b.sizeCm, `${at}[${i}].sizeCm`),
    );
  });
}
const strip = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

const PLACE_FIELDS = [
  "use",
  "region",
  "candidates",
  "options",
  "count",
  "select",
  "orientations",
  "reserved",
  "stepCm",
  "fixedKind",
  "requireAll",
  "partition",
];

/** Resolve a `place` group into one child per placed instance. */
function resolvePlace(
  ctx: Context,
  c: ChildInput,
  lookup: RegionLookup,
  at: string,
): { children: Resolved["children"][number][]; report: PlacementReport } {
  const p = c.place as NonNullable<ChildInput["place"]>;
  for (const k of Object.keys(p))
    if (!PLACE_FIELDS.includes(k))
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
      `${op} places items on a designated support face, but region '${p.region}' has none; author \`support: true\` on the region (support face = local Z = 0), or use an operation that does not require support`,
      at,
    );
  if (!Array.isArray(p.candidates) || p.candidates.length === 0)
    throw new AuthoringError(
      "place.no-candidates",
      "place needs a non-empty candidates list",
      at,
    );
  const cands = p.candidates.map((cd, i) => {
    if (!isObj(cd) || cd.use === undefined)
      throw new AuthoringError(
        "place.bad-candidate",
        "candidates need {use, parameters?, variant?, materials?}",
        `${at}.candidates[${i}]`,
      );
    const node = resolveUse(
      ctx,
      cd as unknown as Invocation,
      `${at}.candidates[${i}]`,
    );
    if (!node.bounds)
      throw new AuthoringError(
        "place.empty-candidate",
        `candidate ${i} has no occupied bounds`,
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
  const step = p.stepCm;
  const stepV: V3 = Array.isArray(step)
    ? requireVec(step, `${at}.stepCm`)
    : typeof step === "number"
      ? [step, step, step]
      : [1, 1, 1];
  const orientations = p.orientations?.map((o, i) =>
    quarterRot(requireVec(o, `${at}.orientations[${i}]`)),
  ) as Rot[] | undefined;
  const o = bindSchema(
    placement.def.config,
    p.options,
    `${at}.options <${op}>`,
  );
  const count = p.count;
  if (count !== undefined && !Number.isSafeInteger(count))
    throw new AuthoringError(
      "place.bad-option",
      "'count' must be an integer",
      at,
    );
  const selDecl = p.select;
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
    const sopts = bindSchema(
      so.def.config,
      selDecl.options,
      `${at}.select <${selDecl.use}>`,
    );
    selector = (n) => so.def.run(n, sopts);
  }
  const common: PlaceCommon = strip({
    candidates: cands.map((x) => x.fit),
    region: regionOf(region.size, stepV, 0),
    reserved: reservedBoxes(p.reserved, `${at}.reserved`),
    orientations,
    selector,
    count,
    fixedKind: p.fixedKind === true ? true : undefined,
  }) as PlaceCommon;
  const res: PlaceResult = placement.def.run(common, o);
  if (p.requireAll === true && res.unplaced > 0)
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
  c: ChildInput,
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
  assigned?: Materials,
): Resolved {
  // material slots are invocation-local: the model's defaults, then this use's assignments
  const slots: Materials = { ...s.materials, ...assigned };
  const regions = [...(s.built?.regions ?? []), ...s.regions];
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
  const pieces: Piece[] = [
    ...(s.built?.pieces ?? []).map((p) => ({
      ...p,
      material: materialKey(p.material, slots, `${at}.${p.key}`),
    })),
    ...s.pieces.map((p) => ({
      ...p,
      material: materialKey(p.material, slots, `${at}.${p.key}`),
    })),
  ];
  const voxels = [
    ...(s.built?.voxels ?? []),
    ...s.voxels.map((v) =>
      evaluateGeometry(
        v.geometry,
        v.key,
        { ...slots, ...v.materials },
        (k) => ctx.registry.colorOf(k),
        `${at}.${v.key}`,
      ),
    ),
  ];
  const bounds = boundsOf(pieces, kids, voxels);
  const envelope = s.envelope ?? s.built?.envelope;
  return {
    pieces,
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
    ...(envelope ? { envelope: { min: envelope.min, max: envelope.max } } : {}),
    ...(s.intent ? { intent: s.intent } : {}),
    properties: { ...s.built?.properties, ...s.properties },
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
