// Source snapshot, normalized document identity, explicit import closure, name index and typed lookup.
// Pure: reads only the caller-supplied snapshot (no filesystem, no global registry).

import type { DiagnosticSink, Span } from "./diagnostics";
import { parseDocument } from "./parser";
import type {
  DeclarationKind,
  DeclarationNode,
  ImportNode,
  RefNode,
  SyntaxDocument,
} from "./syntax";

/** Documents by path. A Map or a plain object; copied at the start of compilation. */
export type SourceSnapshot =
  ReadonlyMap<string, string> | Readonly<Record<string, string>>;

/**
 * Normalizes a slash-separated relative path: removes `.` and empty segments, folds `..`.
 * Returns null for absolute paths, drive letters, backslashes, empty paths and paths that escape the root.
 */
export function normalizePath(path: string): string | null {
  if (
    path === "" ||
    path.includes("\\") ||
    path.startsWith("/") ||
    /^[A-Za-z]:/.test(path)
  )
    return null;
  const out: string[] = [];
  for (const seg of path.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (out.length === 0) return null;
      out.pop();
    } else out.push(seg);
  }
  return out.length === 0 ? null : out.join("/");
}

/** Resolves an import path relative to the importing document; null when invalid. */
export function resolveImportPath(from: string, rel: string): string | null {
  if (
    rel === "" ||
    rel.includes("\\") ||
    rel.startsWith("/") ||
    /^[A-Za-z]:/.test(rel)
  )
    return null;
  const slash = from.lastIndexOf("/");
  const dir = slash < 0 ? "" : from.slice(0, slash + 1);
  return normalizePath(dir + rel);
}

export interface DocInfo {
  readonly path: string;
  readonly syntax: SyntaxDocument;
  readonly names: Map<string, DeclarationNode>;
  /** alias -> imported document path (null when the import could not be resolved). */
  readonly aliases: Map<string, { target: string | null; node: ImportNode }>;
}

export interface Found<K extends DeclarationKind = DeclarationKind> {
  readonly id: string;
  readonly doc: string;
  readonly node: Extract<DeclarationNode, { kind: K }>;
}

