import { bundleOf } from "../../../src/author/bundle";
import type { DomainDef } from "../../../src/author/values";
import {
  type Bundle,
  compileBundle,
  type Declarations,
  type Diagnostic,
  formatDiagnostic,
  type OfKind,
  type ResolvedModel,
} from "../../../src/domain";
import type { InputOf } from "../../../src/domain/declarations";

/** Bundle of typed definitions qualified as `main.ts#<key>`. */
export const bundle = (...defs: readonly DomainDef[]): Bundle =>
  bundleOf("main.ts", defs);

/** Data-level edits of a fresh copy: how invalid declarations reach the compiler. */
export function mutate(
  base: Bundle,
  edit: (
    get: <K extends Declarations["kind"]>(name: string) => InputOf<K>,
  ) => void,
): Bundle {
  const copy = structuredClone(base);
  edit(<K extends Declarations["kind"]>(name: string) => {
    const d = copy.declarations.find((x) => x.id === `main.ts#${name}`);
    if (!d) throw new Error(`fixture lacks declaration ${name}`);
    return d as InputOf<K>;
  });
  return copy;
}

/** Compiles and requires success. */
export function ok(b: Bundle): ResolvedModel {
  const r = compileBundle(b);
  if (!r.ok) {
    throw new Error(
      `expected success:\n${r.diagnostics.map(formatDiagnostic).join("\n")}`,
    );
  }
  return r.model;
}

/** Compiles and requires failure, returning the diagnostics. */
export function fails(b: unknown): readonly Diagnostic[] {
  const r = compileBundle(b);
  if (r.ok) throw new Error("expected compilation to fail but it succeeded");
  if ("model" in r) throw new Error("a failed compilation must carry no model");
  return r.diagnostics;
}

export const codes = (diags: readonly Diagnostic[]): string[] =>
  diags.map((d) => d.code);

export function geometryIn(
  model: ResolvedModel,
  name: string,
): OfKind<"geometry"> {
  const g = model.find(
    "geometry",
    name.includes("#") ? name : `main.ts#${name}`,
  );
  if (!g) throw new Error(`no geometry ${name}`);
  return g;
}

export function cellKeys(model: ResolvedModel, name: string): string[] {
  const v = geometryIn(model, name).volume;
  if (!v) throw new Error(`geometry ${name} has no volume`);
  return v.cellKeys();
}

/** Builds the `x,y,z=id` keys for independent expected sets. */
export const keys = (
  ...entries: [number, number, number, string][]
): string[] => entries.map(([x, y, z, m]) => `${x},${y},${z}=${m}`).sort();
