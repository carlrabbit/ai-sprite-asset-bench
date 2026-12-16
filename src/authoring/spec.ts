// Runtime validation of typed component definitions (type-correct input is still checked), with
// precise diagnostics, into the frame-based form the resolver works on.

import type {
  ChildInput,
  EffectInput,
  GeometryUse,
  Materials,
  ModelSpec,
  PieceInput,
  RegionInput,
} from "../author/physical";
import { type GeometryDef, isDef, type MaterialInput } from "../author/values";
import {
  boxOf,
  frameOf,
  regionRot,
  requireVec,
  upFront,
  type V3,
} from "./spatial";
import {
  AuthoringError,
  CELL_SIZES,
  type CellCm,
  type ComponentGeometry,
  type Json,
  type RegionKind,
  type RegionSpec,
} from "./types";
import type { Vocabulary } from "./vocab";

export const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const KEY = /^[A-Za-z0-9_-]+$/;

export interface ParsedPiece {
  readonly key: string;
  readonly box: ReturnType<typeof boxOf>;
  readonly material: MaterialInput;
  readonly cellCm?: CellCm;
}
export interface PartitionDef {
  readonly name: string;
  readonly priority: number;
}
export interface ParsedComponent {
  readonly pieces: readonly ParsedPiece[];
  readonly voxels: readonly GeometryUse[];
  readonly built?: ComponentGeometry;
  readonly regions: readonly RegionSpec[];
  readonly envelope?: { min: V3; max: V3 };
  readonly children: readonly ChildInput[];
  readonly effects: readonly EffectInput[];
  readonly partitions: readonly PartitionDef[];
  readonly partition?: string;
  readonly intent?: Record<string, Json>;
  readonly properties: Readonly<Record<string, string | number | boolean>>;
  readonly materials: Materials;
}

const COMPONENT_KEYS = new Set([
  "pieces",
  "geometry",
  "built",
  "regions",
  "envelope",
  "children",
  "effects",
  "partitions",
  "partition",
  "intent",
  "properties",
  "materials",
]);
const CHILD_KEYS = new Set([
  "key",
  "use",
  "parameters",
  "variant",
  "materials",
  "inline",
  "place",
  "positionCm",
  "quarterTurns",
  "orientation",
  "attach",
  "partition",
  "partitionMap",
  "expose",
  "intent",
]);

const ident = (v: unknown, what: string): string => {
  if (typeof v !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(v))
    throw new AuthoringError(
      "spec.bad-identifier",
      `${what} must be an identifier (letters, digits, underscore); got ${JSON.stringify(v)}`,
    );
  return v;
};

function fields(
  v: unknown,
  known: ReadonlySet<string> | readonly string[],
  what: string,
  code: string,
  at: string,
): Record<string, unknown> {
  if (!isObj(v))
    throw new AuthoringError(code, `${what} must be an object`, at);
  const set = known instanceof Set ? known : new Set(known as string[]);
  for (const k of Object.keys(v))
    if (!set.has(k) && v[k] !== undefined)
      throw new AuthoringError(
        "spec.unknown-field",
        `unknown ${what} field '${k}'`,
        at,
      );
  return v;
}

export function parseRegion(
  input: RegionInput,
  at: string,
  vocab: Vocabulary,
): RegionSpec {
  const r = fields(
    input,
    [
      "id",
      "kind",
      "role",
      "positionCm",
      "minCm",
      "quarterTurns",
      "frame",
      "sizeCm",
      "support",
      "stepCm",
      "targets",
    ],
    "region",
    "spec.bad-region",
    at,
  ) as unknown as RegionInput;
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
  if (r.positionCm !== undefined && r.minCm !== undefined)
    throw new AuthoringError(
      "spec.bad-region",
      `region '${id}' gives both positionCm and minCm`,
      at,
    );
  const position = requireVec(
    r.positionCm ?? r.minCm ?? [0, 0, 0],
    `${at}.positionCm`,
  );
  if (r.frame !== undefined && r.quarterTurns !== undefined)
    throw new AuthoringError(
      "spec.bad-region",
      `region '${id}' gives both frame and quarterTurns`,
      at,
    );
  const turns = requireVec(r.quarterTurns ?? [0, 0, 0], `${at}.quarterTurns`);
  const named =
    r.frame === undefined ? null : upFront(r.frame, "xyz", `${at}.frame`);
  let size: V3;
  if (kind === "frame") size = [0, 0, 0];
  else if (kind === "box") {
    size = requireVec(r.sizeCm, `${at}.sizeCm`);
    if (size.some((s) => s <= 0))
      throw new AuthoringError(
        "spec.bad-region",
        `region '${id}' size must be positive`,
        at,
      );
  } else {
    const s: unknown = r.sizeCm;
    if (!Array.isArray(s) || s.length !== 2)
      throw new AuthoringError(
        "spec.bad-region",
        `region '${id}' sizeCm must be [width, height]`,
        at,
      );
    const w = requireVec([...s, 0], `${at}.sizeCm`);
    if (w[0] <= 0 || w[1] <= 0)
      throw new AuthoringError(
        "spec.bad-region",
        `region '${id}' size must be positive`,
        at,
      );
    size = [w[0], w[1], 0];
  }
  let stepCm: CellCm | undefined;
  if (r.stepCm !== undefined) {
    if (!CELL_SIZES.includes(r.stepCm))
      throw new AuthoringError(
        "spec.bad-step",
        `region '${id}' stepCm must be 100, 10 or 1`,
        at,
      );
    stepCm = r.stepCm;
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
    role,
    frame: named
      ? { r: regionRot(named.up, named.front), t: position }
      : frameOf(position, turns),
    size,
    ...(r.support === true ? { support: true } : {}),
    ...(stepCm ? { stepCm } : {}),
    ...(r.targets ? { targets: r.targets } : {}),
  };
}

