// Geometry: template/instance/concrete resolution with caller-vs-template binding scope,
// static template checks, and deterministic discrete voxel evaluation.

import { type Ctx, inlineMaterial } from "./context";
import type { DiagnosticExtras, Span } from "./diagnostics";
import type { Vec3 } from "./math";
import type {
  GeometryParameter,
  MaterialIdentity,
  ParamValue,
  ResolvedGeometry,
  ResolvedPalette,
} from "./model";
import type {
  Axis,
  BoxNode,
  GeometryNode,
  MatSlot,
  NumSlot,
  OperationNode,
  PaletteEntryNode,
  RegionSel,
} from "./syntax";
import { VolumeBuilder, type VoxelVolume } from "./volume";
import type { Found } from "./workspace";

// ---- resolved (symbolic) geometry definitions ----------------------------------------------

interface PSlot {
  readonly param: string;
  readonly span: Span;
}
type NSlot = number | PSlot;
type MSlot = MaterialIdentity | PSlot;
type N3 = readonly [NSlot, NSlot, NSlot];
interface RBox {
  readonly from: N3;
  readonly to: N3;
  readonly span: Span;
}
type RRegion = "all" | RBox;
interface RSlice {
  readonly from: number;
  readonly to: number;
  readonly span: Span;
  readonly rows: readonly { readonly text: string; readonly span: Span }[];
}
type ROp = (
  | {
      readonly kind: "fill";
      readonly material: MSlot;
      readonly region: RRegion;
    }
  | { readonly kind: "point"; readonly material: MSlot; readonly at: N3 }
  | { readonly kind: "remove"; readonly region: RRegion }
  | {
      readonly kind: "replace";
      readonly from: MSlot;
      readonly to: MSlot;
      readonly region: RRegion;
    }
  | { readonly kind: "include"; readonly geometry: string; readonly at: N3 }
  | {
      readonly kind: "repeat";
      readonly region: RBox;
      readonly offset: N3;
      readonly count: NSlot;
    }
  | {
      readonly kind: "mirror";
      readonly region: RBox;
      readonly axis: Axis;
      readonly at: NSlot;
    }
  | {
      readonly kind: "slices";
      readonly axis: Axis;
      readonly slices: readonly RSlice[];
    }
) & { readonly span: Span };

interface RBody {
  readonly size: N3;
  readonly density: NSlot;
  readonly origin: N3;
  readonly palette: ReadonlyMap<string, MSlot> | null;
  readonly ops: readonly ROp[];
}

export interface GeomDef {
  readonly id: string;
  readonly doc: string;
  readonly node: GeometryNode;
  readonly form: "concrete" | "template" | "instance";
  readonly params: readonly GeometryParameter[];
  readonly body: RBody | null;
  readonly use: {
    readonly template: string;
    readonly bindings: ReadonlyMap<string, ParamValue>;
    readonly span: Span;
  } | null;
}

export function geometryFormOf(
  node: GeometryNode,
): "concrete" | "template" | "instance" {
  if (node.fields.some((f) => f.kind === "use")) return "instance";
  if (node.fields.some((f) => f.kind === "parameters")) return "template";
  return "concrete";
}

const AXES: readonly Axis[] = ["x", "y", "z"];
const axisIndex = (a: Axis): number => AXES.indexOf(a);

class GeoFail extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly span: Span,
    readonly extras: DiagnosticExtras = {},
    readonly member?: string,
  ) {
    super(message);
  }
}
/** The failure was already reported where it occurred (a dependency). */
class GeoSkip extends Error {}

// ---- palettes ------------------------------------------------------------------------------

export function resolvePalette(
  ctx: Ctx,
  found: Found<"palette">,
): ResolvedPalette | undefined {
  return ctx.cached(found.id, () => {
    const node = found.node;
    const seen = new Map<string, Span>();
    const entries: { symbol: string; material: MaterialIdentity }[] = [];
    let ok = true;
    for (const e of node.entries) {
      if (e.symbol === ".") {
        ctx.error(
          "geometry.palette-dot",
          "'.' is reserved for the empty cell and cannot be defined in a palette",
          e.symbolSpan,
          {
            declaration: found.id,
          },
        );
        ok = false;
        continue;
      }
      const prior = seen.get(e.symbol);
      if (prior) {
        ctx.error(
          "geometry.palette-duplicate",
          `palette symbol '${e.symbol}' is defined twice`,
          e.symbolSpan,
          {
            declaration: found.id,
            related: [{ message: "first definition", span: prior }],
          },
        );
        ok = false;
        continue;
      }
      seen.set(e.symbol, e.symbolSpan);
      let material: MaterialIdentity | undefined;
      if (e.value.kind === "color")
        material = inlineMaterial(e.value.color.value);
      else if (e.value.kind === "ref") {
        const m = ctx.lookup(
          found.doc,
          e.value.ref,
          "material",
          `palette entry '${e.symbol}'`,
          {
            declaration: found.id,
          },
        );
        if (m) material = ctx.material(m).identity;
      }
      if (!material) {
        ok = false;
        continue;
      }
      entries.push({ symbol: e.symbol, material });
    }
    if (!ok) return undefined;
    return {
      kind: "palette",
      id: found.id,
      name: node.name.name,
      document: found.doc,
      span: node.name.span,
      entries,
    } satisfies ResolvedPalette;
  });
}

