// Canonical JSON formatting for authoritative manifests, vocabulary, local intent and the generated
// catalog. Standard JSON; every scalar or scalar-list property value is on one line; object keys are
// in a fixed preferred order then alphabetical; arrays of objects expand one element per line.

import type { Json } from "./types";

const isScalar = (v: unknown): boolean => v === null || typeof v !== "object";
const isTuple = (v: unknown): boolean => Array.isArray(v) && v.every(isScalar);

const TOP_ORDER = [
  "id",
  "kind",
  "summary",
  "category",
  "targets",
  "intrinsic",
  "suitability",
  "properties",
  "parameters",
  "provides",
  "uses",
  "source",
  "implementation",
  "color",
  "entries",
  "version",
];
const PARAM_ORDER = [
  "name",
  "type",
  "required",
  "default",
  "min",
  "max",
  "allowed",
  "refKinds",
  "description",
];

function keysOf(
  obj: Record<string, Json>,
  order: readonly string[] | null,
): string[] {
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined);
  if (!order) return keys.sort();
  const known = order.filter((k) => keys.includes(k));
  return [...known, ...keys.filter((k) => !order.includes(k)).sort()];
}

function fmt(
  value: Json,
  depth: number,
  order: readonly string[] | null,
  key: string | null,
): string {
  if (isScalar(value)) return JSON.stringify(value);
  const pad = "  ".repeat(depth + 1);
  const end = "  ".repeat(depth);
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    if (isTuple(value))
      return `[${value.map((v) => JSON.stringify(v)).join(", ")}]`;
    const sub = key === "parameters" ? PARAM_ORDER : null;
    return `[\n${value.map((v) => pad + fmt(v as Json, depth + 1, sub, null)).join(",\n")}\n${end}]`;
  }
  const obj = value as Record<string, Json>;
  const keys = keysOf(obj, order);
  if (keys.length === 0) return "{}";
  return `{\n${keys
    .map(
      (k) =>
        `${pad}${JSON.stringify(k)}: ${fmt(obj[k] as Json, depth + 1, null, k)}`,
    )
    .join(",\n")}\n${end}}`;
}

/** Canonical manifest/vocabulary text (LF; checkout line endings are platform native). */
export const formatJson = (
  value: Json,
  topOrder: readonly string[] | null = TOP_ORDER,
): string => `${fmt(value, 0, topOrder, null)}\n`;

/** One catalog line: compact JSON with recursively sorted keys after the fixed record order. */
export function compactLine(value: Json, order: readonly string[]): string {
  const norm = (v: Json, top: boolean): Json => {
    if (isScalar(v)) return v;
    if (Array.isArray(v)) return v.map((x) => norm(x as Json, false));
    const o = v as Record<string, Json>;
    const out: Record<string, Json> = {};
    for (const k of keysOf(o, top ? order : null))
      out[k] = norm(o[k] as Json, false);
    return out;
  };
  return JSON.stringify(norm(value, true));
}

export const normalizeEol = (s: string): string => s.replace(/\r\n/g, "\n");
