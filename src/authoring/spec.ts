// Parsing of authored component/model JSON into typed structures, with precise diagnostics.

import { boxOf, frameOf, requireVec, type V3 } from "./spatial";
import {
  AuthoringError,
  CELL_SIZES,
  type CellCm,
  type Json,
  type ParamSpec,
  type Piece,
  type RegionKind,
  type RegionSpec,
  type VoxelRef,
} from "./types";
import type { Vocabulary } from "./vocab";

type Obj = Record<string, Json>;
export const isObj = (v: unknown): v is Obj =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const KEY = /^[A-Za-z0-9_-]+$/;

export interface ChildNode {
  readonly key: string;
  readonly use?: string;
  readonly parameters?: Obj;
  readonly variant?: string;
  /** Inline component (no reusable): pieces/geometry/regions/children of its own. */
  readonly inline?: Obj;
  readonly place?: Obj;
  readonly positionCm?: V3;
  readonly quarterTurns?: V3;
  readonly attach?: {
    readonly frame: string;
    readonly to: string;
    readonly offsetCm?: V3;
  };
  readonly partition?: string;
  readonly partitionMap?: Readonly<Record<string, string>>;
  readonly expose?: readonly { readonly region: string; readonly as: string }[];
  readonly intent?: Obj;
}
export interface EffectUse {
  readonly region: string;
  readonly use: string;
  readonly parameters?: Obj;
}
export interface PartitionDef {
  readonly name: string;
  readonly priority: number;
}
export interface ParsedComponent {
  readonly parameters: readonly ParamSpec[];
  readonly variants: Readonly<Record<string, Obj>>;
  readonly pieces: readonly Piece[];
  readonly voxels: readonly VoxelRef[];
  readonly regions: readonly RegionSpec[];
  readonly envelope?: { min: V3; max: V3 };
  readonly children: readonly ChildNode[];
  readonly effects: readonly EffectUse[];
  readonly partitions: readonly PartitionDef[];
  readonly partition?: string;
  readonly intent?: Obj;
  readonly properties: Readonly<Record<string, string | number | boolean>>;
}

const COMPONENT_KEYS = new Set([
  "schema",
  "id",
  "parameters",
  "variants",
  "pieces",
  "voxels",
  "regions",
  "envelope",
  "children",
  "effects",
  "partitions",
  "partition",
  "intent",
  "properties",
]);
const CHILD_KEYS = new Set([
  "key",
  "use",
  "parameters",
  "variant",
  "inline",
  "place",
  "position_cm",
  "quarter_turns",
  "attach",
  "partition",
  "partition_map",
  "expose",
  "intent",
]);

function vec(v: unknown, what: string, fallback?: V3): V3 {
  if (v === undefined && fallback) return fallback;
  return requireVec(v, what);
}
const ident = (v: unknown, what: string): string => {
  if (typeof v !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(v))
    throw new AuthoringError(
      "spec.bad-identifier",
      `${what} must be an identifier (letters, digits, underscore); got ${JSON.stringify(v)}`,
    );
  return v;
};

