// Turns typed definitions (and everything they reference) into the data-only declaration bundle.

import { AUTHORED_SOURCE, AuthoringError } from "../authoring/types";
import {
  BUNDLE_VERSION,
  type Bundle,
  type Declarations,
} from "../domain/declarations";
import { provenanceOf } from "./origin";
import {
  type CompositionDef,
  DOMAIN_KINDS,
  type DomainDef,
  type GeometryDef,
  isDef,
  isSlot,
  type MaterialDef,
  type MaterialInput,
  type Operation,
  type PhysicalAssetDef,
} from "./values";

export interface BundleOptions {
  /**
   * Resolves a material input (literal, library reference, slot or typed material) to the
   * `#RRGGBB` literal or typed material to declare.
   */
  readonly material?: (m: MaterialInput) => MaterialDef | string;
  /**
   * The logical source name of the module at `file`. With it, a definition is qualified by the
   * module that created it (generated definitions by the bundle's own source) and a definition of
   * unknown provenance is refused. Without it, every definition belongs to the bundle's source.
   */
  readonly locate?: (file: string) => string;
  /**
   * Name geometry after its content (`g<hash>__key`), so that equal configured geometry is one
   * declaration and different geometry never collides, whatever modules it came from.
   */
  readonly contentGeometry?: boolean;
}

/** FNV-1a, enough to give different configured geometry different, stable ids. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * The source name `def` is declared under when source qualification applies: the module that
 * created it, or `generated` for a definition the calling code generated itself.
 */
function qualifiedSource(
  def: { readonly $def: string; readonly key: string },
  locate: (file: string) => string,
  generated: string,
): string {
  const from = provenanceOf(def);
  if (from.kind === "module") return locate(from.file);
  if (from.kind === "generated") return generated;
  throw new AuthoringError(
    "source.missing-provenance",
    `the ${def.$def} definition '${def.key}' has no source provenance, so it cannot be qualified by its source: its module was evaluated before the authoring source loader was registered, or it was built at run time outside a module body. Start scripts and tests with 'bun --preload ai-sprite-asset-bench/author/register' (bunfig.toml: preload), load sources through the CLI or MCP selection, or build definitions your own code generates inside generatedDefinitions(() => ...)`,
    def.key,
  );
}

/**
 * The declaration source of a physical asset, which is lowered separately from the modules that
 * name it. It keeps the source identity of the asset definition under the reserved lowered-model
 * namespace, so equal local keys of different modules stay different assets. Composition bundling
 * and lowering both use this, so they name the same asset.
 */
export function physicalSource(
  def: PhysicalAssetDef,
  locate: BundleOptions["locate"],
): string {
  if (!locate) return AUTHORED_SOURCE;
  return qualifiedSource(
    def,
    (file) => `${AUTHORED_SOURCE}/${locate(file)}`,
    AUTHORED_SOURCE,
  );
}

/** The declaration id of a lowered physical asset. */
export const physicalAssetId = (
  def: PhysicalAssetDef,
  locate: BundleOptions["locate"],
): string => `${physicalSource(def, locate)}#${def.key}`;

export class Bundler {
  private readonly out = new Map<string, Declarations>();
  private readonly seen = new Map<object, string>();
  private readonly walking = new Set<object>();

  constructor(
    private readonly source: string,
    private readonly options: BundleOptions = {},
  ) {}

  declarations(): Declarations[] {
    return [...this.out.values()];
  }

  private sourceOf(d: DomainDef): string {
    return this.options.locate
      ? qualifiedSource(d, this.options.locate, this.source)
      : this.source;
  }

  private put(d: Declarations): string {
    const have = this.out.get(d.id);
    if (have === undefined) this.out.set(d.id, d);
    else if (JSON.stringify(have) !== JSON.stringify(d))
      throw new AuthoringError(
        "source.conflicting-key",
        `two different definitions use the key '${d.id.slice(d.id.lastIndexOf("#") + 1)}'; give them distinct keys`,
        this.source,
      );
    return d.id;
  }