// ---- definition resolution -----------------------------------------------------------------

export function geometryDef(
  ctx: Ctx,
  found: Found<"geometry">,
): GeomDef | undefined {
  return ctx.cached(`def:${found.id}`, () => buildDef(ctx, found));
}

function buildDef(ctx: Ctx, found: Found<"geometry">): GeomDef | undefined {
  const node = found.node;
  const id = found.id;
  const doc = found.doc;
  const declared = { declaration: id };
  let ok = true;
  const fail = (
    code: string,
    message: string,
    span: Span,
    extras: DiagnosticExtras = {},
  ): void => {
    ctx.error(code, message, span, { ...declared, ...extras });
    ok = false;
  };

  const fieldsOf = <K extends GeometryNode["fields"][number]["kind"]>(
    kind: K,
  ) =>
    node.fields.filter(
      (f): f is Extract<GeometryNode["fields"][number], { kind: K }> =>
        f.kind === kind,
    );
  const once = <T extends { span: Span }>(
    list: readonly T[],
    name: string,
  ): T | undefined => {
    if (list.length > 1) {
      fail(
        "decl.duplicate-field",
        `'${name}' may appear only once in a geometry`,
        (list[1] as T).span,
        {
          related: [{ message: `first '${name}'`, span: (list[0] as T).span }],
        },
      );
    }
    return list[0];
  };

  const form = geometryFormOf(node);
  const params = fieldsOf("parameters");
  const uses = fieldsOf("use");
  if (params.length > 0 && uses.length > 0) {
    fail(
      "geometry.params-and-use",
      "'parameters' and 'use' are mutually exclusive (a geometry is a template or an instance, not both)",
      (uses[0] ?? node).span,
    );
  }

  // ---- instance form
  if (uses.length > 0) {
    const use = once(uses, "use");
    const forbidden = node.fields.filter(
      (f) => !["use", "parameters"].includes(f.kind),
    );
    for (const f of forbidden) {
      fail(
        "geometry.use-exclusive",
        `an instantiated geometry has only a 'use' block; '${f.kind}' belongs to the template`,
        f.span,
      );
    }
    if (!use) return undefined;
    const t = ctx.lookup(
      doc,
      use.ref,
      "geometry",
      "'use' (geometry template)",
      declared,
    );
    if (!t) return undefined;
    // Cheap checks before recursive expansion: a target that is being built right now closes a
    // cycle (self-use or mutual use), and a target that is syntactically not a template can
    // never be instantiated, so neither needs (or may) be expanded.
    const cycle = ctx.cycleThrough(`def:${t.id}`);
    if (cycle) {
      const chain = cycle.map((c) => c.replace(/^def:/, ""));
      fail(
        "ref.cycle",
        `geometry expansion cycle: ${chain.join(" -> ")}`,
        use.ref.span,
        { expected: "an acyclic 'use' chain", actual: chain.join(" -> ") },
      );
      return undefined;
    }
    const targetForm = geometryFormOf(t.node);
    const tdef = targetForm === "template" ? geometryDef(ctx, t) : undefined;
    if (targetForm === "template" && !tdef) return undefined;
    if (!tdef) {
      fail(
        "geometry.not-template",
        `'${use.ref.alias ? `${use.ref.alias}.` : ""}${use.ref.name}' is not a template (it declares no 'parameters'), so it cannot be instantiated with 'use'`,
        use.ref.span,
        {
          expected: "a geometry template",
          actual:
            targetForm === "instance"
              ? "an instantiated geometry"
              : "a concrete geometry",
        },
      );
      return undefined;
    }
    const bindings = new Map<string, ParamValue>();
    const given = new Map<string, Span>();
    for (const b of use.bindings) {
      const p = tdef.params.find((x) => x.name === b.name.name);
      if (!p) {
        fail(
          "param.unknown-binding",
          `template '${t.node.name.name}' has no parameter '${b.name.name}'`,
          b.name.span,
          {
            expected: tdef.params.map((x) => x.name).join(", "),
          },
        );
        continue;
      }
      if (given.has(p.name)) {
        fail(
          "param.duplicate-binding",
          `parameter '${p.name}' is bound more than once`,
          b.name.span,
          {
            related: [
              { message: "first binding", span: given.get(p.name) ?? null },
            ],
          },
        );
        continue;
      }
      given.set(p.name, b.name.span);
      const v = b.value;
      if (p.type === "material") {
        if (v.kind === "num") {
          fail(
            "param.type",
            `parameter '${p.name}' is a material; bind a material name, not a number`,
            v.span,
            { expected: "material", actual: String(v.value) },
          );
          continue;
        }
        // Caller scope: a named material binding resolves in THIS (the instantiating) document.
        const m = ctx.lookup(
          doc,
          v.ref,
          "material",
          `binding of parameter '${p.name}'`,
          declared,
        );
        if (m) bindings.set(p.name, ctx.material(m).identity);
        else ok = false;
      } else {
        if (v.kind !== "num") {
          fail(
            "param.type",
            `parameter '${p.name}' is ${p.type === "integer" ? "an integer" : "a number"}; bind a numeric literal`,
            v.ref.span,
            { expected: p.type, actual: v.ref.name },
          );
          continue;
        }
        if (p.type === "integer" && !v.integer) {
          fail(
            "param.type",
            `parameter '${p.name}' is an integer; ${v.value} is not (a number is not accepted for an integer parameter)`,
            v.span,
            { expected: "integer", actual: String(v.value) },
          );
          continue;
        }
        bindings.set(p.name, v.value);
      }
    }
    const missing = tdef.params
      .filter((p) => !given.has(p.name))
      .map((p) => p.name);
    if (missing.length > 0) {
      fail(
        "param.missing",
        `unbound parameter${missing.length > 1 ? "s" : ""} of template '${t.node.name.name}': ${missing.join(", ")}`,
        use.ref.span,
        {
          expected: tdef.params.map((x) => x.name).join(", "),
          actual: [...given.keys()].join(", ") || "(none)",
        },
      );
    }
    if (!ok) return undefined;
    return {
      id,
      doc,
      node,
      form: "instance",
      params: [],
      body: null,
      use: { template: t.id, bindings, span: use.span },
    };
  }

  // ---- template / concrete form
  const paramTypes = new Map<string, GeometryParameter["type"]>();
  const parameters: GeometryParameter[] = [];
  const pf = once(params, "parameters");
  for (const p of pf?.params ?? []) {
    if (paramTypes.has(p.name.name)) {
      fail(
        "param.duplicate",
        `parameter '${p.name.name}' is declared twice`,
        p.name.span,
      );
      continue;
    }
    paramTypes.set(p.name.name, p.type);
    parameters.push({ name: p.name.name, type: p.type });
  }

  const checkParam = (
    s: Extract<NumSlot | MatSlot, { kind: "param" }>,
  ): PSlot | undefined => {
    const declaredType = paramTypes.get(s.name);
    if (declaredType === undefined) {
      fail(
        "param.unknown",
        form === "template"
          ? `unknown parameter '$${s.name}'`
          : `'$${s.name}' used but this geometry declares no 'parameters' (only templates may use parameters)`,
        s.span,
        {
          expected:
            [...paramTypes.keys()].map((n) => `$${n}`).join(", ") ||
            "no parameters",
        },
      );
      return undefined;
    }
    const compatible =
      s.expects === "number"
        ? declaredType === "integer" || declaredType === "number"
        : declaredType === s.expects;
    if (!compatible) {
      fail(
        "param.type",
        `parameter '$${s.name}' is ${declaredType} but this position requires ${s.expects}`,
        s.span,
        {
          expected: s.expects,
          actual: declaredType,
        },
      );
      return undefined;
    }
    return { param: s.name, span: s.span };
  };
  const num = (s: NumSlot): NSlot | undefined =>
    s.kind === "num" ? s.value : checkParam(s);
  const n3 = (v: readonly [NumSlot, NumSlot, NumSlot]): N3 | undefined => {
    const r = [num(v[0]), num(v[1]), num(v[2])];
    return r.every((x) => x !== undefined) ? (r as unknown as N3) : undefined;
  };
  const mat = (s: MatSlot, what: string): MSlot | undefined => {
    if (s.kind === "param") return checkParam(s);
    const m = ctx.lookup(doc, s.ref, "material", what, declared);
    if (!m) {
      ok = false;
      return undefined;
    }
    return ctx.material(m).identity;
  };

  const size = once(fieldsOf("size"), "size");
  const density = once(fieldsOf("density"), "density");
  const origin = once(fieldsOf("origin"), "origin");
  if (!size)
    fail(
      "decl.missing-field",
      `geometry '${node.name.name}' requires 'size'`,
      node.name.span,
    );
  if (!density)
    fail(
      "decl.missing-field",
      `geometry '${node.name.name}' requires 'density'`,
      node.name.span,
    );

  // palette: at most one, shared or inline
  const sharedPal = fieldsOf("palette_ref");
  const inlinePal = fieldsOf("palette_inline");
  const palFields = [...sharedPal, ...inlinePal];
  if (palFields.length > 1) {
    fail(
      "decl.duplicate-field",
      "a geometry has at most one palette (shared or inline)",
      (palFields[1] ?? node).span,
      {
        related: [
          { message: "first palette", span: (palFields[0] ?? node).span },
        ],
      },
    );
  }
  let palette: Map<string, MSlot> | null = null;
  const addEntries = (
    entries: readonly PaletteEntryNode[],
  ): Map<string, MSlot> => {
    const m = new Map<string, MSlot>();
    for (const e of entries) {
      if (e.symbol === ".") {
        fail(
          "geometry.palette-dot",
          "'.' is reserved for the empty cell and cannot be defined in a palette",
          e.symbolSpan,
        );
        continue;
      }
      if (m.has(e.symbol)) {
        fail(
          "geometry.palette-duplicate",
          `palette symbol '${e.symbol}' is defined twice`,
          e.symbolSpan,
        );
        continue;
      }
      let v: MSlot | undefined;
      if (e.value.kind === "color") v = inlineMaterial(e.value.color.value);
      else v = mat(e.value, `inline palette entry '${e.symbol}'`);
      if (v) m.set(e.symbol, v);
    }
    return m;
  };
  const sp = sharedPal[0];
  const ip = inlinePal[0];
  if (sp && (!ip || sp.span.line < ip.span.line)) {
    const p = ctx.lookup(doc, sp.ref, "palette", "geometry palette", declared);
    const rp = p ? resolvePalette(ctx, p) : undefined;
    if (rp) palette = new Map(rp.entries.map((e) => [e.symbol, e.material]));
    else ok = false;
  } else if (ip) palette = addEntries(ip.entries);

  // operations
  const ops: ROp[] = [];
  const region = (r: RegionSel): RRegion | undefined => {
    if (r.kind === "all") return "all";
    return box(r);
  };
  const box = (b: BoxNode): RBox | undefined => {
    const from = n3(b.from);
    const to = n3(b.to);
    return from && to ? { from, to, span: b.span } : undefined;
  };
  for (const f of node.fields) {
    const op = f as OperationNode;
    switch (op.kind) {
      case "fill": {
        const m = mat(op.material, "'fill'");
        const r = region(op.region);
        if (m && r)
          ops.push({ kind: "fill", material: m, region: r, span: op.span });
        else ok = false;
        break;
      }
      case "point": {
        const m = mat(op.material, "'point'");
        const at = n3(op.at);
        if (m && at)
          ops.push({ kind: "point", material: m, at, span: op.span });
        else ok = false;
        break;
      }
      case "remove": {
        const r = region(op.region);
        if (r) ops.push({ kind: "remove", region: r, span: op.span });
        else ok = false;
        break;
      }
      case "replace": {
        const a = mat(op.from, "'replace' (source material)");
        const b = mat(op.to, "'replace' (target material)");
        const r = region(op.region);
        if (a && b && r)
          ops.push({
            kind: "replace",
            from: a,
            to: b,
            region: r,
            span: op.span,
          });
        else ok = false;
        break;
      }
      case "include": {
        const g = ctx.lookup(
          doc,
          op.geometry,
          "geometry",
          "'include'",
          declared,
        );
        const at = n3(op.at);
        if (!g || !at) {
          ok = false;
          break;
        }
        if (geometryFormOf(g.node) === "template") {
          fail(
            "geometry.include-template",
            `'include' requires concrete geometry; '${g.node.name.name}' is an unbound template (instantiate it with 'use' first)`,
            op.geometry.span,
            {
              expected: "concrete geometry",
              actual: "template",
            },
          );
          break;
        }
        ops.push({ kind: "include", geometry: g.id, at, span: op.span });
        break;
      }
      case "repeat": {
        const r = box(op.region);
        const off = n3(op.offset);
        const count = num(op.count);
        if (r && off && count !== undefined)
          ops.push({
            kind: "repeat",
            region: r,
            offset: off,
            count,
            span: op.span,
          });
        else ok = false;
        break;
      }
      case "mirror": {
        const r = box(op.region);
        const at = num(op.at);
        if (r && at !== undefined)
          ops.push({
            kind: "mirror",
            region: r,
            axis: op.axis,
            at,
            span: op.span,
          });
        else ok = false;
        break;
      }
      case "slices": {
        const slices: RSlice[] = op.slices.map((s) => ({
          from: s.from.value,
          to: s.to.value,
          span: s.span,
          rows: s.rows,
        }));
        ops.push({ kind: "slices", axis: op.axis, slices, span: op.span });
        break;
      }
      default:
        break;
    }
  }

  const sizeV = size ? n3(size.value) : undefined;
  const densV = density ? num(density.value) : undefined;
  const originV = origin ? n3(origin.value) : ([0, 0, 0] as N3);
  if (!ok || !sizeV || densV === undefined || !originV) return undefined;
  const def: GeomDef = {
    id,
    doc,
    node,
    form: form === "template" ? "template" : "concrete",
    params: parameters,
    body: { size: sizeV, density: densV, origin: originV, palette, ops },
    use: null,
  };
  if (def.form === "template" && !staticCheck(ctx, def)) return undefined;
  return def;
}

