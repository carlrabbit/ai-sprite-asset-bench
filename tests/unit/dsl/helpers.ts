import { expect } from "bun:test";
import {
  compile,
  type Diagnostic,
  formatDiagnostic,
  type OfKind,
  type ResolvedModel,
} from "../../../src/dsl";

/** Removes the common indentation of a template literal and the leading newline. */
export function dedent(text: string): string {
  const lines = text.replace(/^\n/, "").split("\n");
  const indents = lines
    .filter((l) => l.trim() !== "")
    .map((l) => (/^ */.exec(l) as RegExpExecArray)[0].length);
  const min = indents.length > 0 ? Math.min(...indents) : 0;
  return `${lines
    .map((l) => l.slice(min))
    .join("\n")
    .replace(/\s+$/, "")}\n`;
}

export type Files = Record<string, string>;

export function compileEntry(files: Files, entry = "main.voxel") {
  return compile(files, { entries: [entry] });
}

/** Compiles and requires success. */
export function ok(files: Files, entry = "main.voxel"): ResolvedModel {
  const r = compileEntry(files, entry);
  if (!r.ok) {
    throw new Error(
      `expected success:\n${r.diagnostics.map(formatDiagnostic).join("\n")}`,
    );
  }
  return r.model;
}

/** Compiles and requires failure, returning the diagnostics. */
export function fails(
  files: Files,
  entry = "main.voxel",
): readonly Diagnostic[] {
  const r = compileEntry(files, entry);
  if (r.ok) throw new Error("expected compilation to fail but it succeeded");
  expect("model" in r).toBe(false);
  return r.diagnostics;
}

export function codes(diags: readonly Diagnostic[]): string[] {
  return diags.map((d) => d.code);
}

export function geometry(model: ResolvedModel, id: string): OfKind<"geometry"> {
  const g = model.find("geometry", id);
  if (!g) throw new Error(`no geometry ${id}`);
  return g;
}

export function cellKeys(model: ResolvedModel, id: string): string[] {
  const v = geometry(model, id).volume;
  if (!v) throw new Error(`geometry ${id} has no volume`);
  return v.cellKeys();
}

/** Builds the `x,y,z=id` keys for independent expected sets. */
export function keys(...entries: [number, number, number, string][]): string[] {
  return entries.map(([x, y, z, m]) => `${x},${y},${z}=${m}`).sort();
}

/** Replaces one occurrence of `from`; throws when absent so a stale fixture cannot pass silently. */
export function edit(src: string, from: string, to: string): string {
  if (!src.includes(from)) throw new Error(`fixture lacks: ${from}`);
  return src.replace(from, to);
}
