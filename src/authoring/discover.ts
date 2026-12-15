// Selective discovery over catalog records and separate technical compatibility. Hard criteria
// filter; soft preferences only describe; unknown required compatibility is never success.

import type { CatalogRecord } from "./catalog";
import type { Scalar } from "./types";
import { descendants, type Vocabulary } from "./vocab";

export type PropertyOp = "eq" | "ne" | "gte" | "lte" | "gt" | "lt";
export interface PropertyPredicate {
  readonly key: string;
  readonly op: PropertyOp;
  readonly value: Scalar;
}
export interface Query {
  readonly kind?: string | readonly string[];
  /** Category including descendants. */
  readonly category?: string;
  /** Material including narrower materials (broader relation, one direction). */
  readonly material?: string;
  /** Hard canonical facet values: every listed value must be present (any: at least one). */
  readonly facets?: Readonly<
    Record<string, readonly string[] | { readonly any: readonly string[] }>
  >;
  /** Hard typed property predicates; an absent or differently typed property never satisfies. */
  readonly properties?: readonly PropertyPredicate[];
  /** Region/provides role (including child roles). */
  readonly provides?: string;
  /** Soft preferences: described in the result, never excluding. */
  readonly prefer?: Readonly<Record<string, readonly string[]>>;
}
export interface Candidate {
  readonly id: string;
  readonly kind: string;
  readonly category?: string;
  readonly source: string;
  readonly summary?: string;
  readonly preference?: {
    readonly matched: readonly string[];
    readonly unspecified: readonly string[];
    readonly mismatched: readonly string[];
  };
}

const valuesOf = (r: CatalogRecord, facet: string): string[] => {
  const v = (r.intrinsic?.[facet] ?? r.suitability?.[facet]) as unknown;
  if (v === undefined) return [];
  return Array.isArray(v) ? (v as string[]) : [v as string];
};

/** Facet value matches directly or, for materials, through narrower values (steel under metal). */
function facetHas(
  vocab: Vocabulary,
  facet: string,
  held: readonly string[],
  wanted: string,
): boolean {
  if (held.includes(wanted)) return true;
  if (facet !== "material") return false;
  const terms = vocab.facets.get("material")?.values;
  if (!terms) return false;
  const narrower = descendants(terms, wanted, "broader");
  return held.some((h) => narrower.has(h));
}

export function compare(
  op: PropertyOp,
  have: Scalar | undefined,
  want: Scalar,
): boolean {
  if (have === undefined || typeof have !== typeof want) return false;
  switch (op) {
    case "eq":
      return have === want;
    case "ne":
      return have !== want;
    default:
      if (typeof have !== "number" || typeof want !== "number") return false;
      return op === "gte"
        ? have >= want
        : op === "lte"
          ? have <= want
          : op === "gt"
            ? have > want
            : have < want;
  }
}

export function discover(
  records: readonly CatalogRecord[],
  vocab: Vocabulary,
  q: Query,
): Candidate[] {
  const kinds =
    q.kind === undefined
      ? null
      : new Set(Array.isArray(q.kind) ? q.kind : [q.kind]);
  const cats = q.category
    ? descendants(vocab.categories, q.category, "parent")
    : null;
  if (q.category && !vocab.categories.has(q.category))
    throw new Error(`unknown category '${q.category}'`);
  const roles = q.provides
    ? descendants(vocab.roles, q.provides, "parent")
    : null;
  const out: Candidate[] = [];
  for (const r of [...records].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  )) {
    if (kinds && !kinds.has(r.kind)) continue;
    if (cats && !(r.category && cats.has(r.category))) continue;
    if (
      q.material &&
      !facetHas(vocab, "material", valuesOf(r, "material"), q.material)
    )
      continue;
    if (q.facets) {
      let ok = true;
      for (const [facet, want] of Object.entries(q.facets)) {
        const held = valuesOf(r, facet);
        const any = !Array.isArray(want);
        const list = Array.isArray(want)
          ? (want as readonly string[])
          : (want as { any: readonly string[] }).any;
        const hit = (v: string): boolean => facetHas(vocab, facet, held, v);
        if (!(any ? list.some(hit) : list.every(hit))) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
    }
    if (
      q.properties &&
      !q.properties.every((p) =>
        compare(p.op, r.properties?.[p.key] as Scalar | undefined, p.value),
      )
    )
      continue;
    if (roles && !(r.provides ?? []).some((p) => roles.has(p))) continue;
    let preference: Candidate["preference"];
    if (q.prefer) {
      const matched: string[] = [];
      const unspecified: string[] = [];
      const mismatched: string[] = [];
      for (const [facet, wants] of Object.entries(q.prefer)) {
        const held = valuesOf(r, facet);
        for (const w of wants) {
          if (held.length === 0) unspecified.push(`${facet}.${w}`);
          else if (facetHas(vocab, facet, held, w))
            matched.push(`${facet}.${w}`);
          else mismatched.push(`${facet}.${w}`);
        }
      }
      preference = { matched, unspecified, mismatched };
    }
    out.push({
      id: r.id,
      kind: r.kind,
      ...(r.category ? { category: r.category } : {}),
      source: r.source,
      ...(r.summary ? { summary: r.summary } : {}),
      ...(preference ? { preference } : {}),
    });
  }
  return out;
}