// ---- static checks of an unbound template (what can be decided without values) ----------------

function known(s: NSlot): number | undefined {
  return typeof s === "number" ? s : undefined;
}

function regionProblem(
  axis: string,
  from: number | undefined,
  to: number | undefined,
  size: number | undefined,
): { code: string; message: string } | undefined {
  if (from !== undefined && to !== undefined && from > to) {
    return {
      code: "geometry.region-order",
      message: `region is reversed on axis ${axis}: from ${from} to ${to} (ranges are inclusive and ordered)`,
    };
  }
  if (size !== undefined) {
    if (from !== undefined && (from < 0 || from >= size)) {
      return {
        code: "geometry.out-of-bounds",
        message: `region ${axis} index ${from} is outside the volume (valid 0..${size - 1})`,
      };
    }
    if (to !== undefined && (to < 0 || to >= size)) {
      return {
        code: "geometry.out-of-bounds",
        message: `region ${axis} index ${to} is outside the volume (valid 0..${size - 1})`,
      };
    }
  }
  return undefined;
}

function staticCheck(ctx: Ctx, def: GeomDef): boolean {
  const body = def.body as RBody;
  let ok = true;
  const fail = (
    code: string,
    message: string,
    span: Span,
    extras: DiagnosticExtras = {},
  ): void => {
    ctx.error(code, message, span, { declaration: def.id, ...extras });
    ok = false;
  };
  const sizes = body.size.map(known);
  sizes.forEach((s, i) => {
    if (s !== undefined && s < 1)
      fail(
        "geometry.size",
        `size ${AXES[i]} must be a positive integer (found ${s})`,
        def.node.fields.find((f) => f.kind === "size")?.span ??
          def.node.name.span,
      );
  });
  const d = known(body.density);
  if (d !== undefined && !(d > 0))
    fail(
      "geometry.density",
      `density must be positive (found ${d})`,
      def.node.fields.find((f) => f.kind === "density")?.span ??
        def.node.name.span,
    );
  const boxCheck = (b: RBox) => {
    for (let a = 0; a < 3; a++) {
      const p = regionProblem(
        AXES[a] as string,
        known(b.from[a] as NSlot),
        known(b.to[a] as NSlot),
        sizes[a],
      );
      if (p) fail(p.code, p.message, b.span);
    }
  };
  for (const op of body.ops) {
    switch (op.kind) {
      case "fill":
      case "remove":
      case "replace":
        if (op.region !== "all") boxCheck(op.region);
        break;
      case "repeat": {
        boxCheck(op.region);
        const c = known(op.count);
        if (c !== undefined && (c < 0 || !Number.isInteger(c)))
          fail(
            "geometry.repeat-count",
            `repeat count must be a nonnegative integer (found ${c})`,
            op.span,
          );
        break;
      }
      case "mirror": {
        boxCheck(op.region);
        const p = known(op.at);
        if (p !== undefined && !Number.isInteger(p * 2))
          fail(
            "geometry.mirror-coordinate",
            `mirror coordinate must be an integer or half-integer (found ${p})`,
            op.span,
          );
        break;
      }
      case "slices": {
        const ai = axisIndex(op.axis);
        for (const s of op.slices) {
          if (s.from > s.to)
            fail(
              "geometry.slice-range",
              `slice range ${s.from}..${s.to} is reversed (ranges are inclusive and ordered)`,
              s.span,
            );
          const lim = sizes[ai];
          if (lim !== undefined && (s.from < 0 || s.to >= lim))
            fail(
              "geometry.out-of-bounds",
              `slice ${s.from}..${s.to} is outside the volume along ${op.axis} (valid 0..${lim - 1})`,
              s.span,
            );
          const dims = sliceDims(op.axis);
          const w = sizes[dims.w];
          const h = sizes[dims.h];
          if (h !== undefined && s.rows.length !== h)
            fail(
              "geometry.map-height",
              `slice map has ${s.rows.length} rows; a ${op.axis} slice needs ${h} (size ${AXES[dims.h]})`,
              s.span,
              { expected: String(h), actual: String(s.rows.length) },
            );
          for (const row of s.rows) {
            if (w !== undefined && row.text.length !== w)
              fail(
                "geometry.map-width",
                `map row has ${row.text.length} symbols; a ${op.axis} slice needs ${w} (size ${AXES[dims.w]})`,
                row.span,
                { expected: String(w), actual: String(row.text.length) },
              );
            checkSymbols(row, body.palette, fail);
          }
        }
        break;
      }
      default:
        break;
    }
  }
  return ok;
}

