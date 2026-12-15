// Library loading: vocabulary + every manifest below the library root, validated as one set.

import { type Manifest, validateManifest } from "./manifest";
import type { FileSource } from "./source";
import type { Diagnostic } from "./types";
import { checkHierarchy, loadVocabulary, type Vocabulary } from "./vocab";

export interface LoadedManifest {
  readonly manifest: Manifest;
  /** Path of the manifest relative to the library root. */
  readonly path: string;
}
export interface Library {
  readonly vocab: Vocabulary;
  readonly manifests: readonly LoadedManifest[];
  readonly byId: ReadonlyMap<string, LoadedManifest>;
  readonly diagnostics: readonly Diagnostic[];
}

/** Manifests are every `<dir>/manifest.json` outside the vocabulary directory. */
export function loadLibrary(src: FileSource): Library {
  const vocab = loadVocabulary(src);
  const diagnostics: Diagnostic[] = [];
  for (const [what, terms, link] of [
    ["category", vocab.categories, "parent"],
    ["material", vocab.facets.get("material")?.values, "broader"],
    ["role", vocab.roles, "parent"],
  ] as const)
    if (terms)
      for (const p of checkHierarchy(terms, link))
        diagnostics.push({
          severity: "error",
          code: "vocab.hierarchy",
          message: `${what}: ${p}`,
        });
  const manifests: LoadedManifest[] = [];
  const byId = new Map<string, LoadedManifest>();
  for (const path of src
    .list("")
    .filter(
      (p) => p.endsWith("/manifest.json") && !p.startsWith("vocabulary/"),
    )) {
    let raw: unknown;
    try {
      raw = JSON.parse(src.read(path) as string);
    } catch (e) {
      diagnostics.push({
        severity: "error",
        code: "manifest.invalid-json",
        message: (e as Error).message,
        path,
      });
      continue;
    }
    const r = validateManifest(raw, path, vocab);
    diagnostics.push(...r.diagnostics);
    if (!r.manifest) continue;
    const loaded = { manifest: r.manifest, path };
    const dup = byId.get(r.manifest.id);
    if (dup) {
      diagnostics.push({
        severity: "error",
        code: "manifest.duplicate-id",
        message: `id '${r.manifest.id}' is declared by '${dup.path}' and '${path}'`,
        path,
      });
      continue;
    }
    byId.set(r.manifest.id, loaded);
    manifests.push(loaded);
  }
  manifests.sort((a, b) =>
    a.manifest.id < b.manifest.id ? -1 : a.manifest.id > b.manifest.id ? 1 : 0,
  );
  // Explicit declared dependencies must resolve and be acyclic.
  for (const m of manifests)
    for (const u of m.manifest.uses ?? [])
      if (!byId.has(u))
        diagnostics.push({
          severity: "error",
          code: "manifest.unresolved-use",
          message: `'${m.manifest.id}' uses unknown reusable '${u}'`,
          path: m.path,
        });
  const state = new Map<string, 1 | 2>();
  const visit = (id: string, stack: string[]): void => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) {
      diagnostics.push({
        severity: "error",
        code: "manifest.cycle",
        message: `dependency cycle: ${[...stack, id].join(" -> ")}`,
      });
      return;
    }
    state.set(id, 1);
    for (const u of byId.get(id)?.manifest.uses ?? [])
      if (byId.has(u)) visit(u, [...stack, id]);
    state.set(id, 2);
  };
  for (const m of manifests) visit(m.manifest.id, []);
  return { vocab, manifests, byId, diagnostics };
}