export function parseRegion(
  r: unknown,
  at: string,
  vocab: Vocabulary,
): RegionSpec {
  if (!isObj(r))
    throw new AuthoringError("spec.bad-region", "region must be an object", at);
  for (const k of Object.keys(r))
    if (
      ![
        "id",
        "kind",
        "role",
        "position_cm",
        "min_cm",
        "quarter_turns",
        "size_cm",
        "support",
        "step_cm",
        "targets",
      ].includes(k)
    )
      throw new AuthoringError(
        "spec.unknown-field",
        `unknown region field '${k}'`,
        at,
      );
  const id = ident(r.id, `${at}.id`);
  const kind = r.kind as RegionKind;
  if (!["box", "planar_region", "face", "frame"].includes(kind))
    throw new AuthoringError(
      "spec.bad-region",
      `region '${id}' has unknown kind '${String(r.kind)}'`,
      at,
    );
  const role = r.role;
  const term = typeof role === "string" ? vocab.roles.get(role) : undefined;
  if (!term)
    throw new AuthoringError(
      "spec.unknown-role",
      `region '${id}' role '${String(role)}' is not a spatial role`,
      at,
    );
  if (term.primitive !== kind)
    throw new AuthoringError(
      "spec.role-kind",
      `role '${role}' is a ${term.primitive} role, not a ${kind}`,
      at,
    );
  if (r.position_cm !== undefined && r.min_cm !== undefined)
    throw new AuthoringError(
      "spec.bad-region",
      `region '${id}' gives both position_cm and min_cm`,
      at,
    );
  const position = vec(
    r.position_cm ?? r.min_cm,
    `${at}.position_cm`,
    [0, 0, 0],
  );
  const turns = vec(r.quarter_turns, `${at}.quarter_turns`, [0, 0, 0]);
  let size: V3;
  if (kind === "frame") size = [0, 0, 0];
  else if (kind === "box") {
    size = vec(r.size_cm, `${at}.size_cm`);
    if (size.some((s) => s <= 0))
      throw new AuthoringError(
        "spec.bad-region",
        `region '${id}' size must be positive`,
        at,
      );
  } else {
    const s = r.size_cm;
    if (!Array.isArray(s) || s.length !== 2)
      throw new AuthoringError(
        "spec.bad-region",
        `region '${id}' size_cm must be [width, height]`,
        at,
      );
    const w = vec([...s, 0], `${at}.size_cm`);
    if (w[0] <= 0 || w[1] <= 0)
      throw new AuthoringError(
        "spec.bad-region",
        `region '${id}' size must be positive`,
        at,
      );
    size = [w[0], w[1], 0];
  }
  let stepCm: CellCm | undefined;
  if (r.step_cm !== undefined) {
    if (!CELL_SIZES.includes(r.step_cm as CellCm))
      throw new AuthoringError(
        "spec.bad-step",
        `region '${id}' step_cm must be 100, 10 or 1`,
        at,
      );
    stepCm = r.step_cm as CellCm;
    if (kind !== "planar_region")
      throw new AuthoringError(
        "spec.bad-region",
        `only planar regions have a cell step`,
        at,
      );
    if (size[0] % stepCm || size[1] % stepCm)
      throw new AuthoringError(
        "spec.bad-step",
        `region '${id}' ${size[0]}x${size[1]} cm is not an integral number of ${stepCm} cm cells; choose another step or size`,
        at,
      );
  }
  if (
    r.targets !== undefined &&
    (!Array.isArray(r.targets) || r.targets.some((t) => typeof t !== "string"))
  )
    throw new AuthoringError(
      "spec.bad-region",
      "targets must be a list of component paths",
      at,
    );
  return {
    id,
    kind,
    role: role as string,
    frame: frameOf(position, turns),
    size,
    ...(r.support === true ? { support: true } : {}),
    ...(stepCm ? { stepCm } : {}),
    ...(r.targets ? { targets: r.targets as string[] } : {}),
  };
}

export function parsePiece(p: unknown, at: string): Piece {
  if (!isObj(p))
    throw new AuthoringError("spec.bad-piece", "piece must be an object", at);
  for (const k of Object.keys(p))
    if (!["key", "min_cm", "size_cm", "material", "cell_cm"].includes(k))
      throw new AuthoringError(
        "spec.unknown-field",
        `unknown piece field '${k}'`,
        at,
      );
  const size = requireVec(p.size_cm, `${at}.size_cm`);
  if (typeof p.material !== "string")
    throw new AuthoringError("spec.bad-piece", "piece needs a material", at);
  if (p.cell_cm !== undefined && !CELL_SIZES.includes(p.cell_cm as CellCm))
    throw new AuthoringError(
      "spec.bad-cell",
      "cell_cm must be 100, 10 or 1",
      at,
    );
  return {
    key: ident(p.key, `${at}.key`),
    box: boxOf(vec(p.min_cm, `${at}.min_cm`, [0, 0, 0]), size),
    material: p.material,
    ...(p.cell_cm ? { cellCm: p.cell_cm as CellCm } : {}),
  };
}

