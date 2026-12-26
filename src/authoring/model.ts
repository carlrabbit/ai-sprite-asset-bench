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
import { describePlacement, type PlacementSection } from "./ops/explain";
import { type PlaceCommon, type PlaceResult, regionOf } from "./ops/placement";
import {
  checkPartitionUse,
  composeGroups,
  type Declaration,
  exposedGroups,
  type Group,
} from "./partitions";
import {
  alignFrames,
  applyFrame,
  type Box,
  boxOf,
  compose,
  containsPoint,
  type FitCandidate,
  type Frame,
  frameOf,
  IDENTITY_FRAME,
  invert,
  modelRot,
  occupiedBounds,
  type Rot,
  requireAngles,
  requireVec,
  rotationOf,
  type Shape,
  SUPPORT_ORIENTATION,
  shapeOf,
  tolerance,
  transformBox,
  unionBox,
  upFront,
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
  /** The declaration identity of a recolorable library material; null otherwise. */
  recolorableIdOf(material: string): string | null;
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
    /** The child declaration (`key`) this item belongs to, and its placement candidate. */
    readonly declaration: string;
    readonly candidate: number;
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
  /** Child declarations in authored order (partition composition). */
  readonly declarations: readonly Declaration[];
  readonly envelope?: Box;
  readonly intent?: Record<string, Json>;
  readonly properties: Readonly<Record<string, string | number | boolean>>;
  readonly parameters: Readonly<Record<string, Json>>;
  readonly placements: readonly PlacementReport[];
  /** Exact occupied AABB in this component's frame. */
  readonly bounds: Box | null;
  /** Occupied geometry, for extents under any further rotation. */
  readonly shape: Shape;
}
export interface PlacementReport {
  readonly key: string;
  readonly op: string;
  readonly requested: number | null;
  readonly placed: number;
  readonly unplaced: number;
  readonly reason: string | null;
  readonly capacity: number | null;
  /** The authored region reference. */
  readonly region: string;
  /** Present when the placement stopped short: the searched domains and why. */
  readonly explanation?: readonly PlacementSection[];
}

export { DEFAULT_PARTITION } from "./partitions";

export interface Context {
  readonly registry: Registry;
  /** Names source files, so recolorable typed materials keep their module's identity. */
  readonly locate?: ((file: string) => string) | undefined;
  readonly diagnostics: Diagnostic[];
  readonly stack: readonly string[];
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
  const outside = [0, 1, 2].some((i) => {
    const [lo, hi] = [b.min[i] as number, b.max[i] as number];
    const [from, to] = [e.min[i] as number, e.max[i] as number];
    const tol = tolerance(lo, hi, from, to);
    return lo < from - tol || hi > to + tol;
  });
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
];

/** Authored candidate orientations in region coordinates; support regions default to standing. */
function placementOrientations(
  list: unknown,
  support: boolean,
  at: string,
): Rot[] | undefined {
  if (list === undefined) return support ? [SUPPORT_ORIENTATION] : undefined;
  if (!Array.isArray(list) || list.length === 0)
    throw new AuthoringError(
      "place.bad-orientation",
      "'orientations' must be a non-empty list; omit it for the default",
      at,
    );
  return list.map((o: unknown, i) => {
    const where = `${at}.orientations[${i}]`;
    if (Array.isArray(o)) return rotationOf(requireAngles(o, where));
    const { up, front } = upFront(o, "uvw", where);
    return modelRot(up, front);
  });
}

