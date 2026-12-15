// Recursive component resolution: reusable references, parameters, variants, children, frame
// alignment, placement groups, partitions and regions. Pure and deterministic: the result is a
// frame-free tree (`Resolved`) which `flatten` turns into asset-space pieces and regions.

import type { Manifest } from "./manifest";
import {
  type PlaceCommon,
  type PlaceResult,
  placeBoundary,
  placeGrid,
  placeLinear,
  placeSeeded,
  placeSupported,
  regionOf,
} from "./ops/placement";
import { bindParams, substitute } from "./params";
import {
  alignFrames,
  applyFrame,
  type Box,
  boxOf,
  compose,
  type FitCandidate,
  type Frame,
  frameOf,
  IDENTITY_FRAME,
  overlaps,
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
} from "./types";
import type { Vocabulary } from "./vocab";

export type Implementation = (
  params: Record<string, unknown>,
) => ComponentGeometry;

/** Everything the resolver needs from a library, with implementations already imported. */
export interface Registry {
  readonly vocab: Vocabulary;
  manifest(id: string): Manifest | undefined;
  /** Parsed source JSON of an assembly/model manifest. */
  source(id: string): Json | undefined;
  implementation(id: string): Implementation | undefined;
}

export interface Resolved {
  readonly use?: string;
  readonly pieces: readonly Piece[];
  readonly regions: readonly RegionSpec[];
  readonly children: readonly {
    readonly key: string;
    readonly frame: Frame;
    readonly node: Resolved;
    readonly partition?: string;
    readonly partitionMap?: Readonly<Record<string, string>>;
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

const emptyResolved = (): Resolved => ({
  pieces: [],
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
): Box | null {
  let b: Box | null = null;
  const add = (x: Box): void => {
    b = b ? unionBox(b, x) : x;
  };
  for (const p of pieces) add(p.box);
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
  if (!["fixed_model", "parametric_model", "assembly"].includes(m.kind))
    throw new AuthoringError(
      "model.not-a-model",
      `'${id}' is a ${m.kind}, not a model that can be used as a component`,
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
  const inner: Context = { ...ctx, stack: [...ctx.stack, id] };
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
      regions: g.regions,
      parameters: bindings,
      properties: { ...(g.properties ?? {}), ...(m.properties ?? {}) },
      ...(g.envelope ? { envelope: g.envelope } : {}),
      bounds: boundsOf(g.pieces, []),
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
  for (let i = 0; i < 3; i++)
    if (b.min[i]! < e.min[i]! || b.max[i]! > e.max[i]!)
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
    "op",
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
  const op = p.op;
  if (typeof op !== "string")
    throw new AuthoringError(
      "place.no-op",
      "place needs an 'op' (linear, grid, boundary, supported, seeded)",
      at,
    );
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
  const o = (isObj(p.options) ? p.options : {}) as Record<string, Json>;
  const count = num(p, "count", at);
  const sel = isObj(p.select) ? (p.select as Record<string, Json>) : undefined;
  const common: PlaceCommon = strip({
    candidates: cands.map((x) => x.fit),
    region: regionOf(region.size, stepV, 0),
    reserved: addReserved(p.reserved, `${at}.reserved`),
    orientations,
    select: sel
      ? strip({
          mode: sel.mode as "first" | "uniform" | "weighted" | undefined,
          seed: sel.seed as number | undefined,
          weights: sel.weights as number[] | undefined,
        })
      : undefined,
    count,
    fixedKind: p.fixed_kind === true ? true : undefined,
  }) as PlaceCommon;
  let res: PlaceResult;
  switch (op) {
    case "linear":
      res = placeLinear(
        common,
        strip({
          axis: o.axis as "u" | "v" | undefined,
          insetStart: num(o, "inset_start_cm", at),
          insetEnd: num(o, "inset_end_cm", at),
          insetPerp: num(o, "inset_perp_cm", at),
          align: o.align as "min" | "center" | "max" | undefined,
          gap: num(o, "gap_cm", at),
        }),
      );
      break;
    case "grid":
      res = placeGrid(
        common,
        strip({
          pitch: Array.isArray(o.pitch_cm)
            ? (o.pitch_cm as [number, number])
            : undefined,
          gap: num(o, "gap_cm", at),
          insetU: num(o, "inset_u_cm", at),
          insetV: num(o, "inset_v_cm", at),
        }),
      );
      break;
    case "boundary":
      res = placeBoundary(
        common,
        strip({
          edges: (o.edges as ("south" | "east" | "north" | "west")[]) ?? [],
          inset: num(o, "inset_cm", at),
          gap: num(o, "gap_cm", at),
          faceInward: o.face_inward === true ? true : undefined,
        }),
      );
      break;
    case "supported":
      res = placeSupported(
        common,
        strip({
          gap: num(o, "gap_cm", at),
          insetU: num(o, "inset_u_cm", at),
          insetV: num(o, "inset_v_cm", at),
          group: o.group as "none" | "row" | undefined,
        }),
      );
      break;
    case "seeded": {
      const seed = num(o, "seed", at);
      if (seed === undefined)
        throw new AuthoringError(
          "place.no-seed",
          "seeded placement needs an explicit integer options.seed",
          at,
        );
      res = placeSeeded(
        common,
        strip({ seed, attempts: num(o, "attempts", at) }),
      );
      break;
    }
    default:
      throw new AuthoringError(
        "place.unknown-op",
        `unknown placement op '${op}'`,
        at,
      );
  }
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
    if (!src || src.kind !== "frame")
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
  const bounds = boundsOf(s.pieces, kids);
  return {
    pieces: s.pieces,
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
      ...(node.intent ? { intent: node.intent } : {}),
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
  // Occupancy must be disjoint: no two pieces share positive volume.
  const idx = pieces
    .map((_, i) => i)
    .sort(
      (a, b) =>
        (pieces[a] as AssetPiece).box.min[0] -
        (pieces[b] as AssetPiece).box.min[0],
    );
  for (let i = 0; i < idx.length; i++)
    for (let j = i + 1; j < idx.length; j++) {
      const a = pieces[idx[i] as number] as AssetPiece;
      const b = pieces[idx[j] as number] as AssetPiece;
      if (b.box.min[0] >= a.box.max[0]) break;
      if (overlaps(a.box, b.box))
        throw new AuthoringError(
          "model.overlap",
          `pieces '${a.component}.${a.key}' and '${b.component}.${b.key}' overlap`,
          a.component,
        );
    }
  void applyFrame;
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