// ---- technical compatibility ----------------------------------------------------------------------

type Size3 = readonly [number, number, number];
/** Each extent of `a` is at most the matching extent of `b`. */
const fits = (a: Size3, b: Size3): boolean =>
  a[0] <= b[0] && a[1] <= b[1] && a[2] <= b[2];
/** The three extents in ascending order. */
const ascending = (s: Size3): Size3 => {
  const lo = Math.min(s[0], s[1], s[2]);
  const hi = Math.max(s[0], s[1], s[2]);
  return [lo, s[0] + s[1] + s[2] - lo - hi, hi];
};

export interface ResolvedFacts {
  /** Occupied bounds size (cm) in the model's own frame, or null for no occupancy. */
  readonly occupiedSizeCm: readonly [number, number, number] | null;
  readonly regions: readonly {
    readonly id: string;
    readonly role: string;
    readonly sizeCm: readonly [number, number, number];
  }[];
  readonly properties: Readonly<Record<string, Scalar>>;
  readonly provides?: readonly string[];
}
export type Requirement =
  | {
      readonly type: "fits_within";
      readonly sizeCm: readonly [number, number, number];
      readonly anyOrientation?: boolean;
    }
  | {
      readonly type: "region";
      readonly role: string;
      readonly minSizeCm?: readonly [number, number, number];
      readonly count?: number;
    }
  | {
      readonly type: "property";
      readonly key: string;
      readonly op: PropertyOp;
      readonly value: Scalar;
    };
export interface Verdict {
  readonly requirement: Requirement;
  readonly status: "matched" | "failed" | "unknown";
  readonly detail: string;
}

/** Evaluate required fit against actual resolved facts; `facts` null means the configuration is unresolved. */
export function checkCompatibility(
  facts: ResolvedFacts | null,
  reqs: readonly Requirement[],
  vocab: Vocabulary,
): { compatible: boolean; verdicts: Verdict[] } {
  const verdicts: Verdict[] = reqs.map((requirement): Verdict => {
    if (!facts)
      return {
        requirement,
        status: "unknown",
        detail: "no resolved configuration (parameters or source unresolved)",
      };
    if (requirement.type === "fits_within") {
      if (!facts.occupiedSizeCm)
        return {
          requirement,
          status: "unknown",
          detail: "the configuration has no occupied geometry to measure",
        };
      const have = facts.occupiedSizeCm;
      const need = requirement.sizeCm;
      const ok = requirement.anyOrientation
        ? fits(ascending(have), ascending(need))
        : fits(have, need);
      return {
        requirement,
        status: ok ? "matched" : "failed",
        detail: `occupied ${have.join("x")} cm vs allowed ${need.join("x")} cm`,
      };
    }
    if (requirement.type === "region") {
      const roles = descendants(vocab.roles, requirement.role, "parent");
      const found = facts.regions.filter(
        (r) =>
          roles.has(r.role) &&
          (!requirement.minSizeCm || fits(requirement.minSizeCm, r.sizeCm)),
      );
      const need = requirement.count ?? 1;
      return {
        requirement,
        status: found.length >= need ? "matched" : "failed",
        detail: `${found.length} matching region(s), need ${need}`,
      };
    }
    const have = facts.properties[requirement.key];
    if (have === undefined)
      return {
        requirement,
        status: "unknown",
        detail: `property '${requirement.key}' is not provided by this configuration`,
      };
    return {
      requirement,
      status: compare(requirement.op, have, requirement.value)
        ? "matched"
        : "failed",
      detail: `${requirement.key} = ${String(have)}`,
    };
  });
  return {
    compatible:
      verdicts.length > 0 && verdicts.every((v) => v.status === "matched"),
    verdicts,
  };
}