/** Resolve a `place` group into one child per placed instance. */
function resolvePlace(
  ctx: Context,
  c: ChildInput,
  lookup: RegionLookup,
  at: string,
): {
  children: Resolved["children"][number][];
  report: PlacementReport;
  candidates: Resolved[];
} {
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
        shape: node.shape,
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
  const orientations = placementOrientations(
    p.orientations,
    region.support === true,
    at,
  );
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
  const names = p.candidates.map((cd) =>
    typeof cd.use === "string" ? cd.use : undefined,
  );
  const explanation = res.explanation?.map((s) => ({
    ...s,
    candidates: s.candidates.map((x) => {
      const use = names[x.candidate];
      return use ? { ...x, use } : x;
    }),
  }));
  const why = explanation?.length
    ? `${res.reason ?? "nothing was placed"} [${describePlacement(explanation)}]`
    : res.reason;
  const report: PlacementReport = {
    key: c.key,
    op,
    requested: res.requested,
    placed: res.placements.length,
    unplaced: res.unplaced,
    reason: res.reason,
    capacity: res.capacity,
    region: p.region,
    ...(explanation ? { explanation } : {}),
  };
  if (p.requireAll === true && res.unplaced > 0)
    throw new AuthoringError(
      "place.unplaced",
      `${res.unplaced} of ${res.requested} could not be placed: ${why}`,
      at,
      report,
    );
  if (res.unplaced > 0)
    ctx.diagnostics.push({
      severity: "warning",
      code: "place.unplaced",
      message: `${res.unplaced} of ${res.requested} not placed: ${why}`,
      path: at,
      details: report,
    });
  const out = res.placements.map((pl, n) => ({
    key: `${c.key}.${n}`,
    frame: compose(region.frame, pl.frame),
    node: (cands[pl.candidate] as { node: Resolved }).node,
    declaration: c.key,
    candidate: pl.candidate,
    ...(c.intent ? { intent: c.intent as Record<string, Json> } : {}),
  }));
  return { children: out, report, candidates: cands.map((x) => x.node) };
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
  if (c.orientation) {
    const { up, front } = upFront(c.orientation, "xyz", `${at}.orientation`);
    return { r: modelRot(up, front), t: c.positionCm ?? [0, 0, 0] };
  }
  return frameOf(c.positionCm ?? [0, 0, 0], c.rotation ?? [0, 0, 0]);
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
  const declarations: Declaration[] = [];
  const parent = {
    partitions: s.partitions,
    ...(s.partition ? { partition: s.partition } : {}),
  };
  const declare = (
    c: ChildInput,
    nodes: readonly Resolved[],
    at: string,
  ): void => {
    const use = {
      ...(c.partition ? { partition: c.partition } : {}),
      ...(c.partitionMap ? { partitionMap: c.partitionMap } : {}),
    };
    checkPartitionUse(
      parent,
      use,
      () =>
        c.place
          ? nodes.flatMap((n, i) =>
              exposedGroups(n).map((g) => `candidate_${i}/${g}`),
            )
          : exposedGroups(nodes[0] as Resolved),
      at,
    );
    declarations.push({
      key: c.key,
      nodes,
      placed: c.place !== undefined,
      ...use,
    });
  };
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
      const { children, report, candidates } = resolvePlace(
        ctx,
        c,
        lookup,
        cat,
      );
      declare(c, candidates, cat);
      reports.push(report);
      for (const k of children) {
        kids.push(k);
        kidMap.set(k.key, k);
      }
      continue;
    }
    const node = resolveChildSource(ctx, c, cat);
    const frame = childFrame(c, node, lookup, cat);
    declare(c, [node], cat);
    const kid = {
      key: c.key,
      frame,
      node,
      declaration: c.key,
      candidate: 0,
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
      material: materialKey(p.material, slots, `${at}.${p.key}`, ctx.locate),
    })),
    ...s.pieces.map((p) => ({
      ...p,
      material: materialKey(p.material, slots, `${at}.${p.key}`, ctx.locate),
    })),
  ];
  const voxels = [
    ...(s.built?.voxels ?? []),
    ...s.voxels.map((v) =>
      evaluateGeometry(
        v.geometry,
        v.key,
        { ...slots, ...v.materials },
        ctx.registry,
        `${at}.${v.key}`,
        ctx.locate,
      ),
    ),
  ];
  const shape = shapeOf(
    [...pieces.map((p) => p.box), ...voxels.flatMap((v) => v.solids)],
    kids.map((k) => ({ frame: k.frame, shape: k.node.shape })),
  );
  const envelope = s.envelope ?? s.built?.envelope;
  return {
    pieces,
    voxels,
    regions,
    children: kids,
    bounds: shape.bounds,
    shape,
    effects: s.effects.map((e) => ({
      region: e.region,
      use: e.use,
      ...(e.parameters
        ? { parameters: e.parameters as Record<string, Json> }
        : {}),
    })),
    partitions: s.partitions,
    ...(s.partition ? { partition: s.partition } : {}),
    declarations,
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
  /** Component frame in the asset frame. */
  readonly frame: Frame;
  /** Component frame in its parent component (the root's is the identity). */
  readonly local: Frame;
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
  /** Output partitions in priority order; `origins` are the component paths contributing pieces. */
  readonly partitions: readonly {
    name: string;
    priority: number;
    origins: readonly string[];
  }[];
  readonly bounds: Box | null;
}