export function parseChild(c: unknown, at: string): ChildNode {
  if (!isObj(c))
    throw new AuthoringError("spec.bad-child", "child must be an object", at);
  for (const k of Object.keys(c))
    if (!CHILD_KEYS.has(k))
      throw new AuthoringError(
        "spec.unknown-field",
        `unknown child field '${k}'`,
        at,
      );
  const key = c.key;
  if (typeof key !== "string" || !KEY.test(key))
    throw new AuthoringError(
      "spec.bad-key",
      `child key must match [A-Za-z0-9_-]+; got ${JSON.stringify(key)}`,
      at,
    );
  const sources = ["use", "inline", "place"].filter((s) => c[s] !== undefined);
  if (sources.length !== 1)
    throw new AuthoringError(
      "spec.child-source",
      `child '${key}' needs exactly one of use, inline, place (got ${sources.join(", ") || "none"})`,
      at,
    );
  if (
    c.attach !== undefined &&
    (c.position_cm !== undefined || c.quarter_turns !== undefined)
  )
    throw new AuthoringError(
      "spec.child-placement",
      `child '${key}' cannot both attach to a frame and give position_cm/quarter_turns`,
      at,
    );
  let attach: ChildNode["attach"];
  if (c.attach !== undefined) {
    const a = c.attach;
    if (!isObj(a) || typeof a.frame !== "string" || typeof a.to !== "string")
      throw new AuthoringError(
        "spec.bad-attach",
        "attach needs {frame, to}",
        at,
      );
    attach = {
      frame: a.frame,
      to: a.to,
      ...(a.offset_cm
        ? { offsetCm: requireVec(a.offset_cm, `${at}.attach.offset_cm`) }
        : {}),
    };
  }
  if (c.partition !== undefined && c.partition_map !== undefined)
    throw new AuthoringError(
      "spec.partition",
      `child '${key}' gives both partition and partition_map`,
      at,
    );
  if (c.partition !== undefined) ident(c.partition, `${at}.partition`);
  const map = c.partition_map;
  if (
    map !== undefined &&
    (!isObj(map) || Object.values(map).some((v) => typeof v !== "string"))
  )
    throw new AuthoringError(
      "spec.partition",
      "partition_map must map names to names",
      at,
    );
  const expose = c.expose;
  if (
    expose !== undefined &&
    (!Array.isArray(expose) ||
      expose.some(
        (e) =>
          !isObj(e) || typeof e.region !== "string" || typeof e.as !== "string",
      ))
  )
    throw new AuthoringError(
      "spec.bad-expose",
      "expose must be a list of {region, as}",
      at,
    );
  return {
    key,
    ...(c.use !== undefined ? { use: c.use as string } : {}),
    ...(isObj(c.parameters) ? { parameters: c.parameters } : {}),
    ...(typeof c.variant === "string" ? { variant: c.variant } : {}),
    ...(isObj(c.inline) ? { inline: c.inline } : {}),
    ...(isObj(c.place) ? { place: c.place } : {}),
    ...(c.position_cm !== undefined
      ? { positionCm: requireVec(c.position_cm, `${at}.position_cm`) }
      : {}),
    ...(c.quarter_turns !== undefined
      ? { quarterTurns: requireVec(c.quarter_turns, `${at}.quarter_turns`) }
      : {}),
    ...(attach ? { attach } : {}),
    ...(typeof c.partition === "string" ? { partition: c.partition } : {}),
    ...(map ? { partitionMap: map as Record<string, string> } : {}),
    ...(expose ? { expose: expose as { region: string; as: string }[] } : {}),
    ...(isObj(c.intent) ? { intent: c.intent } : {}),
  };
}

