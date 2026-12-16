// Deterministic derived catalog: one JSONL record per reusable, generated from authoritative
// manifests. Never hand edited; `check` diagnoses stale, missing and duplicate records.

import { compactLine, normalizeEol } from "./json";
import type { Library, LoadedManifest } from "./library";
import type { Json, ParamSpec } from "./types";

export const CATALOG_PATH = "catalog.jsonl";
const ORDER = [
  "id",
  "kind",
  "source",
  "category",
  "targets",
  "intrinsic",
  "suitability",
  "properties",
  "provides",
  "parameters",
  "uses",
  "technical",
  "summary",
];

export interface CatalogRecord {
  readonly id: string;
  readonly kind: string;
  /** Manifest path relative to the library root. */
  readonly source: string;
  readonly category?: string;
  readonly targets?: readonly string[];
  readonly intrinsic?: Record<string, Json>;
  readonly suitability?: Record<string, Json>;
  readonly properties?: Record<string, Json>;
  readonly provides?: readonly string[];
  /**
   * Complete parameter metadata derived from the definition's one configuration schema, so that
   * planners and `describe` need not evaluate any module.
   */
  readonly parameters?: readonly ParamSpec[];
  readonly uses?: readonly string[];
  /** Authoritative technical data derived by resolution where available. */
  readonly technical?: Record<string, Json>;
  readonly summary?: string;
}

/** What catalog generation derives by evaluating one reusable's definition. */
export interface Derived {
  readonly parameters?: readonly ParamSpec[];
  readonly technical?: Record<string, Json>;
}
export type Derive = (m: LoadedManifest) => Derived;

export function recordOf(m: LoadedManifest, derive?: Derive): CatalogRecord {
  const x = m.manifest;
  const { parameters, technical } = derive?.(m) ?? {};
  return {
    id: x.id,
    kind: x.kind,
    source: m.path,
    ...(x.category ? { category: x.category } : {}),
    ...(x.targets ? { targets: x.targets } : {}),
    ...(x.intrinsic ? { intrinsic: x.intrinsic as Record<string, Json> } : {}),
    ...(x.suitability
      ? { suitability: x.suitability as Record<string, Json> }
      : {}),
    ...(x.properties
      ? { properties: x.properties as Record<string, Json> }
      : {}),
    ...(x.provides ? { provides: x.provides } : {}),
    ...(parameters?.length ? { parameters } : {}),
    ...(x.uses ? { uses: x.uses } : {}),
    ...(technical && Object.keys(technical).length ? { technical } : {}),
    ...(x.summary ? { summary: x.summary } : {}),
  };
}

export function generateCatalog(lib: Library, derive?: Derive): string {
  const lines = lib.manifests.map((m) =>
    compactLine(recordOf(m, derive) as unknown as Json, ORDER),
  );
  return lines.length ? `${lines.join("\n")}\n` : "";
}

export function parseCatalog(text: string): CatalogRecord[] {
  return normalizeEol(text)
    .split("\n")
    .filter((l) => l.trim().length > 0)
    .map((l, i) => {
      try {
        return JSON.parse(l) as CatalogRecord;
      } catch (e) {
        throw new Error(
          `catalog line ${i + 1} is not valid JSON: ${(e as Error).message}`,
        );
      }
    });
}

export interface CatalogCheck {
  readonly ok: boolean;
  readonly problems: readonly string[];
}

/** Compare the tracked catalog with what the authoritative manifests generate (LF/CRLF equivalent). */
export function checkCatalog(
  lib: Library,
  tracked: string | null,
  derive?: Derive,
): CatalogCheck {
  const expected = generateCatalog(lib, derive);
  if (tracked === null)
    return {
      ok: false,
      problems: [
        `${CATALOG_PATH} is missing; run 'bun run asset -- catalog generate'`,
      ],
    };
  const have = normalizeEol(tracked);
  if (have === expected) return { ok: true, problems: [] };
  const problems: string[] = [];
  let records: CatalogRecord[] = [];
  try {
    records = parseCatalog(have);
  } catch (e) {
    problems.push((e as Error).message);
  }
  const seen = new Map<string, number>();
  for (const r of records) seen.set(r.id, (seen.get(r.id) ?? 0) + 1);
  for (const [id, n] of seen)
    if (n > 1) problems.push(`duplicate catalog record '${id}' (${n} lines)`);
  const want = new Map(
    parseCatalog(expected).map((r) => [
      r.id,
      compactLine(r as unknown as Json, ORDER),
    ]),
  );
  const got = new Map(
    records.map((r) => [r.id, compactLine(r as unknown as Json, ORDER)]),
  );
  for (const id of want.keys())
    if (!got.has(id)) problems.push(`missing catalog record '${id}'`);
  for (const id of got.keys())
    if (!want.has(id)) problems.push(`catalog record '${id}' has no manifest`);
  for (const [id, line] of want)
    if (got.has(id) && got.get(id) !== line)
      problems.push(`stale catalog record '${id}'`);
  if (problems.length === 0)
    problems.push(
      "catalog ordering or formatting differs from the generated form",
    );
  problems.push("run 'bun run asset -- catalog generate' to regenerate");
  return { ok: false, problems };
}

/** Records that no longer describe their manifest (derived fields are not re-evaluated here). */
export function staleRecords(
  lib: Library,
  records: readonly CatalogRecord[],
): string[] {
  const identity = (r: CatalogRecord): string => {
    const { parameters: _p, technical: _t, ...rest } = r;
    return compactLine(rest as unknown as Json, ORDER);
  };
  const have = new Map(records.map((r) => [r.id, r]));
  const problems: string[] = [];
  for (const m of lib.manifests) {
    const r = have.get(m.manifest.id);
    if (!r) problems.push(`missing catalog record '${m.manifest.id}'`);
    else if (identity(r) !== identity(recordOf(m)))
      problems.push(`stale catalog record '${m.manifest.id}'`);
  }
  for (const id of have.keys())
    if (!lib.byId.has(id))
      problems.push(`catalog record '${id}' has no manifest`);
  return problems;
}