function sliceDims(axis: Axis): { w: number; h: number } {
  // [width axis, height axis] as indexes into (x, y, z)
  if (axis === "x") return { w: 2, h: 1 };
  if (axis === "y") return { w: 0, h: 2 };
  return { w: 0, h: 1 };
}

function checkSymbols(
  row: { text: string; span: Span },
  palette: ReadonlyMap<string, MSlot> | null,
  fail: (
    code: string,
    message: string,
    span: Span,
    extras?: DiagnosticExtras,
  ) => void,
): void {
  for (let c = 0; c < row.text.length; c++) {
    const ch = row.text[c] as string;
    if (ch === "." || palette?.has(ch)) continue;
    fail(
      "geometry.unknown-symbol",
      `map symbol '${ch}' is not defined in the palette${palette ? "" : " (the geometry has no palette)"}`,
      {
        ...row.span,
        column: row.span.column + c,
        endColumn: row.span.column + c + 1,
      },
    );
  }
}

// ---- evaluation ----------------------------------------------------------------------------

/** Evaluates one concrete or instantiated geometry to a voxel volume; memoized; reports on failure. */
export function geometryVolume(
  ctx: Ctx,
  found: Found<"geometry">,
): VoxelVolume | undefined {
  const key = `vol:${found.id}`;
  if (ctx.cyclic.has(found.id)) return undefined;
  const cyc = ctx.cycleThrough(key);
  if (cyc) {
    ctx.error(
      "ref.cycle",
      `geometry expansion cycle: ${cyc.map((k) => k.slice(4)).join(" -> ")}`,
      found.node.name.span,
      { declaration: found.id },
    );
    return undefined;
  }
  return ctx.cached(key, () => {
    const def = geometryDef(ctx, found);
    if (!def || def.form === "template") return undefined;
    return evaluateDef(ctx, def);
  });
}