  private material(m: MaterialInput): string {
    const v: MaterialInput = this.options.material?.(m) ?? m;
    if (isDef(v)) return this.add(v as MaterialDef);
    if (isSlot(v))
      throw new AuthoringError(
        "source.unbound-slot",
        `material slot '${v.$slot}' has no assignment; assign it in the model's 'materials'`,
        this.source,
      );
    return /^#[0-9a-fA-F]{6}$/.test(v as string)
      ? (v as string).toUpperCase()
      : (v as string);
  }

  private operation(o: Operation): unknown {
    switch (o.op) {
      case "fill":
      case "point":
        return { ...o, material: this.material(o.material) };
      case "replace":
        return {
          ...o,
          from: this.material(o.from),
          to: this.material(o.to),
        };
      case "include":
        return { ...o, geometry: this.add(o.geometry) };
      default:
        return o;
    }
  }

  private geometry(g: GeometryDef, id: string): unknown {
    const palette = g.palette
      ? Object.fromEntries(
          Object.entries(g.palette).map(([s, m]) => [s, this.material(m)]),
        )
      : undefined;
    return {
      kind: "geometry",
      id,
      size: g.size,
      cellCm: g.cellCm,
      ...(g.originCm ? { originCm: g.originCm } : {}),
      ...(palette ? { palette } : {}),
      operations: g.operations.map((o) => this.operation(o)),
    };
  }

  /** Declares `d` and its dependencies; returns its qualified id. */
  add(d: DomainDef): string {
    const known = this.seen.get(d);
    if (known !== undefined) return known;
    if (!isDef(d) || !DOMAIN_KINDS.has(d.$def))
      throw new AuthoringError(
        "source.not-a-definition",
        "expected a typed definition created by the authoring API",
        this.source,
      );
    if (typeof d.key !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(d.key))
      throw new AuthoringError(
        "source.bad-key",
        `definition key must be an identifier; got ${JSON.stringify(d.key)}`,
        this.source,
      );
    if (this.walking.has(d))
      throw new AuthoringError(
        "ref.cycle",
        `definitions reference each other in a cycle at '${d.key}'`,
        this.source,
      );
    this.walking.add(d);
    const source = this.sourceOf(d);
    let id = `${source}#${d.key}`;
    let decl = this.build(d, id) as Declarations;
    if (d.$def === "geometry" && this.options.contentGeometry) {
      // includes are already named by their content, so this covers the whole closure
      id = `${source}#g${hash(JSON.stringify({ ...decl, id: "" }))}__${d.key}`;
      decl = { ...decl, id } as Declarations;
    }
    this.walking.delete(d);
    this.seen.set(d, id);
    // a JSON round trip drops undefined fields and proves the value is plain data
    return this.put(JSON.parse(JSON.stringify(decl)) as Declarations);
  }