export function parsePiece(input: PieceInput, at: string): ParsedPiece {
  const p = fields(
    input,
    ["key", "minCm", "sizeCm", "material", "cellCm"],
    "piece",
    "spec.bad-piece",
    at,
  ) as unknown as PieceInput;
  const size = requireVec(p.sizeCm, `${at}.sizeCm`);
  if (p.material === undefined || p.material === null)
    throw new AuthoringError("spec.bad-piece", "piece needs a material", at);
  if (p.cellCm !== undefined && !CELL_SIZES.includes(p.cellCm))
    throw new AuthoringError(
      "spec.bad-cell",
      "cellCm must be 100, 10 or 1",
      at,
    );
  return {
    key: ident(p.key, `${at}.key`),
    box: boxOf(requireVec(p.minCm ?? [0, 0, 0], `${at}.minCm`), size),
    material: p.material,
    ...(p.cellCm ? { cellCm: p.cellCm } : {}),
  };
}

export function parseChild(input: ChildInput, at: string): ChildInput {
  const c = fields(
    input,
    CHILD_KEYS,
    "child",
    "spec.bad-child",
    at,
  ) as unknown as ChildInput;
  const key = c.key;
  if (typeof key !== "string" || !KEY.test(key))
    throw new AuthoringError(
      "spec.bad-key",
      `child key must match [A-Za-z0-9_-]+; got ${JSON.stringify(key)}`,
      at,
    );
  const sources = (["use", "inline", "place"] as const).filter(
    (s) => c[s] !== undefined,
  );
  if (sources.length !== 1)
    throw new AuthoringError(
      "spec.child-source",
      `child '${key}' needs exactly one of use, inline, place (got ${sources.join(", ") || "none"})`,
      at,
    );
  if (
    c.attach !== undefined &&
    (c.positionCm !== undefined || c.quarterTurns !== undefined)
  )
    throw new AuthoringError(
      "spec.child-placement",
      `child '${key}' cannot both attach to a frame and give positionCm/quarterTurns`,
      at,
    );
  if (c.attach !== undefined) {
    const a = c.attach;
    if (!isObj(a) || typeof a.frame !== "string" || typeof a.to !== "string")
      throw new AuthoringError(
        "spec.bad-attach",
        "attach needs {frame, to}",
        at,
      );
    if (a.offsetCm) requireVec(a.offsetCm, `${at}.attach.offsetCm`);
  }
  if (c.positionCm !== undefined) requireVec(c.positionCm, `${at}.positionCm`);
  if (c.quarterTurns !== undefined)
    requireVec(c.quarterTurns, `${at}.quarterTurns`);
  if (c.orientation !== undefined) {
    if (c.quarterTurns !== undefined || c.attach !== undefined)
      throw new AuthoringError(
        "spec.child-placement",
        `child '${key}' gives orientation together with ${c.quarterTurns !== undefined ? "quarterTurns" : "attach"}`,
        at,
      );
    upFront(c.orientation, "xyz", `${at}.orientation`);
  }
  if (c.partition !== undefined && c.partitionMap !== undefined)
    throw new AuthoringError(
      "spec.partition",
      `child '${key}' gives both partition and partitionMap`,
      at,
    );
  if (c.partition !== undefined) ident(c.partition, `${at}.partition`);
  if (
    c.partitionMap !== undefined &&
    (!isObj(c.partitionMap) ||
      Object.values(c.partitionMap).some((v) => typeof v !== "string"))
  )
    throw new AuthoringError(
      "spec.partition",
      "partitionMap must map names to names",
      at,
    );
  if (
    c.expose !== undefined &&
    (!Array.isArray(c.expose) ||
      c.expose.some(
        (e) =>
          !isObj(e) || typeof e.region !== "string" || typeof e.as !== "string",
      ))
  )
    throw new AuthoringError(
      "spec.bad-expose",
      "expose must be a list of {region, as}",
      at,
    );
  return c;
}