function evaluateDef(ctx: Ctx, def: GeomDef): VoxelVolume | undefined {
  let body: RBody;
  let env = new Map<string, ParamValue>();
  let owner = def;
  if (def.form === "instance") {
    const use = def.use as NonNullable<GeomDef["use"]>;
    const tfound = findGeometry(ctx, use.template);
    const tdef = tfound ? geometryDef(ctx, tfound) : undefined;
    if (!tdef?.body) return undefined;
    body = tdef.body;
    env = new Map(use.bindings);
    owner = tdef;
  } else body = def.body as RBody;
  try {
    return runBody(ctx, owner, body, env);
  } catch (e) {
    if (e instanceof GeoSkip) return undefined;
    if (e instanceof GeoFail) {
      const related =
        def.form === "instance" && def.use
          ? [
              ...(e.extras.related ?? []),
              {
                message: `while instantiating template '${owner.node.name.name}' here`,
                span: def.use.span,
              },
            ]
          : e.extras.related;
      ctx.sink.error("evaluate", e.code, e.message, e.span, {
        ...e.extras,
        declaration: def.id,
        ...(e.member ? { member: e.member } : {}),
        ...(related ? { related } : {}),
      });
      return undefined;
    }
    if (e instanceof RangeError) {
      ctx.sink.error(
        "evaluate",
        "geometry.too-large",
        `geometry volume is too large to allocate in memory (${e.message})`,
        def.node.name.span,
        { declaration: def.id },
      );
      return undefined;
    }
    throw e;
  }
}

