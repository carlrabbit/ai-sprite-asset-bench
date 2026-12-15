// Active controlled vocabulary: exact canonical records loaded from library/vocabulary.

import type { FileSource } from "./source";
import { AuthoringError } from "./types";

export interface Term {
  readonly id: string;
  readonly definition: string;
  readonly parent?: string;
  readonly broader?: string;
}
export interface Facet {
  readonly id: string;
  readonly axis: "intrinsic" | "suitability";
  readonly cardinality: "single" | "multiple";
  readonly applicability: string;
  readonly values: ReadonlyMap<string, Term>;
}
export interface Vocabulary {
  readonly categories: ReadonlyMap<string, Term>;
  readonly facets: ReadonlyMap<string, Facet>;
  readonly roles: ReadonlyMap<string, Term & { primitive?: string }>;
  readonly kinds: ReadonlyMap<string, Term>;
  readonly primitives: ReadonlyMap<string, Term>;
  readonly effects: ReadonlyMap<string, Term>;
}

const json = (src: FileSource, path: string): unknown[] => {
  const text = src.read(path);
  if (text === null)
    throw new AuthoringError(
      "vocab.missing",
      `vocabulary file '${path}' is missing`,
    );
  try {
    const v = JSON.parse(text);
    if (!Array.isArray(v)) throw new Error("not an array");
    return v;
  } catch (e) {
    throw new AuthoringError(
      "vocab.invalid",
      `vocabulary file '${path}' is not valid JSON records: ${(e as Error).message}`,
    );
  }
};
const termMap = <T extends Term>(rows: unknown[]): Map<string, T> =>
  new Map(rows.map((r) => [(r as T).id, r as T]));

export function loadVocabulary(
  src: FileSource,
  root = "vocabulary",
): Vocabulary {
  const catIndex = json(src, `${root}/categories/index.json`) as {
    file: string;
  }[];
  const categories = new Map<string, Term>();
  for (const f of catIndex)
    for (const [id, t] of termMap<Term>(
      json(src, `${root}/categories/${f.file}`),
    ))
      categories.set(id, t);
  const facetIndex = json(src, `${root}/facets/index.json`) as {
    id: string;
    axis: "intrinsic" | "suitability";
    cardinality: "single" | "multiple";
    applicability: string;
    file: string;
  }[];
  const facets = new Map<string, Facet>();
  for (const f of facetIndex)
    facets.set(f.id, {
      id: f.id,
      axis: f.axis,
      cardinality: f.cardinality,
      applicability: f.applicability,
      values: termMap<Term>(json(src, `${root}/facets/${f.file}`)),
    });
  return {
    categories,
    facets,
    roles: termMap(json(src, `${root}/spatial/role.json`)),
    kinds: termMap(json(src, `${root}/spatial/kind.json`)),
    primitives: termMap(json(src, `${root}/spatial/primitive.json`)),
    effects: termMap(json(src, `${root}/spatial/effect.json`)),
  };
}

/** The node and every descendant (delimiter-aware: traversal of parent links, not text prefix). */
export function descendants(
  terms: ReadonlyMap<string, Term>,
  id: string,
  link: "parent" | "broader",
): Set<string> {
  const kids = new Map<string, string[]>();
  for (const t of terms.values()) {
    const p = t[link];
    if (p) kids.set(p, [...(kids.get(p) ?? []), t.id]);
  }
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const n = stack.pop() as string;
    if (out.has(n)) continue; // cycle guard
    out.add(n);
    stack.push(...(kids.get(n) ?? []));
  }
  return out;
}

/** Detect invalid parent/broader references and cycles in a term table. */
export function checkHierarchy(
  terms: ReadonlyMap<string, Term>,
  link: "parent" | "broader",
): string[] {
  const problems: string[] = [];
  for (const t of terms.values()) {
    const p = t[link];
    if (p && !terms.has(p))
      problems.push(`'${t.id}' has unknown ${link} '${p}'`);
    let at: string | undefined = p;
    const seen = new Set([t.id]);
    while (at) {
      if (seen.has(at)) {
        problems.push(`'${t.id}' is in a ${link} cycle`);
        break;
      }
      seen.add(at);
      at = terms.get(at)?.[link];
    }
  }
  return problems;
}