/** Parse a component spec JSON object (after parameter substitution). */
export function parseComponent(
  spec: Json,
  vocab: Vocabulary,
  at: string,
): ParsedComponent {
  if (!isObj(spec))
    throw new AuthoringError(
      "spec.not-object",
      "component spec must be an object",
      at,
    );
  for (const k of Object.keys(spec))
    if (!COMPONENT_KEYS.has(k))
      throw new AuthoringError(
        "spec.unknown-field",
        `unknown component field '${k}'`,
        at,
      );
  const list = (v: unknown, what: string): unknown[] => {
    if (v === undefined) return [];
    if (!Array.isArray(v))
      throw new AuthoringError("spec.not-list", `${what} must be a list`, at);
    return v;
  };
  const pieces = list(spec.pieces, "pieces").map((p, i) =>
    parsePiece(p, `${at}.pieces[${i}]`),
  );
  const voxels: VoxelRef[] = list(spec.voxels, "voxels").map((g, i) => {
    if (
      !isObj(g) ||
      typeof g.ref !== "string" ||
      !/^[^#]+#[A-Za-z][A-Za-z0-9_]*$/.test(g.ref)
    )
      throw new AuthoringError(
        "spec.bad-voxels",
        "voxels entries need {key, ref: 'path.voxel#geometryName'}",
        `${at}.voxels[${i}]`,
      );
    for (const k of Object.keys(g))
      if (k !== "key" && k !== "ref")
        throw new AuthoringError(
          "spec.unknown-field",
          `unknown voxels field '${k}'`,
          `${at}.voxels[${i}]`,
        );
    return { key: ident(g.key, `${at}.voxels[${i}].key`), ref: g.ref };
  });
  const regions = list(spec.regions, "regions").map((r, i) =>
    parseRegion(r, `${at}.regions[${i}]`, vocab),
  );
  const children = list(spec.children, "children").map((c, i) =>
    parseChild(c, `${at}.children[${i}]`),
  );
  const effects = list(spec.effects, "effects").map((e, i): EffectUse => {
    if (!isObj(e) || typeof e.region !== "string" || typeof e.use !== "string")
      throw new AuthoringError(
        "spec.bad-effect",
        "effects need {region, use, parameters?}",
        `${at}.effects[${i}]`,
      );
    return {
      region: e.region,
      use: e.use,
      ...(isObj(e.parameters) ? { parameters: e.parameters } : {}),
    };
  });
  const partitions = list(spec.partitions, "partitions").map(
    (p, i): PartitionDef => {
      if (!isObj(p) || !Number.isSafeInteger(p.priority))
        throw new AuthoringError(
          "spec.bad-partition",
          "partitions need {name, priority}",
          `${at}.partitions[${i}]`,
        );
      return {
        name: ident(p.name, `${at}.partitions[${i}].name`),
        priority: p.priority as number,
      };
    },
  );
  const keys = new Set<string>();
  for (const k of [...pieces.map((p) => p.key), ...voxels.map((g) => g.key)]) {
    if (keys.has(k))
      throw new AuthoringError(
        "spec.duplicate-key",
        `piece/voxels key '${k}' is used twice`,
        at,
      );
    keys.add(k);
  }
  const ckeys = new Set<string>();
  for (const c of children) {
    if (ckeys.has(c.key))
      throw new AuthoringError(
        "spec.duplicate-key",
        `child key '${c.key}' is used twice among siblings`,
        at,
      );
    ckeys.add(c.key);
  }
  const rkeys = new Set<string>();
  for (const r of regions) {
    if (rkeys.has(r.id))
      throw new AuthoringError(
        "spec.duplicate-region",
        `region id '${r.id}' is used twice`,
        at,
      );
    rkeys.add(r.id);
  }
  let envelope: ParsedComponent["envelope"];
  if (spec.envelope !== undefined) {
    const e = spec.envelope;
    if (!isObj(e))
      throw new AuthoringError(
        "spec.bad-envelope",
        "envelope needs {min_cm, size_cm}",
        at,
      );
    const mn = vec(e.min_cm, `${at}.envelope.min_cm`, [0, 0, 0]);
    const sz = requireVec(e.size_cm, `${at}.envelope.size_cm`);
    const b = boxOf(mn, sz);
    envelope = { min: b.min, max: b.max };
  }
  const props = isObj(spec.properties) ? spec.properties : {};
  for (const [k, v] of Object.entries(props))
    if (
      !(
        typeof v === "string" ||
        typeof v === "number" ||
        typeof v === "boolean"
      )
    )
      throw new AuthoringError(
        "spec.bad-property",
        `property '${k}' must be a scalar`,
        at,
      );
  return {
    parameters: list(spec.parameters, "parameters") as ParamSpec[],
    variants: isObj(spec.variants)
      ? (spec.variants as Record<string, Obj>)
      : {},
    pieces,
    voxels,
    regions,
    children,
    effects,
    partitions,
    ...(envelope ? { envelope } : {}),
    ...(typeof spec.partition === "string"
      ? { partition: ident(spec.partition, `${at}.partition`) }
      : {}),
    ...(isObj(spec.intent) ? { intent: spec.intent } : {}),
    properties: props as Record<string, string | number | boolean>,
  };
}