function findGeometry(ctx: Ctx, id: string): Found<"geometry"> | undefined {
  return ctx.geometries.get(id);
}

function runBody(
  ctx: Ctx,
  owner: GeomDef,
  body: RBody,
  env: Map<string, ParamValue>,
): VoxelVolume {
  const num = (s: NSlot): number =>
    typeof s === "number" ? s : (env.get(s.param) as number);
  const mat = (s: MSlot): MaterialIdentity =>
    "param" in s ? (env.get(s.param) as MaterialIdentity) : s;
  const v3 = (v: N3): Vec3 => [num(v[0]), num(v[1]), num(v[2])];
  const fieldSpan = (kind: string): Span =>
    owner.node.fields.find((f) => f.kind === kind)?.span ??
    owner.node.name.span;

  const size = v3(body.size);
  size.forEach((s, i) => {
    if (!Number.isInteger(s) || s < 1) {
      throw new GeoFail(
        "geometry.size",
        `size ${AXES[i]} must be a positive integer (found ${s})`,
        fieldSpan("size"),
        { expected: "positive integer", actual: String(s) },
      );
    }
  });
  const density = num(body.density);
  if (!(density > 0) || !Number.isFinite(density)) {
    throw new GeoFail(
      "geometry.density",
      `density must be a positive number (found ${density})`,
      fieldSpan("density"),
      { expected: "positive number", actual: String(density) },
    );
  }
  const origin = v3(body.origin);
  let vol: VolumeBuilder;
  const cellCount = size[0] * size[1] * size[2];
  try {
    if (!Number.isSafeInteger(cellCount)) throw new RangeError("cell count");
    vol = new VolumeBuilder(size, density, origin);
  } catch {
    // Dense storage could not be provided; report it instead of failing the whole compile.
    throw new GeoFail(
      "geometry.allocation",
      `a ${size.join("x")} volume (${cellCount} cells) cannot be represented in memory`,
      fieldSpan("size"),
      { expected: "a volume that fits in memory", actual: String(cellCount) },
    );
  }
  const palette = new Map<string, MaterialIdentity>();
  for (const [k, v] of body.palette ?? []) palette.set(k, mat(v));

  const boxOf = (r: RRegion, span: Span): [Vec3, Vec3] => {
    if (r === "all")
      return [
        [0, 0, 0],
        [size[0] - 1, size[1] - 1, size[2] - 1],
      ];
    return checkBox(v3(r.from), v3(r.to), size, r.span ?? span);
  };
  const each = (
    lo: Vec3,
    hi: Vec3,
    fn: (x: number, y: number, z: number) => void,
  ): void => {
    for (let z = lo[2]; z <= hi[2]; z++)
      for (let y = lo[1]; y <= hi[1]; y++)
        for (let x = lo[0]; x <= hi[0]; x++) fn(x, y, z);
  };
  const snapshot = (
    lo: Vec3,
    hi: Vec3,
  ): { x: number; y: number; z: number; slot: number }[] => {
    const out: { x: number; y: number; z: number; slot: number }[] = [];
    each(lo, hi, (x, y, z) => {
      const slot = vol.get(x, y, z);
      if (slot !== 0) out.push({ x, y, z, slot });
    });
    return out;
  };

  for (const op of body.ops) {
    const member = op.kind;
    try {
      switch (op.kind) {
        case "fill": {
          const [lo, hi] = boxOf(op.region, op.span);
          const slot = vol.intern(mat(op.material));
          each(lo, hi, (x, y, z) => vol.set(x, y, z, slot));
          break;
        }
        case "point": {
          const [x, y, z] = v3(op.at);
          if (
            x < 0 ||
            y < 0 ||
            z < 0 ||
            x >= size[0] ||
            y >= size[1] ||
            z >= size[2]
          ) {
            throw new GeoFail(
              "geometry.out-of-bounds",
              `point (${x}, ${y}, ${z}) is outside the volume (size ${size.join("x")})`,
              op.span,
            );
          }
          vol.set(x, y, z, vol.intern(mat(op.material)));
          break;
        }
        case "remove": {
          const [lo, hi] = boxOf(op.region, op.span);
          each(lo, hi, (x, y, z) => vol.set(x, y, z, 0));
          break;
        }
        case "replace": {
          const [lo, hi] = boxOf(op.region, op.span);
          const from = mat(op.from);
          const to = vol.intern(mat(op.to));
          each(lo, hi, (x, y, z) => {
            const slot = vol.get(x, y, z);
            if (slot !== 0 && vol.table[slot - 1]?.id === from.id)
              vol.set(x, y, z, to);
          });
          break;
        }
        case "include": {
          const tf = findGeometry(ctx, op.geometry);
          if (!tf) throw new GeoSkip();
          const src = geometryVolume(ctx, tf);
          if (!src) throw new GeoSkip();
          if (src.density !== density) {
            throw new GeoFail(
              "geometry.include-density",
              `cannot include '${tf.node.name.name}': density ${src.density} differs from this geometry's density ${density} (unlike densities are composed as separate parts, never resampled)`,
              op.span,
              { expected: String(density), actual: String(src.density) },
            );
          }
          const at = v3(op.at);
          for (let a = 0; a < 3; a++) {
            const s = src.size[a] as number;
            const o = at[a] as number;
            if (o < 0 || o + s > (size[a] as number)) {
              throw new GeoFail(
                "geometry.include-fit",
                `included geometry '${tf.node.name.name}' (size ${src.size.join("x")}) at offset ${at.join(" ")} does not fit in volume ${size.join("x")} on axis ${AXES[a]}`,
                op.span,
                {
                  expected: `0 <= offset and offset + ${s} <= ${size[a]}`,
                  actual: `offset ${o}`,
                },
              );
            }
          }
          for (const c of src.cells())
            vol.set(
              c.x + at[0],
              c.y + at[1],
              c.z + at[2],
              vol.intern(c.material),
            );
          break;
        }
        case "repeat": {
          const [lo, hi] = boxOf(op.region, op.span);
          const off = v3(op.offset);
          const count = num(op.count);
          if (!Number.isSafeInteger(count) || count < 0) {
            throw new GeoFail(
              "geometry.repeat-count",
              `repeat count must be a nonnegative integer (found ${count})`,
              op.span,
              { expected: "integer >= 0", actual: String(count) },
            );
          }
          const snap = snapshot(lo, hi);
          if (count > 0) {
            for (const k of count === 1 ? [1] : [1, count]) {
              const slo: Vec3 = [
                lo[0] + off[0] * k,
                lo[1] + off[1] * k,
                lo[2] + off[2] * k,
              ];
              const shi: Vec3 = [
                hi[0] + off[0] * k,
                hi[1] + off[1] * k,
                hi[2] + off[2] * k,
              ];
              checkBox(
                slo,
                shi,
                size,
                op.span,
                `copy ${k} of the repeated region`,
              );
            }
          }
          // A zero offset rewrites every cell onto itself, and an empty snapshot copies nothing:
          // both are no-ops (region and bounds were still validated above), so never iterate.
          const noop = snap.length === 0 || off.every((d) => d === 0);
          for (let k = 1; !noop && k <= count; k++) {
            for (const c of snap)
              vol.set(
                c.x + off[0] * k,
                c.y + off[1] * k,
                c.z + off[2] * k,
                c.slot,
              );
          }
          break;
        }
        case "mirror": {
          const [lo, hi] = boxOf(op.region, op.span);
          const p = num(op.at);
          if (!Number.isInteger(p * 2)) {
            throw new GeoFail(
              "geometry.mirror-coordinate",
              `mirror coordinate must be an integer or half-integer grid boundary (found ${p})`,
              op.span,
              { expected: "n or n.5", actual: String(p) },
            );
          }
          const a = axisIndex(op.axis);
          const dlo = [...lo] as [number, number, number];
          const dhi = [...hi] as [number, number, number];
          dlo[a] = 2 * p - 1 - (hi[a] as number);
          dhi[a] = 2 * p - 1 - (lo[a] as number);
          checkBox(dlo, dhi, size, op.span, "the mirrored region");
          for (const c of snapshot(lo, hi)) {
            const d = [c.x, c.y, c.z];
            d[a] = 2 * p - 1 - (d[a] as number);
            vol.set(d[0] as number, d[1] as number, d[2] as number, c.slot);
          }
          break;
        }
        case "slices":
          runSlices(op, size, palette, vol);
          break;
      }
    } catch (e) {
      if (e instanceof GeoFail && !e.member) {
        throw new GeoFail(e.code, e.message, e.span, e.extras, member);
      }
      throw e;
    }
  }
  return vol.finish();
}