export function flatten(root0: Resolved, rootName: string): FlatAsset {
  const pieces: AssetPiece[] = [];
  const regions: AssetRegion[] = [];
  const components: AssetComponent[] = [];
  const effects: AssetEffect[] = [];
  const seen = new Set<string>();
  /** Adds this node's output and returns its pieces (indexes) grouped in its own partition scope. */
  const walk = (
    node: Resolved,
    path: string,
    frame: Frame,
    local: Frame,
    invoked?: Record<string, Json>,
  ): Group<number>[] => {
    if (seen.has(path))
      throw new AuthoringError(
        "model.duplicate-path",
        `component path '${path}' occurs twice`,
        path,
      );
    seen.add(path);
    const own: number[] = [];
    for (const pc of node.pieces) {
      own.push(pieces.length);
      pieces.push({
        component: path,
        key: pc.key,
        local: pc.box,
        frame,
        box: transformBox(frame, pc.box),
        material: pc.material,
        ...(pc.cellCm ? { cellCm: pc.cellCm } : {}),
        partition: "",
      });
    }
    for (const vx of node.voxels) {
      own.push(pieces.length);
      pieces.push({
        component: path,
        key: vx.key,
        local: vx.bounds,
        frame,
        box: occupiedBounds(shapeOf(vx.solids), frame) as Box,
        material: "",
        cellCm: vx.cellCm,
        partition: "",
        voxels: vx,
      });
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
      local,
      bounds: occupiedBounds(node.shape, frame),
      ...((invoked ?? node.intent) ? { intent: invoked ?? node.intent } : {}),
      properties: node.properties,
      parameters: node.parameters,
      placements: node.placements,
    });
    const instances = node.children.map((c) => ({
      declaration: c.declaration,
      candidate: c.candidate,
      groups: walk(
        c.node,
        `${path}/${c.key}`,
        compose(frame, c.frame),
        c.frame,
        c.intent,
      ),
    }));
    return composeGroups(node, own, instances);
  };
  const root = walk(root0, rootName, IDENTITY_FRAME, IDENTITY_FRAME);
  // Declared priorities are kept; every other group follows in composition order.
  const declared = root.flatMap((g) =>
    g.declared === undefined ? [] : [g.declared],
  );
  let next = declared.reduce((m, p) => Math.max(m, p), -1);
  const parts: FlatAsset["partitions"][number][] = [];
  for (const g of root) {
    if (g.items.length === 0) continue;
    let priority = g.declared;
    if (priority === undefined) {
      next++;
      priority = next;
      if (!Number.isSafeInteger(priority))
        throw new AuthoringError(
          "model.partition-priority",
          `no safe integer priority is left after ${priority - 1} for partition '${g.id}'`,
          rootName,
        );
    }
    for (const i of g.items)
      pieces[i] = { ...(pieces[i] as AssetPiece), partition: g.id };
    parts.push({
      name: g.id,
      priority,
      origins: [...new Set(g.items.map((i) => pieces[i]?.component as string))],
    });
  }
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

/**
 * Whether an asset-frame point (cm) lies in the occupied geometry of a piece: the point is taken
 * into the piece's own frame and tested there against its half-open box or voxel cells.
 */
export function pieceOccupies(piece: AssetPiece, point: V3): boolean {
  const local = applyFrame(invert(piece.frame), point);
  return piece.voxels
    ? piece.voxels.contains(local)
    : containsPoint(piece.local, local);
}
