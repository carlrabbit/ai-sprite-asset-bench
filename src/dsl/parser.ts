// Hand-written cursor / recursive block parser producing typed syntax nodes.
// Indentation closes blocks; syntax errors are recovered per line so independent errors are all reported.

import {
  type DiagnosticExtras,
  DiagnosticSink,
  type Span,
  spanOf,
} from "./diagnostics";
import {
  type LogicalLine,
  SyntaxFail,
  scanLines,
  type Token,
  tokenizeLine,
} from "./scanner";
import type {
  AnimationItemNode,
  AnimationNode,
  AppearanceItemNode,
  AppearanceNode,
  AssetNode,
  Axis,
  BindingNode,
  BoundsNode,
  BoxNode,
  ColorLit,
  CompositionNode,
  ConstraintNode,
  ContractItemNode,
  ContractNode,
  DeclarationNode,
  GeometryNode,
  GeomField,
  Id,
  ImportNode,
  InstanceItemNode,
  InstanceNode,
  Interp,
  KeyNode,
  LayerNode,
  LightingSpaceName,
  MaterialNode,
  MatSlot,
  NumLit,
  NumSlot,
  OperationNode,
  PaletteEntryNode,
  PaletteNode,
  ParameterNode,
  ParamType,
  PartNode,
  PoseItemNode,
  PoseNode,
  ProductionFieldNode,
  ProductionNode,
  QualifiedNode,
  RefNode,
  RegionSel,
  RigItemNode,
  RigNode,
  RowNode,
  SliceNode,
  SpaceName,
  SublayerNode,
  SyntaxDocument,
  TrackNode,
  TransformNode,
  Vec3Lit,
  Vec3Slot,
} from "./syntax";