function checkBox(
  from: Vec3,
  to: Vec3,
  size: Vec3,
  span: Span,
  what = "region",
): [Vec3, Vec3] {
  for (let a = 0; a < 3; a++) {
    const f = from[a] as number;
    const t = to[a] as number;
    const s = size[a] as number;
    if (f > t) {
      throw new GeoFail(
        "geometry.region-order",
        `${what} is reversed on axis ${AXES[a]}: from ${f} to ${t} (ranges are inclusive and ordered)`,
        span,
        { expected: "from <= to", actual: `${f} > ${t}` },
      );
    }
    if (f < 0 || t >= s) {
      throw new GeoFail(
        "geometry.out-of-bounds",
        `${what} spans ${AXES[a]} ${f}..${t}, outside the volume (valid 0..${s - 1}); regions are never clipped`,
        span,
        { expected: `0..${s - 1}`, actual: `${f}..${t}` },
      );
    }
  }
  return [from, to];
}

function runSlices(
  op: Extract<ROp, { kind: "slices" }>,
  size: Vec3,
  palette: ReadonlyMap<string, MaterialIdentity>,
  vol: VolumeBuilder,
): void {
  const ai = axisIndex(op.axis);
  const dims = sliceDims(op.axis);
  const w = size[dims.w] as number;
  const h = size[dims.h] as number;
  for (const s of op.slices) {
    if (s.from > s.to) {
      throw new GeoFail(
        "geometry.slice-range",
        `slice range ${s.from}..${s.to} is reversed (ranges are inclusive and ordered)`,
        s.span,
        { expected: "from <= to" },
      );
    }
    const lim = size[ai] as number;
    if (s.from < 0 || s.to >= lim) {
      throw new GeoFail(
        "geometry.out-of-bounds",
        `slice ${s.from}..${s.to} is outside the volume along ${op.axis} (valid 0..${lim - 1}); slices are never clipped`,
        s.span,
        { expected: `0..${lim - 1}`, actual: `${s.from}..${s.to}` },
      );
    }
    if (s.rows.length !== h) {
      throw new GeoFail(
        "geometry.map-height",
        `${op.axis} slice map has ${s.rows.length} rows but needs ${h} (size ${AXES[dims.h]}); maps are never padded or clipped`,
        s.span,
        { expected: String(h), actual: String(s.rows.length) },
      );
    }
    const writes: { row: number; col: number; mat: MaterialIdentity | null }[] =
      [];
    s.rows.forEach((row, r) => {
      if (row.text.length !== w) {
        throw new GeoFail(
          "geometry.map-width",
          `map row has ${row.text.length} symbols but needs ${w} (size ${AXES[dims.w]}); maps are never padded or clipped`,
          row.span,
          { expected: String(w), actual: String(row.text.length) },
        );
      }
      for (let c = 0; c < w; c++) {
        const ch = row.text[c] as string;
        if (ch === ".") {
          writes.push({ row: r, col: c, mat: null });
          continue;
        }
        const m = palette.get(ch);
        if (!m) {
          throw new GeoFail(
            "geometry.unknown-symbol",
            `map symbol '${ch}' is not defined in the palette${palette.size === 0 ? " (the geometry has no palette)" : ""}`,
            {
              ...row.span,
              column: row.span.column + c,
              endColumn: row.span.column + c + 1,
            },
            {
              expected: [...palette.keys()].join(" ") || "(no symbols)",
              actual: ch,
            },
          );
        }
        writes.push({ row: r, col: c, mat: m });
      }
    });
    for (let idx = s.from; idx <= s.to; idx++) {
      for (const wr of writes) {
        let x: number;
        let y: number;
        let z: number;
        if (op.axis === "x") {
          x = idx;
          z = wr.col;
          y = size[1] - 1 - wr.row;
        } else if (op.axis === "y") {
          y = idx;
          x = wr.col;
          z = wr.row;
        } else {
          z = idx;
          x = wr.col;
          y = size[1] - 1 - wr.row;
        }
        vol.set(x, y, z, wr.mat ? vol.intern(wr.mat) : 0);
      }
    }
  }
}