  private build(d: DomainDef, id: string): unknown {
    const { $def: kind, key: _key, ...rest } = d;
    const base = { kind, id, ...rest };
    switch (d.$def) {
      case "material":
        return base;
      case "geometry":
        return this.geometry(d, id);
      case "rig_contract":
        return base;
      case "rig":
        return { ...base, contract: this.add(d.contract) };
      case "appearance": {
        const rig = this.add(d.rig);
        const parts = (ps: NonNullable<(typeof d.layers)[number]["parts"]>) =>
          ps.map((p) => ({ ...p, geometry: this.add(p.geometry) }));
        return {
          ...base,
          rig,
          layers: d.layers.map((l) => ({
            ...l,
            ...(l.parts ? { parts: parts(l.parts) } : {}),
            ...(l.sublayers
              ? {
                  sublayers: l.sublayers.map((s) => ({
                    name: s.name,
                    parts: parts(s.parts),
                  })),
                }
              : {}),
          })),
        };
      }
      case "asset":
        return { ...base, appearance: this.add(d.appearance) };
      case "pose":
        return { ...base, contract: this.add(d.contract) };
      case "animation":
        return {
          ...base,
          contract: this.add(d.contract),
          ...(d.basePose ? { basePose: this.add(d.basePose) } : {}),
        };
      case "composition":
        return {
          ...base,
          instances: d.instances.map((i) => ({
            ...i,
            // a physical asset is lowered separately; the composition names the lowered id
            asset:
              i.asset.$def === "physical"
                ? physicalAssetId(i.asset, this.options.locate)
                : this.add(i.asset),
            ...(i.pose ? { pose: this.add(i.pose) } : {}),
            ...(i.play
              ? {
                  play: {
                    start: i.play.start,
                    animation: this.add(i.play.animation),
                  },
                }
              : {}),
          })),
        };
      case "production":
        return { ...base, projection: "orthographic" };
    }
  }
}

/** Plain records and module namespaces (whose prototype is not Object.prototype). */
const isRecord = (v: unknown): v is object =>
  typeof v === "object" &&
  v !== null &&
  (Object.getPrototypeOf(v) === Object.prototype ||
    Object.getPrototypeOf(v) === null ||
    Object.prototype.toString.call(v) === "[object Module]");

/** Every domain definition reachable from a module export: a definition, a list or a record. */
export function definitionsIn(value: unknown): DomainDef[] {
  const out: DomainDef[] = [];
  const visit = (v: unknown, depth: number): void => {
    if (isDef(v)) {
      if (DOMAIN_KINDS.has(v.$def)) out.push(v as DomainDef);
    } else if (depth < 3 && Array.isArray(v))
      for (const x of v) visit(x, depth + 1);
    else if (depth < 3 && isRecord(v))
      for (const x of Object.values(v)) visit(x, depth + 1);
  };
  visit(value, 0);
  return out;
}

/** The bundle of the given definitions, qualified by the logical source name. */
export function bundleOf(
  source: string,
  defs: readonly DomainDef[],
  options?: BundleOptions,
): Bundle {
  const b = new Bundler(source, options);
  for (const d of defs) b.add(d);
  return {
    version: BUNDLE_VERSION,
    entries: [source],
    declarations: b.declarations(),
  };
}

/** Union of bundles; the same id with different content is an error. */
export function mergeBundles(bundles: readonly Bundle[]): Bundle {
  const out = new Map<string, Declarations>();
  const entries: string[] = [];
  for (const b of bundles) {
    for (const e of b.entries) if (!entries.includes(e)) entries.push(e);
    for (const d of b.declarations) {
      const have = out.get(d.id);
      if (have === undefined) out.set(d.id, d);
      else if (JSON.stringify(have) !== JSON.stringify(d))
        throw new AuthoringError(
          "source.conflicting-key",
          `'${d.id}' is declared differently by two sources`,
        );
    }
  }
  return {
    version: BUNDLE_VERSION,
    entries,
    declarations: [...out.values()],
  };
}

/**
 * Every physical asset reachable from a module export: exported directly (or in a list/record) or
 * instanced by an exported composition.
 */
export function physicalAssetsIn(value: unknown): PhysicalAssetDef[] {
  const out = new Set<PhysicalAssetDef>();
  const visit = (v: unknown, depth: number): void => {
    if (isDef(v)) {
      if (v.$def === "physical") out.add(v as PhysicalAssetDef);
      else if (v.$def === "composition")
        for (const i of (v as CompositionDef).instances) visit(i.asset, 0);
    } else if (depth < 3 && Array.isArray(v))
      for (const x of v) visit(x, depth + 1);
    else if (depth < 3 && isRecord(v))
      for (const x of Object.values(v)) visit(x, depth + 1);
  };
  visit(value, 0);
  return [...out];
}