/** Validate a component definition. */
export function parseComponent(
  input: ModelSpec,
  vocab: Vocabulary,
  at: string,
): ParsedComponent {
  const spec = fields(
    input,
    COMPONENT_KEYS,
    "component",
    "spec.not-object",
    at,
  ) as unknown as ModelSpec;
  const list = <T>(v: readonly T[] | undefined, what: string): readonly T[] => {
    if (v === undefined) return [];
    if (!Array.isArray(v))
      throw new AuthoringError("spec.not-list", `${what} must be a list`, at);
    return v;
  };
  const pieces = list(spec.pieces, "pieces").map((p, i) =>
    parsePiece(p, `${at}.pieces[${i}]`),
  );
  const voxels: GeometryUse[] = list(spec.geometry, "geometry").map((g, i) => {
    const use: GeometryUse = isDef(g)
      ? { key: (g as GeometryDef).key, geometry: g as GeometryDef }
      : (g as GeometryUse);
    if (!isDef(use?.geometry) || use.geometry.$def !== "geometry")
      throw new AuthoringError(
        "spec.bad-voxels",
        "geometry entries are geometry definitions or {key, geometry, materials?}",
        `${at}.geometry[${i}]`,
      );
    ident(use.key, `${at}.geometry[${i}].key`);
    return use;
  });
  const regions = list(spec.regions, "regions").map((r, i) =>
    parseRegion(r, `${at}.regions[${i}]`, vocab),
  );
  const children = list(spec.children, "children").map((c, i) =>
    parseChild(c, `${at}.children[${i}]`),
  );
  const effects = list(spec.effects, "effects").map((e, i) => {
    if (!isObj(e) || typeof e.region !== "string" || typeof e.use !== "string")
      throw new AuthoringError(
        "spec.bad-effect",
        "effects need {region, use, parameters?}",
        `${at}.effects[${i}]`,
      );
    return e;
  });
  const partitions = list(spec.partitions, "partitions").map((p, i) => {
    if (!isObj(p) || !Number.isSafeInteger(p.priority))
      throw new AuthoringError(
        "spec.bad-partition",
        "partitions need {name, priority}",
        `${at}.partitions[${i}]`,
      );
    return {
      name: ident(p.name, `${at}.partitions[${i}].name`),
      priority: p.priority,
    };
  });
  const unique = (ids: readonly string[], code: string, what: string): void => {
    const seen = new Set<string>();
    for (const k of ids) {
      if (seen.has(k))
        throw new AuthoringError(code, `${what} '${k}' is used twice`, at);
      seen.add(k);
    }
  };
  unique(
    [
      ...pieces.map((p) => p.key),
      ...voxels.map((g) => g.key),
      ...(spec.built?.pieces.map((p) => p.key) ?? []),
    ],
    "spec.duplicate-key",
    "piece/voxels key",
  );
  unique(
    children.map((c) => c.key),
    "spec.duplicate-key",
    "child key",
  );
  unique(
    [
      ...regions.map((r) => r.id),
      ...(spec.built?.regions.map((r) => r.id) ?? []),
    ],
    "spec.duplicate-region",
    "region id",
  );
  let envelope: ParsedComponent["envelope"];
  if (spec.envelope !== undefined) {
    const e = fields(
      spec.envelope,
      ["minCm", "sizeCm"],
      "envelope",
      "spec.bad-envelope",
      at,
    );
    const mn = requireVec(e.minCm ?? [0, 0, 0], `${at}.envelope.minCm`);
    const sz = requireVec(e.sizeCm, `${at}.envelope.sizeCm`);
    const b = boxOf(mn, sz);
    envelope = { min: b.min, max: b.max };
  }
  const props = spec.properties ?? {};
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
    pieces,
    voxels,
    ...(spec.built ? { built: spec.built } : {}),
    regions,
    children,
    effects,
    partitions,
    ...(envelope ? { envelope } : {}),
    ...(typeof spec.partition === "string"
      ? { partition: ident(spec.partition, `${at}.partition`) }
      : {}),
    ...(spec.intent ? { intent: spec.intent as Record<string, Json> } : {}),
    properties: props,
    materials: spec.materials ?? {},
  };
}