// ---- cycle detection over the geometry dependency graph --------------------------------------

/** Reports include/use expansion cycles; returns the set of geometry ids that are part of one. */
export function findGeometryCycles(
  ctx: Ctx,
  defs: readonly GeomDef[],
): Set<string> {
  const byId = new Map(defs.map((d) => [d.id, d]));
  const edges = (d: GeomDef): { to: string; span: Span }[] => {
    if (d.use) return [{ to: d.use.template, span: d.use.span }];
    return (d.body?.ops ?? []).flatMap((o) =>
      o.kind === "include" ? [{ to: o.geometry, span: o.span }] : [],
    );
  };
  const state = new Map<string, 1 | 2>();
  const cyclic = new Set<string>();
  const stack: string[] = [];
  const visit = (id: string): void => {
    state.set(id, 1);
    stack.push(id);
    const d = byId.get(id);
    for (const e of d ? edges(d) : []) {
      const s = state.get(e.to);
      if (s === 1) {
        const chain = [...stack.slice(stack.indexOf(e.to)), e.to];
        for (const c of chain) cyclic.add(c);
        ctx.error(
          "ref.cycle",
          `geometry expansion cycle: ${chain.join(" -> ")}`,
          e.span,
          { declaration: id },
        );
      } else if (s === undefined && byId.has(e.to)) visit(e.to);
    }
    stack.pop();
    state.set(id, 2);
  };
  for (const d of defs) if (!state.has(d.id)) visit(d.id);
  return cyclic;
}

/** Final resolved geometry declaration. Evaluates concrete and instantiated geometry. */
export function geometryDeclaration(
  ctx: Ctx,
  found: Found<"geometry">,
): ResolvedGeometry | undefined {
  const def = geometryDef(ctx, found);
  if (!def) return undefined;
  const base = {
    kind: "geometry" as const,
    id: found.id,
    name: found.node.name.name,
    document: found.doc,
    span: found.node.name.span,
  };
  if (def.form === "template") {
    return {
      ...base,
      form: "template",
      parameters: def.params,
      template: null,
      bindings: [],
      size: null,
      density: null,
      origin: null,
      physicalSize: null,
      volume: null,
    };
  }
  const volume = geometryVolume(ctx, found);
  if (!volume) return undefined;
  return {
    ...base,
    form: def.form,
    parameters: [],
    template: def.use?.template ?? null,
    bindings: [...(def.use?.bindings ?? [])].map(([name, value]) => ({
      name,
      value,
    })),
    size: volume.size,
    density: volume.density,
    origin: volume.origin,
    physicalSize: volume.physicalSize,
    volume,
  };
}