const ID = /^[A-Za-z_][A-Za-z0-9_]*$/;
const REF = /^([A-Za-z_][A-Za-z0-9_]*)(?:\.([A-Za-z_][A-Za-z0-9_]*))?$/;
const QUAL = /^([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)$/;
const NUM = /^[+-]?\d+(?:\.\d+)?$/;
const INT = /^[+-]?\d+$/;
const PARAM = /^\$([A-Za-z_][A-Za-z0-9_]*)$/;
const COLOR = /^#[0-9A-Fa-f]{6}$/;
const SYMBOL = /^[A-Za-z0-9.]$/;
const ROW_OK = /^[A-Za-z0-9.]+$/;
const NUM_RANGE = /^([+-]?\d+(?:\.\d+)?)\.\.([+-]?\d+(?:\.\d+)?)$/;
const INT_RANGE = /^([+-]?\d+)(?:\.\.([+-]?\d+))?$/;

/** Token cursor over one logical line. Methods throw SyntaxFail on mismatch. */
/**
 * Converts a lexically valid number. The result must be finite, and an integer-spelled literal
 * must be an exactly representable safe integer: silently rounded coordinates, counts and
 * indices would change meaning.
 */
function numberLiteral(
  text: string,
  span: Span,
): NumLit | { readonly message: string; readonly span: Span } {
  const value = Number(text);
  if (!Number.isFinite(value)) {
    return { message: `number ${text} is not finite`, span };
  }
  const integer = !text.includes(".");
  if (integer && !Number.isSafeInteger(value)) {
    return {
      message: `integer ${text} is outside the exactly representable range (|n| <= ${Number.MAX_SAFE_INTEGER})`,
      span,
    };
  }
  return { kind: "num", value, integer, span };
}

class Toks {
  private i = 0;
  readonly tokens: Token[];
  constructor(
    private readonly document: string,
    readonly line: LogicalLine,
  ) {
    this.tokens = tokenizeLine(document, line);
  }

  span(t: Token): Span {
    return spanOf(this.document, this.line.line, t.column, t.endColumn);
  }
  lineSpan(): Span {
    return spanOf(
      this.document,
      this.line.line,
      this.line.column,
      this.line.column + this.line.text.length,
    );
  }
  private endSpan(): Span {
    const e = this.line.column + this.line.text.length;
    return spanOf(this.document, this.line.line, e, e + 1);
  }
  fail(
    code: string,
    message: string,
    t?: Token,
    extras: DiagnosticExtras = {},
  ): never {
    throw new SyntaxFail(
      code,
      message,
      t ? this.span(t) : this.endSpan(),
      extras,
    );
  }
  private mismatch(what: string, t: Token | undefined, hint = ""): never {
    const actual = t ? `'${t.text}'` : "end of line";
    return this.fail(
      t ? "syntax.unexpected-token" : "syntax.unexpected-end",
      `expected ${what}, found ${actual}${hint}`,
      t,
      { expected: what, actual },
    );
  }
  get atEnd(): boolean {
    return this.i >= this.tokens.length;
  }
  peek(): Token | undefined {
    return this.tokens[this.i];
  }
  peekText(): string | undefined {
    const t = this.tokens[this.i];
    return t && !t.isString ? t.text : undefined;
  }
  next(what: string): Token {
    const t = this.tokens[this.i];
    if (!t) return this.mismatch(what, undefined);
    this.i++;
    return t;
  }
  keyword(kw: string): Token {
    const t = this.tokens[this.i];
    if (!t || t.isString || t.text !== kw) return this.mismatch(`'${kw}'`, t);
    this.i++;
    return t;
  }
  optionalKeyword(kw: string): boolean {
    const t = this.tokens[this.i];
    if (t && !t.isString && t.text === kw) {
      this.i++;
      return true;
    }
    return false;
  }
  oneOf<T extends string>(
    what: string,
    options: readonly T[],
  ): { value: T; span: Span } {
    const t = this.tokens[this.i];
    if (!t || t.isString || !(options as readonly string[]).includes(t.text)) {
      return this.mismatch(what, t);
    }
    this.i++;
    return { value: t.text as T, span: this.span(t) };
  }
  ident(what: string): Id {
    const t = this.next(what);
    if (t.isString || !ID.test(t.text)) return this.mismatch(what, t);
    return { name: t.text, span: this.span(t) };
  }
  ref(what: string): RefNode {
    const t = this.next(what);
    const m = t.isString ? null : REF.exec(t.text);
    if (!m) return this.mismatch(what, t, " (a name or alias.name)");
    return {
      alias: m[2] !== undefined ? (m[1] ?? null) : null,
      name: m[2] ?? m[1] ?? "",
      span: this.span(t),
    };
  }
  qualified(what: string): QualifiedNode {
    const t = this.next(what);
    const m = t.isString ? null : QUAL.exec(t.text);
    if (!m) return this.mismatch(what, t, " (instance.member)");
    const sp = this.span(t);
    const a = t.column + (m[1]?.length ?? 0);
    return {
      instance: {
        name: m[1] ?? "",
        span: spanOf(this.document, this.line.line, t.column, a),
      },
      member: {
        name: m[2] ?? "",
        span: spanOf(this.document, this.line.line, a + 1, t.endColumn),
      },
      span: sp,
    };
  }
  private numTok(t: Token): NumLit {
    const lit = numberLiteral(t.text, this.span(t));
    if ("message" in lit) {
      return this.fail("syntax.number-range", lit.message, t);
    }
    return lit;
  }
  number(what = "number"): NumLit {
    const t = this.next(what);
    if (t.isString || !NUM.test(t.text)) {
      const hint = /^[+-]?\.\d/.test(t.text)
        ? " (digits are required before the decimal point)"
        : "";
      return this.mismatch(what, t, hint);
    }
    return this.numTok(t);
  }
  integer(what = "integer"): NumLit {
    const t = this.next(what);
    if (t.isString || !INT.test(t.text)) return this.mismatch(what, t);
    return this.numTok(t);
  }
  private paramTok(t: Token, expects: ParamType): NumSlot | undefined {
    const m = t.isString ? null : PARAM.exec(t.text);
    if (!m) return undefined;
    return { kind: "param", name: m[1] ?? "", expects, span: this.span(t) };
  }
  intSlot(what = "integer"): NumSlot {
    const t = this.next(what);
    const p = this.paramTok(t, "integer");
    if (p) return p;
    this.back();
    return this.integer(what);
  }
  numSlot(what = "number"): NumSlot {
    const t = this.next(what);
    const p = this.paramTok(t, "number");
    if (p) return p;
    this.back();
    return this.number(what);
  }
  matSlot(what = "material"): MatSlot {
    const t = this.next(what);
    const p = this.paramTok(t, "material");
    if (p && p.kind === "param") return p;
    this.back();
    return { kind: "ref", ref: this.ref(what) };
  }
  private back(): void {
    this.i--;
  }
  vec(what = "vector"): Vec3Lit {
    return [
      this.number(`${what} x`),
      this.number(`${what} y`),
      this.number(`${what} z`),
    ];
  }
  ivec(what = "integer vector"): Vec3Slot {
    return [
      this.intSlot(`${what} x`),
      this.intSlot(`${what} y`),
      this.intSlot(`${what} z`),
    ];
  }
  gvec(what = "vector"): Vec3Slot {
    return [
      this.numSlot(`${what} x`),
      this.numSlot(`${what} y`),
      this.numSlot(`${what} z`),
    ];
  }
  string(what = "string"): { value: string; span: Span } {
    const t = this.next(what);
    if (!t.isString) return this.mismatch(what, t);
    return { value: t.value, span: this.span(t) };
  }
  color(what = "color (#RRGGBB)"): ColorLit {
    const t = this.next(what);
    if (t.isString || !COLOR.test(t.text)) return this.mismatch(what, t);
    return { value: t.text.toUpperCase(), span: this.span(t) };
  }
  bool(): { value: boolean; span: Span } {
    const r = this.oneOf("'true' or 'false'", ["true", "false"] as const);
    return { value: r.value === "true", span: r.span };
  }
  symbol(): { value: string; span: Span } {
    const t = this.next("palette symbol (one letter, digit or '.')");
    if (t.isString || !SYMBOL.test(t.text)) {
      return this.mismatch("palette symbol (one letter, digit or '.')", t);
    }
    return { value: t.text, span: this.span(t) };
  }
  timeRange(): { start: NumLit; end: NumLit } {
    const t = this.next("time range (start..end)");
    const m = t.isString ? null : NUM_RANGE.exec(t.text);
    if (!m) {
      return this.mismatch("time range written start..end without spaces", t);
    }
    const split = t.column + (m[1]?.length ?? 0);
    const mk = (text: string, a: number, b: number): NumLit => {
      const lit = numberLiteral(
        text,
        spanOf(this.document, this.line.line, a, b),
      );
      if ("message" in lit) {
        throw new SyntaxFail("syntax.number-range", lit.message, lit.span, {});
      }
      return lit;
    };
    return {
      start: mk(m[1] ?? "", t.column, split),
      end: mk(m[2] ?? "", split + 2, t.endColumn),
    };
  }
  finish(): void {
    const t = this.tokens[this.i];
    if (t) {
      this.fail(
        "syntax.unexpected-token",
        `unexpected ${`'${t.text}'`} at the end of the line`,
        t,
        {
          actual: `'${t.text}'`,
        },
      );
    }
  }
}

interface ChildResult {
  readonly count: number;
  readonly bad: number;
}

class Parser {
  private pos = 0;
  constructor(
    private readonly doc: string,
    private readonly lines: readonly LogicalLine[],
    private readonly sink: DiagnosticSink,
  ) {}

  private toks(ln: LogicalLine): Toks {
    return new Toks(this.doc, ln);
  }
  private lineSpan(ln: LogicalLine): Span {
    return spanOf(this.doc, ln.line, ln.column, ln.column + ln.text.length);
  }
  /** Span from the header line through the last consumed line. */
  private extent(ln: LogicalLine): Span {
    const last = this.lines[this.pos - 1] ?? ln;
    return {
      document: this.doc,
      line: ln.line,
      column: ln.column,
      endLine: last.line,
      endColumn: last.column + last.text.length,
    };
  }
  private report(e: SyntaxFail): void {
    if (!e.silent)
      this.sink.error("parse", e.code, e.message, e.span, e.extras);
  }
  /** A required leading line is absent: explain once (unless an earlier error already did) and abandon. */
  private missing(header: LogicalLine, r: ChildResult, message: string): never {
    const span = this.lineSpan(header);
    if (r.bad === 0 && r.count > 0)
      this.sink.error("parse", "syntax.missing-field", message, span);
    throw new SyntaxFail("syntax.missing-field", message, span, {}, true);
  }
  private skipSubtree(level: number): void {
    while (
      this.pos < this.lines.length &&
      (this.lines[this.pos]?.level ?? 0) > level
    )
      this.pos++;
  }

  /** Parses the child lines of `parent`; recovers per child. */
  private children(
    parent: LogicalLine,
    each: (ln: LogicalLine, index: number) => void,
  ): ChildResult {
    const childLevel = parent.level + 1;
    let count = 0;
    let bad = 0;
    while (this.pos < this.lines.length) {
      const ln = this.lines[this.pos];
      if (!ln || ln.level <= parent.level) break;
      this.pos++;
      if (ln.level !== childLevel) {
        bad++;
        this.sink.error(
          "parse",
          "syntax.unexpected-indent",
          `unexpected indentation: expected nesting level ${childLevel}, found ${ln.level} ` +
            "(a block opens only after a block header and increases by exactly one level)",
          this.lineSpan(ln),
          { expected: `level ${childLevel}`, actual: `level ${ln.level}` },
        );
        this.skipSubtree(childLevel);
        continue;
      }
      try {
        each(ln, count);
      } catch (e) {
        if (!(e instanceof SyntaxFail)) throw e;
        bad++;
        this.report(e);
        this.skipSubtree(ln.level);
      }
      count++;
    }
    return { count, bad };
  }

  private needChildren(
    header: LogicalLine,
    r: ChildResult,
    what: string,
  ): void {
    if (r.count === 0 && r.bad === 0) {
      this.sink.error(
        "parse",
        "syntax.empty-block",
        `${what} requires at least one indented line`,
        this.lineSpan(header),
      );
    }
  }

  parse(): SyntaxDocument {
    const imports: ImportNode[] = [];
    const declarations: DeclarationNode[] = [];
    while (this.pos < this.lines.length) {
      const ln = this.lines[this.pos];
      if (!ln) break;
      this.pos++;
      if (ln.level !== 0) {
        this.sink.error(
          "parse",
          "syntax.unexpected-indent",
          "unexpected indentation at the top level",
          this.lineSpan(ln),
          { expected: "level 0", actual: `level ${ln.level}` },
        );
        this.skipSubtree(0);
        continue;
      }
      try {
        const tk = this.toks(ln);
        const kw = tk.peekText();
        switch (kw) {
          case "import": {
            imports.push(this.importLine(ln, tk));
            break;
          }
          case "material":
            declarations.push(this.material(ln, tk));
            break;
          case "palette":
            declarations.push(this.palette(ln, tk));
            break;
          case "geometry":
            declarations.push(this.geometry(ln, tk));
            break;
          case "rig_contract":
            declarations.push(this.contract(ln, tk));
            break;
          case "rig":
            declarations.push(this.rig(ln, tk));
            break;
          case "appearance":
            declarations.push(this.appearance(ln, tk));
            break;
          case "asset":
            declarations.push(this.asset(ln, tk));
            break;
          case "pose":
            declarations.push(this.pose(ln, tk));
            break;
          case "animation":
            declarations.push(this.animation(ln, tk));
            break;
          case "composition":
            declarations.push(this.composition(ln, tk));
            break;
          case "production":
            declarations.push(this.production(ln, tk));
            break;
          default:
            return tk.fail(
              "syntax.unknown-declaration",
              `expected a declaration keyword or import, found '${tk.peek()?.text ?? ""}'`,
              tk.peek(),
              {
                expected:
                  "import, material, palette, geometry, rig_contract, rig, appearance, asset, pose, animation, composition or production",
                actual: `'${tk.peek()?.text ?? ""}'`,
              },
            );
        }
      } catch (e) {
        if (!(e instanceof SyntaxFail)) throw e;
        this.report(e);
        this.skipSubtree(0);
      }
    }
    return { path: this.doc, imports, declarations };
  }

  private importLine(ln: LogicalLine, tk: Toks): ImportNode {
    tk.keyword("import");
    const p = tk.string("import path string");
    tk.keyword("as");
    const alias = tk.ident("import alias");
    tk.finish();
    return {
      kind: "import",
      path: p.value,
      pathSpan: p.span,
      alias,
      span: this.extent(ln),
    };
  }

  // ---- materials and palettes ---------------------------------------------------------------

  private material(ln: LogicalLine, tk: Toks): MaterialNode {
    tk.keyword("material");
    const name = tk.ident("material name");
    tk.finish();
    const colors: ColorLit[] = [];
    const r = this.children(ln, (c) => {
      const t = this.toks(c);
      t.keyword("color");
      const col = t.color();
      t.finish();
      if (colors.length > 0) {
        t.fail(
          "syntax.duplicate-field",
          "a material has exactly one 'color' line",
          t.peek(),
        );
      }
      colors.push(col);
    });
    this.needChildren(ln, r, "a material");
    const color = colors[0];
    if (!color)
      return this.missing(
        ln,
        r,
        `material '${name.name}' needs a 'color #RRGGBB' line`,
      );
    return { kind: "material", name, color, span: this.extent(ln) };
  }

  private paletteEntry(t: Toks, allowParam: boolean): PaletteEntryNode {
    const sym = t.symbol();
    const nextTok = t.peek();
    let value: PaletteEntryNode["value"];
    if (nextTok && !nextTok.isString && nextTok.text.startsWith("#")) {
      value = { kind: "color", color: t.color() };
    } else if (allowParam) value = t.matSlot("material reference or color");
    else value = { kind: "ref", ref: t.ref("material reference or color") };
    t.finish();
    return { symbol: sym.value, symbolSpan: sym.span, value };
  }

  private palette(ln: LogicalLine, tk: Toks): PaletteNode {
    tk.keyword("palette");
    const name = tk.ident("palette name");
    tk.finish();
    const entries: PaletteEntryNode[] = [];
    const r = this.children(ln, (c) => {
      entries.push(this.paletteEntry(this.toks(c), false));
    });
    this.needChildren(ln, r, "a palette");
    return { kind: "palette", name, entries, span: this.extent(ln) };
  }

  // ---- geometry -----------------------------------------------------------------------------

  private region(t: Toks): RegionSel {
    const start = t.peek();
    if (t.optionalKeyword("all")) {
      return { kind: "all", span: t.span(start as Token) };
    }
    return { kind: "box", ...this.box(t) };
  }
  private box(t: Toks): BoxNode {
    const first = t.keyword("from");
    const from = t.ivec("from");
    t.keyword("to");
    const to = t.ivec("to");
    const lastTok = t.tokens[t.tokens.length - 1] as Token;
    return {
      from,
      to,
      span: { ...t.span(first), endColumn: lastTok.endColumn },
    };
  }

  private geometry(ln: LogicalLine, tk: Toks): GeometryNode {
    tk.keyword("geometry");
    const name = tk.ident("geometry name");
    tk.finish();
    const fields: GeomField[] = [];
    const r = this.children(ln, (c) => {
      fields.push(this.geomField(c));
    });
    this.needChildren(ln, r, "a geometry");
    return { kind: "geometry", name, fields, span: this.extent(ln) };
  }

  private geomField(c: LogicalLine): GeomField {
    const t = this.toks(c);
    const span = this.lineSpan(c);
    const kw = t.peekText();
    switch (kw) {
      case "size": {
        t.keyword("size");
        const value = t.ivec("size");
        t.finish();
        return { kind: "size", value, span };
      }
      case "density": {
        t.keyword("density");
        const value = t.numSlot("density");
        t.finish();
        return { kind: "density", value, span };
      }
      case "origin": {
        t.keyword("origin");
        const value = t.gvec("origin");
        t.finish();
        return { kind: "origin", value, span };
      }
      case "parameters": {
        t.keyword("parameters");
        t.finish();
        const params: ParameterNode[] = [];
        const r = this.children(c, (pl) => {
          const p = this.toks(pl);
          const pname = p.ident("parameter name");
          const ty = p.oneOf("parameter type (integer, number or material)", [
            "integer",
            "number",
            "material",
          ] as const);
          p.finish();
          params.push({ name: pname, type: ty.value });
        });
        this.needChildren(c, r, "'parameters'");
        return { kind: "parameters", params, span: this.extent(c) };
      }
      case "palette": {
        t.keyword("palette");
        if (!t.atEnd) {
          const ref = t.ref("palette reference");
          t.finish();
          return { kind: "palette_ref", ref, span };
        }
        const entries: PaletteEntryNode[] = [];
        const r = this.children(c, (pl) => {
          entries.push(this.paletteEntry(this.toks(pl), true));
        });
        this.needChildren(c, r, "an inline palette");
        return { kind: "palette_inline", entries, span: this.extent(c) };
      }
      case "use": {
        t.keyword("use");
        const ref = t.ref("geometry template reference");
        t.finish();
        const bindings: BindingNode[] = [];
        this.children(c, (bl) => {
          const b = this.toks(bl);
          const bname = b.ident("parameter name");
          const nt = b.peek();
          let value: BindingNode["value"];
          if (nt && !nt.isString && NUM.test(nt.text)) value = b.number();
          else
            value = { kind: "ref", ref: b.ref("number or material reference") };
          b.finish();
          bindings.push({ name: bname, value });
        });
        return { kind: "use", ref, bindings, span: this.extent(c) };
      }
      case "fill": {
        t.keyword("fill");
        const material = t.matSlot();
        const region = this.region(t);
        t.finish();
        return { kind: "fill", material, region, span };
      }
      case "point": {
        t.keyword("point");
        const material = t.matSlot();
        t.keyword("at");
        const at = t.ivec("position");
        t.finish();
        return { kind: "point", material, at, span };
      }
      case "remove": {
        t.keyword("remove");
        const region = this.region(t);
        t.finish();
        return { kind: "remove", region, span };
      }
      case "replace": {
        t.keyword("replace");
        const from = t.matSlot();
        t.keyword("with");
        const to = t.matSlot();
        const region = this.region(t);
        t.finish();
        return { kind: "replace", from, to, region, span };
      }
      case "include": {
        t.keyword("include");
        const geometry = t.ref("geometry reference");
        t.keyword("at");
        const at = t.ivec("offset");
        t.finish();
        return { kind: "include", geometry, at, span };
      }
      case "repeat": {
        t.keyword("repeat");
        const region = this.box(t);
        t.keyword("offset");
        const offset = t.ivec("offset");
        t.keyword("count");
        const count = t.intSlot("repeat count");
        t.finish();
        return { kind: "repeat", region, offset, count, span };
      }
      case "mirror": {
        t.keyword("mirror");
        const region = this.box(t);
        t.keyword("across");
        const axis = t.oneOf("axis (x, y or z)", [
          "x",
          "y",
          "z",
        ] as const).value;
        t.keyword("at");
        const at = t.numSlot("mirror coordinate");
        t.finish();
        return { kind: "mirror", region, axis, at, span };
      }
      case "slices": {
        t.keyword("slices");
        const axis = t.oneOf("axis (x, y or z)", [
          "x",
          "y",
          "z",
        ] as const).value;
        t.finish();
        return this.slices(c, axis);
      }
      default:
        return t.fail(
          "syntax.unknown-field",
          `unknown geometry field '${t.peek()?.text ?? ""}'`,
          t.peek(),
          {
            expected:
              "size, density, origin, parameters, palette, use, fill, point, remove, replace, include, repeat, mirror or slices",
            actual: `'${t.peek()?.text ?? ""}'`,
          },
        );
    }
  }

  private slices(header: LogicalLine, axis: Axis): OperationNode {
    const slices: SliceNode[] = [];
    const r = this.children(header, (sl) => {
      const t = this.toks(sl);
      const tok = t.next("slice index or range");
      const m = tok.isString ? null : INT_RANGE.exec(tok.text);
      if (!m) {
        return t.fail(
          "syntax.invalid-slice-range",
          `expected a slice index or inclusive range like 0 or 2..4 (no spaces), found '${tok.text}'`,
          tok,
          { expected: "integer or integer..integer", actual: `'${tok.text}'` },
        );
      }
      t.finish();
      const first = m[1] ?? "";
      const split = tok.column + first.length;
      const mk = (text: string, a: number, b: number): NumLit => {
        const lit = numberLiteral(text, spanOf(this.doc, sl.line, a, b));
        if ("message" in lit) {
          throw new SyntaxFail(
            "syntax.number-range",
            lit.message,
            lit.span,
            {},
          );
        }
        return lit;
      };
      const from = mk(
        first,
        tok.column,
        m[2] === undefined ? tok.endColumn : split,
      );
      const to = m[2] === undefined ? from : mk(m[2], split + 2, tok.endColumn);
      const rows: RowNode[] = [];
      const rr = this.children(sl, (row) => {
        const text = row.text;
        const span = spanOf(
          this.doc,
          row.line,
          row.column,
          row.column + text.length,
        );
        if (!ROW_OK.test(text)) {
          let k = 0;
          while (k < text.length && /[A-Za-z0-9.]/.test(text[k] ?? "")) k++;
          const bad = text[k] ?? "";
          const ws = bad === " " || bad === "\t";
          throw new SyntaxFail(
            ws ? "syntax.map-row-whitespace" : "syntax.map-row-symbol",
            ws
              ? "map rows are raw contiguous symbols; whitespace is not allowed inside a row"
              : `invalid map symbol '${bad}' (palette symbols are ASCII letters, digits or '.')`,
            spanOf(this.doc, row.line, row.column + k, row.column + k + 1),
            { actual: `'${bad}'`, expected: "letter, digit or '.'" },
          );
        }
        rows.push({ text, span });
      });
      this.needChildren(sl, rr, "a slice");
      slices.push({
        from,
        to,
        span: spanOf(this.doc, sl.line, tok.column, tok.endColumn),
        rows,
      });
    });
    this.needChildren(header, r, "'slices'");
    return { kind: "slices", axis, slices, span: this.extent(header) };
  }

  // ---- rigs ---------------------------------------------------------------------------------

  private contract(ln: LogicalLine, tk: Toks): ContractNode {
    tk.keyword("rig_contract");
    const name = tk.ident("rig contract name");
    tk.finish();
    const items: ContractItemNode[] = [];
    const r = this.children(ln, (c) => {
      const t = this.toks(c);
      const span = this.lineSpan(c);
      const kw = t.peekText();
      if (kw === "bone") {
        t.keyword("bone");
        const n = this.boneName(t, "bone name");
        t.keyword("parent");
        let parent: Id | null = null;
        if (t.peekText() === "none") t.keyword("none");
        else parent = this.boneName(t, "parent bone name or 'none'");
        t.finish();
        items.push({ kind: "bone", name: n, parent, span });
      } else if (kw === "anchor") {
        t.keyword("anchor");
        const n = t.ident("anchor name");
        t.keyword("on");
        const bone = t.ident("bone name");
        t.finish();
        items.push({ kind: "anchor", name: n, bone, span });
      } else if (kw === "ik") {
        t.keyword("ik");
        const n = t.ident("IK chain name");
        t.keyword("root");
        const root = t.ident("root bone name");
        t.keyword("end");
        const end = t.ident("end bone name");
        t.finish();
        items.push({ kind: "ik", name: n, root, end, span });
      } else {
        t.fail(
          "syntax.unknown-field",
          `unknown rig contract item '${t.peek()?.text ?? ""}'`,
          t.peek(),
          {
            expected: "bone, anchor or ik",
          },
        );
      }
    });
    this.needChildren(ln, r, "a rig contract");
    return { kind: "rig_contract", name, items, span: this.extent(ln) };
  }

  private boneName(t: Toks, what: string): Id {
    const id = t.ident(what);
    if (id.name === "none") {
      t.fail(
        "syntax.reserved-name",
        "'none' is reserved as the parent sentinel and cannot name a bone",
        t.tokens.find((x) => x.text === "none"),
      );
    }
    return id;
  }

  private transform(t: Toks): TransformNode {
    const kind = t.oneOf("'position' or 'rotation'", [
      "position",
      "rotation",
    ] as const);
    const value = t.vec(kind.value);
    t.finish();
    return { kind: kind.value, value, span: this.lineSpan(t.line) };
  }

  private transforms(header: LogicalLine, what: string): TransformNode[] {
    const out: TransformNode[] = [];
    const r = this.children(header, (c) => {
      out.push(this.transform(this.toks(c)));
    });
    this.needChildren(header, r, what);
    return out;
  }

  private rig(ln: LogicalLine, tk: Toks): RigNode {
    tk.keyword("rig");
    const name = tk.ident("rig name");
    tk.finish();
    const out: { contract?: RefNode } = {};
    const items: RigItemNode[] = [];
    const r = this.children(ln, (c, index) => {
      const t = this.toks(c);
      const span = this.lineSpan(c);
      if (index === 0) {
        t.keyword("contract");
        out.contract = t.ref("rig contract reference");
        t.finish();
        return;
      }
      const kw = t.peekText();
      if (kw === "bone" || kw === "anchor") {
        t.keyword(kw);
        const n = t.ident(`${kw} name`);
        t.finish();
        items.push({
          kind: kw,
          name: n,
          transforms: this.transforms(c, `a rig ${kw}`),
          span: this.extent(c),
        });
      } else if (kw === "ik") {
        t.keyword("ik");
        const n = t.ident("IK chain name");
        t.finish();
        const poles: { value: Vec3Lit; span: Span }[] = [];
        const pr = this.children(c, (pl) => {
          const p = this.toks(pl);
          p.keyword("pole");
          const value = p.vec("pole");
          p.finish();
          poles.push({ value, span: this.lineSpan(pl) });
        });
        this.needChildren(c, pr, "an IK entry");
        items.push({ kind: "ik", name: n, poles, span: this.extent(c) });
      } else {
        t.fail(
          "syntax.unknown-field",
          `unknown rig item '${t.peek()?.text ?? ""}'`,
          t.peek(),
          {
            expected: "bone, anchor or ik",
          },
        );
      }
      void span;
    });
    this.needChildren(ln, r, "a rig");
    if (!out.contract)
      return this.missing(
        ln,
        r,
        "a rig must begin with 'contract <rig_contract>'",
      );
    return {
      kind: "rig",
      name,
      contract: out.contract,
      items,
      span: this.extent(ln),
    };
  }

  // ---- appearances and assets ---------------------------------------------------------------

  private part(c: LogicalLine, t: Toks): PartNode {
    t.keyword("part");
    const name = t.ident("part name");
    t.finish();
    const out: { geometry?: RefNode; attach?: Id } = {};
    const transforms: TransformNode[] = [];
    const r = this.children(c, (pl, index) => {
      const p = this.toks(pl);
      if (index === 0) {
        p.keyword("geometry");
        out.geometry = p.ref("geometry reference");
        p.finish();
      } else if (index === 1) {
        p.keyword("attach");
        out.attach = p.ident("bone name");
        p.finish();
      } else transforms.push(this.transform(p));
    });
    this.needChildren(c, r, "a part");
    if (!out.geometry || !out.attach) {
      return this.missing(
        c,
        r,
        `part '${name.name}' must start with 'geometry <ref>' followed by 'attach <bone>'`,
      );
    }
    return {
      name,
      geometry: out.geometry,
      attach: out.attach,
      transforms,
      span: this.extent(c),
    };
  }

  private layer(c: LogicalLine, t: Toks): LayerNode {
    t.keyword("layer");
    const name = t.ident("layer name");
    t.finish();
    return this.layerBody(c, name);
  }

  private layerBody(c: LogicalLine, name: Id): LayerNode {
    let priority: NumLit | null = null;
    const parts: PartNode[] = [];
    const sublayers: SublayerNode[] = [];
    const r = this.children(c, (lc, index) => {
      const t = this.toks(lc);
      if (index === 0) {
        t.keyword("priority");
        priority = t.integer("priority");
        t.finish();
        return;
      }
      const kw = t.peekText();
      if (kw === "part") parts.push(this.part(lc, t));
      else if (kw === "sublayer") {
        t.keyword("sublayer");
        const sname = t.ident("sublayer name");
        t.finish();
        const sparts: PartNode[] = [];
        const sr = this.children(lc, (pc) => {
          sparts.push(this.part(pc, this.toks(pc)));
        });
        this.needChildren(lc, sr, "a sublayer");
        sublayers.push({
          kind: "sublayer",
          name: sname,
          parts: sparts,
          span: this.extent(lc),
        });
      } else {
        t.fail(
          "syntax.unknown-field",
          `expected 'part' or 'sublayer', found '${t.peek()?.text ?? ""}'`,
          t.peek(),
          {
            expected: "part or sublayer",
          },
        );
      }
    });
    this.needChildren(c, r, "a layer");
    return { name, priority, parts, sublayers, span: this.extent(c) };
  }

  private appearance(ln: LogicalLine, tk: Toks): AppearanceNode {
    tk.keyword("appearance");
    const name = tk.ident("appearance name");
    tk.finish();
    const items: AppearanceItemNode[] = [];
    const r = this.children(ln, (c) => {
      const t = this.toks(c);
      const span = this.lineSpan(c);
      const kw = t.peekText();
      if (kw === "rig" || kw === "based_on") {
        t.keyword(kw);
        const ref = t.ref(
          kw === "rig" ? "rig reference" : "base appearance reference",
        );
        t.finish();
        items.push({ kind: kw, ref, span });
      } else if (kw === "layer") {
        const layer = this.layer(c, t);
        items.push({ kind: "layer", layer, span: layer.span });
      } else if (kw === "replace") {
        t.keyword("replace");
        t.keyword("layer");
        const lname = t.ident("layer name");
        t.finish();
        const layer = this.layerBody(c, lname);
        items.push({ kind: "replace_layer", layer, span: layer.span });
      } else if (kw === "remove") {
        t.keyword("remove");
        t.keyword("layer");
        const lname = t.ident("layer name");
        t.finish();
        items.push({ kind: "remove_layer", name: lname, span });
      } else {
        t.fail(
          "syntax.unknown-field",
          `unknown appearance item '${t.peek()?.text ?? ""}'`,
          t.peek(),
          {
            expected: "rig, based_on, layer, replace layer or remove layer",
          },
        );
      }
    });
    this.needChildren(ln, r, "an appearance");
    return { kind: "appearance", name, items, span: this.extent(ln) };
  }

  private asset(ln: LogicalLine, tk: Toks): AssetNode {
    tk.keyword("asset");
    const name = tk.ident("asset name");
    tk.finish();
    const out: { appearance?: RefNode } = {};
    const bounds: BoundsNode[] = [];
    const r = this.children(ln, (c, index) => {
      const t = this.toks(c);
      if (index === 0) {
        t.keyword("appearance");
        out.appearance = t.ref("appearance reference");
        t.finish();
        return;
      }
      const kind = t.oneOf("'bounds' or 'footprint'", [
        "bounds",
        "footprint",
      ] as const);
      t.keyword("from");
      const from = t.vec("from");
      t.keyword("to");
      const to = t.vec("to");
      t.finish();
      bounds.push({ kind: kind.value, from, to, span: this.lineSpan(c) });
    });
    this.needChildren(ln, r, "an asset");
    if (!out.appearance)
      return this.missing(ln, r, "an asset must begin with 'appearance <ref>'");
    return {
      kind: "asset",
      name,
      appearance: out.appearance,
      bounds,
      span: this.extent(ln),
    };
  }

  // ---- poses and animations -----------------------------------------------------------------

  private spaceName(t: Toks): SpaceName {
    t.keyword("space");
    return t.oneOf("space (local, asset or composition)", [
      "local",
      "asset",
      "composition",
    ] as const).value;
  }

  private pose(ln: LogicalLine, tk: Toks): PoseNode {
    tk.keyword("pose");
    const name = tk.ident("pose name");
    tk.finish();
    const out: { contract?: RefNode } = {};
    const items: PoseItemNode[] = [];
    const r = this.children(ln, (c, index) => {
      const t = this.toks(c);
      const span = this.lineSpan(c);
      if (index === 0) {
        t.keyword("contract");
        out.contract = t.ref("rig contract reference");
        t.finish();
        return;
      }
      const kw = t.oneOf("'rotate', 'translate' or 'target'", [
        "rotate",
        "translate",
        "target",
      ] as const);
      if (kw.value === "target") {
        const chain = t.ident("IK chain name");
        const space = this.spaceName(t);
        t.keyword("position");
        const position = t.vec("position");
        t.finish();
        items.push({ kind: "target", chain, space, position, span });
      } else {
        const bone = t.ident("bone name");
        const value = t.vec(kw.value);
        t.finish();
        items.push({ kind: kw.value, bone, value, span });
      }
    });
    this.needChildren(ln, r, "a pose");
    if (!out.contract)
      return this.missing(ln, r, "a pose must begin with 'contract <ref>'");
    return {
      kind: "pose",
      name,
      contract: out.contract,
      items,
      span: this.extent(ln),
    };
  }

  private track(
    c: LogicalLine,
    t: Toks,
    kind: "rotate" | "translate" | "target",
  ): TrackNode {
    t.keyword(kind);
    const target = t.ident(kind === "target" ? "IK chain name" : "bone name");
    const space = kind === "target" ? this.spaceName(t) : null;
    t.finish();
    let interpolation: Interp | null = null;
    const keys: KeyNode[] = [];
    const r = this.children(c, (kc, index) => {
      const k = this.toks(kc);
      if (index === 0 && k.peekText() === "interpolation") {
        k.keyword("interpolation");
        interpolation = k.oneOf("interpolation (linear or step)", [
          "linear",
          "step",
        ] as const).value;
        k.finish();
        return;
      }
      k.keyword("at");
      const time = k.number("key time");
      const value = k.vec("value");
      k.finish();
      keys.push({ time, value, span: this.lineSpan(kc) });
    });
    this.needChildren(c, r, "a track");
    return { kind, target, space, interpolation, keys, span: this.extent(c) };
  }

  private animation(ln: LogicalLine, tk: Toks): AnimationNode {
    tk.keyword("animation");
    const name = tk.ident("animation name");
    tk.finish();
    const out: {
      contract?: RefNode;
      duration?: NumLit;
      loop?: { value: boolean; span: Span };
    } = {};
    const items: AnimationItemNode[] = [];
    const r = this.children(ln, (c, index) => {
      const t = this.toks(c);
      const span = this.lineSpan(c);
      if (index === 0) {
        t.keyword("contract");
        out.contract = t.ref("rig contract reference");
        t.finish();
      } else if (index === 1) {
        t.keyword("duration");
        out.duration = t.number("duration");
        t.finish();
      } else if (index === 2) {
        t.keyword("loop");
        out.loop = t.bool();
        t.finish();
      } else {
        const kw = t.peekText();
        if (kw === "pose") {
          t.keyword("pose");
          const ref = t.ref("pose reference");
          t.finish();
          items.push({ kind: "pose", ref, span });
        } else if (kw === "rotate" || kw === "translate" || kw === "target") {
          const track = this.track(c, t, kw);
          items.push({ kind: "track", track, span: track.span });
        } else if (kw === "event") {
          t.keyword("event");
          t.keyword("at");
          const time = t.number("event time");
          const ename = t.ident("event name");
          const payload = t.atEnd
            ? null
            : t.string("event payload string").value;
          t.finish();
          items.push({ kind: "event", time, name: ename, payload, span });
        } else {
          t.fail(
            "syntax.unknown-field",
            `unknown animation item '${t.peek()?.text ?? ""}'`,
            t.peek(),
            {
              expected: "pose, rotate, translate, target or event",
            },
          );
        }
      }
    });
    this.needChildren(ln, r, "an animation");
    if (!out.contract || !out.duration || !out.loop) {
      return this.missing(
        ln,
        r,
        "an animation must begin with 'contract', 'duration' and 'loop' lines in that order",
      );
    }
    return {
      kind: "animation",
      name,
      contract: out.contract,
      duration: out.duration,
      loop: out.loop,
      items,
      span: this.extent(ln),
    };
  }

  // ---- compositions -------------------------------------------------------------------------

  private instance(c: LogicalLine, t: Toks): InstanceNode {
    t.keyword("instance");
    const name = t.ident("instance name");
    t.finish();
    const out: { asset?: RefNode } = {};
    const items: InstanceItemNode[] = [];
    const r = this.children(c, (ic, index) => {
      const k = this.toks(ic);
      const span = this.lineSpan(ic);
      if (index === 0) {
        k.keyword("asset");
        out.asset = k.ref("asset reference");
        k.finish();
        return;
      }
      const kw = k.peekText();
      if (kw === "position" || kw === "rotation") {
        items.push({ kind: "transform", transform: this.transform(k) });
      } else if (kw === "pose") {
        k.keyword("pose");
        const ref = k.ref("pose reference");
        k.finish();
        items.push({ kind: "pose", ref, span });
      } else if (kw === "play") {
        k.keyword("play");
        const clip = k.ref("animation reference");
        k.keyword("at");
        const start = k.number("start time");
        k.finish();
        items.push({ kind: "play", clip, start, span });
      } else if (kw === "align") {
        k.keyword("align");
        const anchor = k.ident("own anchor name");
        k.keyword("to");
        const target = k.qualified("target instance.anchor");
        k.finish();
        items.push({ kind: "align", anchor, target, span });
      } else {
        k.fail(
          "syntax.unknown-field",
          `unknown instance item '${k.peek()?.text ?? ""}'`,
          k.peek(),
          {
            expected: "position, rotation, pose, play or align",
          },
        );
      }
    });
    this.needChildren(c, r, "an instance");
    if (!out.asset)
      return this.missing(
        c,
        r,
        `instance '${name.name}' must begin with 'asset <ref>'`,
      );
    return {
      kind: "instance",
      name,
      asset: out.asset,
      items,
      span: this.extent(c),
    };
  }

  private composition(ln: LogicalLine, tk: Toks): CompositionNode {
    tk.keyword("composition");
    const name = tk.ident("composition name");
    tk.finish();
    const durations: { value: NumLit; span: Span }[] = [];
    const instances: InstanceNode[] = [];
    const constraints: ConstraintNode[] = [];
    const r = this.children(ln, (c) => {
      const t = this.toks(c);
      const span = this.lineSpan(c);
      const kw = t.peekText();
      if (kw === "duration") {
        if (instances.length > 0) {
          t.fail(
            "syntax.field-order",
            "'duration' must come before the first instance",
            t.peek(),
          );
        }
        t.keyword("duration");
        const value = t.number("duration");
        t.finish();
        durations.push({ value, span });
      } else if (kw === "instance") {
        instances.push(this.instance(c, t));
      } else if (kw === "follow" || kw === "plant") {
        if (instances.length === 0) {
          t.fail(
            "syntax.field-order",
            `'${kw}' must come after the first instance`,
            t.peek(),
          );
        }
        t.keyword(kw);
        const chain = t.qualified("instance.chain");
        if (kw === "follow") {
          t.keyword("to");
          const target = t.qualified("instance.anchor");
          t.keyword("during");
          const { start, end } = t.timeRange();
          t.finish();
          constraints.push({ kind: "follow", chain, target, start, end, span });
        } else {
          t.keyword("during");
          const { start, end } = t.timeRange();
          t.finish();
          constraints.push({ kind: "plant", chain, start, end, span });
        }
      } else {
        t.fail(
          "syntax.unknown-field",
          `unknown composition item '${t.peek()?.text ?? ""}'`,
          t.peek(),
          {
            expected: "duration, instance, follow or plant",
          },
        );
      }
    });
    this.needChildren(ln, r, "a composition");
    if (instances.length === 0 && r.bad === 0 && r.count > 0) {
      this.sink.error(
        "parse",
        "syntax.missing-field",
        `composition '${name.name}' needs at least one instance`,
        this.lineSpan(ln),
      );
    }
    return {
      kind: "composition",
      name,
      durations,
      instances,
      constraints,
      span: this.extent(ln),
    };
  }

  // ---- production ---------------------------------------------------------------------------

  private production(ln: LogicalLine, tk: Toks): ProductionNode {
    tk.keyword("production");
    const name = tk.ident("production name");
    tk.finish();
    const fields: ProductionFieldNode[] = [];
    const r = this.children(ln, (c) => {
      const t = this.toks(c);
      const span = this.lineSpan(c);
      const kw = t.peekText();
      switch (kw) {
        case "projection": {
          t.keyword("projection");
          t.keyword("orthographic");
          t.finish();
          fields.push({ kind: "projection", value: "orthographic", span });
          return;
        }
        case "elevation":
        case "pixels_per_unit":
        case "fps":
        case "ambient": {
          t.keyword(kw);
          const value = t.number(kw);
          t.finish();
          fields.push({ kind: kw, value, span });
          return;
        }
        case "directions": {
          t.keyword("directions");
          const value = t.integer("direction count");
          t.finish();
          fields.push({ kind: "directions", value, span });
          return;
        }
        case "depth_range": {
          t.keyword("depth_range");
          const min = t.number("minimum depth");
          const max = t.number("maximum depth");
          t.finish();
          fields.push({ kind: "depth_range", min, max, span });
          return;
        }
        case "lighting_space": {
          t.keyword("lighting_space");
          const v = t.oneOf<LightingSpaceName>(
            "lighting space (world, asset or camera)",
            ["world", "asset", "camera"],
          );
          t.finish();
          fields.push({ kind: "lighting_space", value: v.value, span });
          return;
        }
        case "light": {
          t.keyword("light");
          t.keyword("direction");
          const direction = t.vec("direction");
          t.keyword("intensity");
          const intensity = t.number("intensity");
          t.finish();
          fields.push({ kind: "light", direction, intensity, span });
          return;
        }
        case "views": {
          t.keyword("views");
          t.finish();
          const views: { name: Id; azimuth: NumLit; span: Span }[] = [];
          const vr = this.children(c, (vl) => {
            const v = this.toks(vl);
            const vname = v.ident("view name");
            const azimuth = v.number("azimuth in degrees");
            v.finish();
            views.push({ name: vname, azimuth, span: this.lineSpan(vl) });
          });
          this.needChildren(c, vr, "'views'");
          fields.push({ kind: "views", views, span: this.extent(c) });
          return;
        }
        case "channels": {
          t.keyword("channels");
          t.finish();
          const channels: { name: "color" | "depth"; span: Span }[] = [];
          const cr = this.children(c, (cl) => {
            const ch = this.toks(cl);
            const v = ch.oneOf("channel (color or depth)", [
              "color",
              "depth",
            ] as const);
            ch.finish();
            channels.push({ name: v.value, span: v.span });
          });
          this.needChildren(c, cr, "'channels'");
          fields.push({ kind: "channels", channels, span: this.extent(c) });
          return;
        }
        default:
          t.fail(
            "syntax.unknown-field",
            `unknown production field '${t.peek()?.text ?? ""}'`,
            t.peek(),
            {
              expected:
                "projection, elevation, directions, views, pixels_per_unit, fps, depth_range, ambient, lighting_space, light or channels",
            },
          );
      }
    });
    this.needChildren(ln, r, "a production");
    return { kind: "production", name, fields, span: this.extent(ln) };
  }
}

/** Parses one document, adding syntax diagnostics to `sink`. The result is partial when errors exist. */
export function parseDocument(
  path: string,
  source: string,
  sink: DiagnosticSink,
): SyntaxDocument {
  const lines = scanLines(path, source, sink);
  return new Parser(path, lines, sink).parse();
}

/** Convenience wrapper returning diagnostics alongside the syntax tree. */
export function parse(path: string, source: string) {
  const sink = new DiagnosticSink();
  const document = parseDocument(path, source, sink);
  return { document, diagnostics: sink.list, ok: !sink.hasErrors };
}
