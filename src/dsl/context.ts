// Shared resolver context: workspace, diagnostics, memoized declaration results and cycle tracking.

import type { DiagnosticExtras, DiagnosticSink, Span } from "./diagnostics";
import type { DeclId, MaterialIdentity, ResolvedMaterial } from "./model";
import type { DeclarationKind, RefNode } from "./syntax";
import type { Found, Workspace } from "./workspace";

export class Ctx {
  private readonly cache = new Map<DeclId, unknown>();
  private readonly stack: DeclId[] = [];
  /** Geometry declarations by id, so evaluation can follow include references. */
  readonly geometries = new Map<DeclId, Found<"geometry">>();
  /** Geometry ids that take part in an expansion cycle (never evaluated). */
  readonly cyclic = new Set<DeclId>();
  constructor(
    readonly ws: Workspace,
    readonly sink: DiagnosticSink,
  ) {}

  error(
    code: string,
    message: string,
    span: Span | null,
    extras: DiagnosticExtras = {},
  ): void {
    this.sink.error("resolve", code, message, span, extras);
  }

  lookup<K extends DeclarationKind>(
    fromDoc: string,
    ref: RefNode,
    kind: K,
    what: string,
    extras: { declaration?: string; member?: string } = {},
  ): Found<K> | undefined {
    return this.ws.lookup(fromDoc, ref, kind, what, extras);
  }

  /** Memoizes a declaration build; failures (undefined) are cached too so errors are reported once. */
  cached<T>(id: DeclId, build: () => T | undefined): T | undefined {
    if (this.cache.has(id)) return this.cache.get(id) as T | undefined;
    this.stack.push(id);
    let value: T | undefined;
    try {
      value = build();
    } finally {
      this.stack.pop();
    }
    this.cache.set(id, value);
    return value;
  }

  /** Previously built result for `id` (undefined when not built yet or when it failed). */
  peek<T>(id: DeclId): T | undefined {
    return this.cache.get(id) as T | undefined;
  }

  isDone(id: DeclId): boolean {
    return this.cache.has(id);
  }

  /** If `id` is currently being built, returns the dependency chain closing back on it. */
  cycleThrough(id: DeclId): DeclId[] | null {
    const i = this.stack.indexOf(id);
    return i < 0 ? null : [...this.stack.slice(i), id];
  }

  /** Materials by declaration, memoized. */
  material(found: Found<"material">): ResolvedMaterial {
    const out = this.cached<ResolvedMaterial>(found.id, () => {
      const n = found.node;
      const identity = materialIdentity(
        found.id,
        n.name.name,
        found.doc,
        n.color.value,
      );
      return {
        kind: "material",
        id: found.id,
        name: n.name.name,
        document: found.doc,
        span: n.name.span,
        color: n.color.value,
        identity,
      };
    });
    return out as ResolvedMaterial;
  }
}

export function materialIdentity(
  id: string,
  name: string,
  document: string,
  color: string,
): MaterialIdentity {
  return { id, color, named: true, name, document };
}

export function inlineMaterial(color: string): MaterialIdentity {
  return {
    id: `rgb:${color}`,
    color,
    named: false,
    name: null,
    document: null,
  };
}
