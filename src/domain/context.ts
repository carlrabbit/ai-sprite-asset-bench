// Shared resolver context: the typed declaration index, diagnostics, memoized results and cycle
// tracking.

import type { DeclarationKind, Declarations, InputOf } from "./declarations";
import type { DiagnosticExtras, DiagnosticSink } from "./diagnostics";
import type { DeclId, MaterialIdentity, ResolvedMaterial } from "./model";

export const KIND_LABEL: Record<DeclarationKind, string> = {
  material: "material",
  geometry: "geometry",
  rig_contract: "rig contract",
  rig: "rig",
  appearance: "appearance",
  asset: "asset",
  pose: "pose",
  animation: "animation",
  composition: "composition",
  production: "production",
};

/** `<source>#<name>` split into its two parts. */
export function splitId(id: string): { document: string; name: string } {
  const at = id.lastIndexOf("#");
  return { document: id.slice(0, at), name: id.slice(at + 1) };
}

function edit(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0] ?? 0;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j] ?? 0;
      prev[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (prev[j - 1] ?? 0) + 1,
        diag + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diag = tmp;
    }
  }
  return prev[b.length] ?? 0;
}

export function suggest(name: string, candidates: Iterable<string>): string {
  let best: string | null = null;
  let bestD = 3;
  for (const c of candidates) {
    const d = edit(name, c);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best ? ` (did you mean '${best}'?)` : "";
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

export class Ctx {
  private readonly cache = new Map<string, unknown>();
  private readonly stack: string[] = [];

  constructor(
    readonly index: ReadonlyMap<DeclId, Declarations>,
    readonly sink: DiagnosticSink,
  ) {}

  error(
    code: string,
    message: string,
    extras: DiagnosticExtras = {},
  ): undefined {
    this.sink.error("resolve", code, message, extras);
    return undefined;
  }

  /** Resolves a reference to a declaration of `kind`; reports and returns undefined on failure. */
  lookup<K extends DeclarationKind>(
    id: string,
    kind: K,
    what: string,
    extras: DiagnosticExtras = {},
  ): InputOf<K> | undefined {
    const node = this.index.get(id);
    if (!node) {
      const known = [...this.index.values()]
        .filter((d) => d.kind === kind)
        .map((d) => d.id);
      return this.error(
        "ref.unknown",
        `unknown ${KIND_LABEL[kind]} '${id}' in ${what}${suggest(id, known)}`,
        { ...extras, expected: KIND_LABEL[kind] },
      );
    }
    if (node.kind !== kind)
      return this.error(
        "ref.wrong-kind",
        `'${id}' is a ${KIND_LABEL[node.kind]} but ${what} requires a ${KIND_LABEL[kind]}`,
        {
          ...extras,
          expected: KIND_LABEL[kind],
          actual: KIND_LABEL[node.kind],
        },
      );
    return node as InputOf<K>;
  }

  /** Memoizes a declaration build; failures (undefined) are cached too so errors are reported once. */
  cached<T>(key: string, build: () => T | undefined): T | undefined {
    if (this.cache.has(key)) return this.cache.get(key) as T | undefined;
    this.stack.push(key);
    let value: T | undefined;
    try {
      value = build();
    } finally {
      this.stack.pop();
    }
    this.cache.set(key, value);
    return value;
  }

  /** Previously built result for `key` (undefined when not built yet or when it failed). */
  peek<T>(key: string): T | undefined {
    return this.cache.get(key) as T | undefined;
  }

  /** If `key` is currently being built, returns the dependency chain closing back on it. */
  cycleThrough(key: string): string[] | null {
    const i = this.stack.indexOf(key);
    return i < 0 ? null : [...this.stack.slice(i), key];
  }

  /** The identity of a material reference: a named declaration or an inline color. */
  material(
    ref: string,
    what: string,
    extras: DiagnosticExtras = {},
  ): MaterialIdentity | undefined {
    if (ref.startsWith("#")) return inlineMaterial(ref);
    const node = this.lookup(ref, "material", what, extras);
    return node ? this.materialDeclaration(node).identity : undefined;
  }

  materialDeclaration(node: InputOf<"material">): ResolvedMaterial {
    return this.cached<ResolvedMaterial>(node.id, () => {
      const { document, name } = splitId(node.id);
      const tint = node.recolorable ? { recolorable: true } : {};
      if (node.recolorable && node.color.toUpperCase() !== "#FFFFFF")
        this.error(
          "material.recolorable-not-white",
          `material '${name}' is recolorable, so its base color must be #FFFFFF (found ${node.color}); a tint multiplies the base`,
          { declaration: node.id, expected: "#FFFFFF", actual: node.color },
        );
      return {
        kind: "material",
        id: node.id,
        name,
        document,
        color: node.color,
        identity: {
          id: node.id,
          color: node.color,
          named: true,
          name,
          document,
          ...tint,
        },
      };
    }) as ResolvedMaterial;
  }
}
