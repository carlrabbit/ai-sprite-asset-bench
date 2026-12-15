// Deterministic derived catalog: one JSONL record per reusable, generated from authoritative
// manifests. Never hand edited; `check` diagnoses stale, missing and duplicate records.

import { compactLine, normalizeEol } from "./json";
import type { Library, LoadedManifest } from "./library";
import type { Json } from "./types";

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
  /** Compact parameter summary: name -> "type[min..max]|enum". */
  readonly parameters?: Record<string, string>;
  readonly uses?: readonly string[];
  /** Authoritative technical data derived by resolution where available. */
  readonly technical?: Record<string, Json>;
  readonly summary?: string;
}

function summarizeParam(p: {
  type: string;
  min?: number;
  max?: number;
  allowed?: readonly unknown[];
  required?: boolean;
}): string {
  let s = p.type;
  if (p.allowed) s += `{${p.allowed.join("|")}}`;
  else if (p.min !== undefined || p.max !== undefined)
    s += `[${p.min ?? ""}..${p.max ?? ""}]`;
  return p.required ? `${s}!` : s;
}

export type Derive = (m: LoadedManifest) => Record<string, Json> | undefined;

export function recordOf(m: LoadedManifest, derive?: Derive): CatalogRecord {
  const x = m.manifest;
  const technical = derive?.(m);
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
    ...(x.parameters?.length
      ? {
          parameters: Object.fromEntries(
            x.parameters.map((p) => [p.name, summarizeParam(p)]),
          ),
        }
      : {}),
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