export const KIND_LABEL: Record<DeclarationKind, string> = {
  material: "material",
  palette: "palette",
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

export function declId(doc: string, name: string): string {
  return `${doc}#${name}`;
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

export class Workspace {
  readonly files = new Map<string, string>();
  readonly docs = new Map<string, DocInfo>();
  /** Documents in discovery order, entries first. */
  readonly order: string[] = [];
  readonly entries: string[] = [];

  constructor(
    snapshot: SourceSnapshot,
    entryPaths: readonly string[],
    private readonly sink: DiagnosticSink,
  ) {
    const pairs =
      snapshot instanceof Map
        ? [...snapshot.entries()]
        : Object.entries(snapshot);
    for (const [key, text] of pairs) {
      const norm = normalizePath(key);
      if (norm === null) {
        sink.error(
          "resolve",
          "workspace.invalid-path",
          `invalid document path '${key}' in the source snapshot`,
          null,
        );
        continue;
      }
      if (this.files.has(norm)) {
        sink.error(
          "resolve",
          "workspace.duplicate-document",
          `two snapshot paths normalize to '${norm}'`,
          null,
        );
        continue;
      }
      this.files.set(norm, text);
    }
    for (const e of entryPaths) {
      const norm = normalizePath(e);
      if (norm === null) {
        sink.error(
          "resolve",
          "workspace.invalid-path",
          `invalid entry document path '${e}'`,
          null,
        );
      } else if (!this.files.has(norm)) {
        sink.error(
          "resolve",
          "workspace.entry-missing",
          `entry document '${norm}' is not in the source snapshot`,
          null,
        );
      } else if (!this.entries.includes(norm)) this.entries.push(norm);
    }
  }

  /** Parses the entries and everything they explicitly import. */
  load(): void {
    const queue = [...this.entries];
    const queued = new Set(queue);
    while (queue.length > 0) {
      const path = queue.shift() as string;
      this.order.push(path);
      const syntax = parseDocument(path, this.files.get(path) ?? "", this.sink);
      const names = new Map<string, DeclarationNode>();
      const aliases = new Map<
        string,
        { target: string | null; node: ImportNode }
      >();
      this.docs.set(path, { path, syntax, names, aliases });
      for (const imp of syntax.imports) {
        const target = resolveImportPath(path, imp.path);
        let ok: string | null = null;
        if (target === null) {
          this.sink.error(
            "resolve",
            "import.invalid-path",
            `invalid import path "${imp.path}" (use a relative, slash-separated path that stays inside the workspace)`,
            imp.pathSpan,
          );
        } else if (!this.files.has(target)) {
          this.sink.error(
            "resolve",
            "import.missing",
            `imported document '${target}' (from "${imp.path}") is not in the source snapshot`,
            imp.pathSpan,
            { expected: "a document in the snapshot", actual: target },
          );
        } else ok = target;
        if (aliases.has(imp.alias.name)) {
          this.sink.error(
            "resolve",
            "import.duplicate-alias",
            `import alias '${imp.alias.name}' is declared twice`,
            imp.alias.span,
            {
              related: [
                {
                  message: "first import",
                  span: aliases.get(imp.alias.name)?.node.alias.span ?? null,
                },
              ],
            },
          );
        } else aliases.set(imp.alias.name, { target: ok, node: imp });
        if (ok && !queued.has(ok)) {
          queued.add(ok);
          queue.push(ok);
        }
      }
    }
  }

  /** Builds name indexes and reports duplicate names, alias collisions and import cycles. */
  index(): void {
    for (const doc of this.docs.values()) {
      for (const node of doc.syntax.declarations) {
        const prior = doc.names.get(node.name.name);
        if (prior) {
          this.sink.error(
            "resolve",
            "decl.duplicate",
            `'${node.name.name}' is declared more than once in ${doc.path} (names are unique per document across all declaration kinds)`,
            node.name.span,
            {
              related: [
                {
                  message: `first declaration (${prior.kind})`,
                  span: prior.name.span,
                },
              ],
            },
          );
          continue;
        }
        doc.names.set(node.name.name, node);
        const alias = doc.aliases.get(node.name.name);
        if (alias) {
          this.sink.error(
            "resolve",
            "decl.alias-collision",
            `declaration '${node.name.name}' collides with an import alias of the same name`,
            node.name.span,
            {
              related: [
                { message: "import alias", span: alias.node.alias.span },
              ],
            },
          );
        }
      }
    }
    this.checkImportCycles();
  }

  private checkImportCycles(): void {
    const state = new Map<string, 1 | 2>();
    const stack: string[] = [];
    const visit = (path: string): void => {
      state.set(path, 1);
      stack.push(path);
      const doc = this.docs.get(path);
      for (const a of doc?.aliases.values() ?? []) {
        const t = a.target;
        if (t === null) continue;
        const s = state.get(t);
        if (s === 1) {
          const cycle = [...stack.slice(stack.indexOf(t)), t];
          this.sink.error(
            "resolve",
            "import.cycle",
            `import cycle: ${cycle.join(" -> ")}`,
            a.node.pathSpan,
          );
        } else if (s === undefined) visit(t);
      }
      stack.pop();
      state.set(path, 2);
    };
    for (const p of this.order) if (!state.has(p)) visit(p);
  }

  /**
   * Resolves a reference written in `fromDoc` to a declaration of `kind`.
   * Unqualified names resolve in `fromDoc`; `alias.name` in the imported document only.
   * Reports and returns undefined on failure.
   */
  lookup<K extends DeclarationKind>(
    fromDoc: string,
    ref: RefNode,
    kind: K,
    what: string,
    extras: { declaration?: string; member?: string } = {},
  ): Found<K> | undefined {
    const doc = this.docs.get(fromDoc);
    if (!doc) return undefined;
    const label = KIND_LABEL[kind];
    let targetDoc: DocInfo | undefined = doc;
    if (ref.alias !== null) {
      const alias = doc.aliases.get(ref.alias);
      if (!alias) {
        this.sink.error(
          "resolve",
          "ref.unknown-alias",
          `unknown import alias '${ref.alias}' in ${what}${suggest(ref.alias, doc.aliases.keys())}`,
          ref.span,
          {
            ...extras,
            expected: "an alias declared with 'import \"path\" as alias'",
            actual: ref.alias,
          },
        );
        return undefined;
      }
      if (alias.target === null) return undefined; // already reported at the import
      targetDoc = this.docs.get(alias.target);
    }
    const node = targetDoc?.names.get(ref.name);
    if (!targetDoc || !node) {
      if (ref.alias === null && doc.aliases.has(ref.name)) {
        this.sink.error(
          "resolve",
          "ref.alias-as-declaration",
          `'${ref.name}' is an import alias, not a ${label}; write ${ref.name}.<name>`,
          ref.span,
          extras,
        );
        return undefined;
      }
      const candidates = [...(targetDoc?.names.values() ?? [])]
        .filter((n) => n.kind === kind)
        .map((n) => n.name.name);
      this.sink.error(
        "resolve",
        "ref.unknown",
        `unknown ${label} '${ref.alias ? `${ref.alias}.` : ""}${ref.name}' in ${what}${suggest(ref.name, candidates)}`,
        ref.span,
        {
          ...extras,
          expected: label,
          actual: `no declaration '${ref.name}' in ${targetDoc?.path ?? fromDoc}`,
        },
      );
      return undefined;
    }
    if (node.kind !== kind) {
      this.sink.error(
        "resolve",
        "ref.wrong-kind",
        `'${ref.alias ? `${ref.alias}.` : ""}${ref.name}' is a ${KIND_LABEL[node.kind]} but ${what} requires a ${label}`,
        ref.span,
        {
          ...extras,
          expected: label,
          actual: KIND_LABEL[node.kind],
          related: [
            {
              message: `declared here as ${KIND_LABEL[node.kind]}`,
              span: node.name.span,
            },
          ],
        },
      );
      return undefined;
    }
    return {
      id: declId(targetDoc.path, ref.name),
      doc: targetDoc.path,
      node: node as Found<K>["node"],
    };
  }
}

export function spanText(span: Span | null): string {
  return span ? `${span.document}:${span.line}:${span.column}` : "<workspace>";
}
