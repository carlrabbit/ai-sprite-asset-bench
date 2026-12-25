// Library-backed registry. Loading reads only the vocabulary and manifests (metadata); the trusted
// TypeScript definition of a reusable is evaluated lazily, only for the reusables a resolution
// actually selects, so metadata commands never execute library code.

import { paramSpecs } from "../author/config";
import type {
  ConfigurableModel,
  ConstructionDef,
  ModelDef,
  OperationDef,
} from "../author/physical";
import type { LoadedManifest } from "./library";
import { type Library, loadLibrary } from "./library";
import { ownColor } from "./materials";
import type { OperationKind, OperationOf, Registry } from "./model";
import { joinConfined } from "./registry-paths";
import type { FileSource } from "./source";
import { AuthoringError, type Diagnostic, type ParamSpec } from "./types";

/** Import `exportName` of the module at library-relative `relPath` (synchronous: Bun `require`). */
export type Importer = (
  manifestPath: string,
  relPath: string,
  exportName: string,
) => unknown;

export interface LoadedRegistry extends Registry {
  readonly library: Library;
  readonly diagnostics: readonly Diagnostic[];
  readonly librarySource: FileSource;
  has(id: string): boolean;
  /** Parameter metadata from the reusable's one configuration schema (evaluates its module). */
  parametersOf(id: string): readonly ParamSpec[];
}

const dirOf = (p: string): string => p.slice(0, p.lastIndexOf("/") + 1);
const HEX = /^#[0-9A-Fa-f]{6}$/;
const MODEL_DEFS = ["model", "configurable", "construction"];
const tagOf = (v: unknown): string | undefined =>
  (v as { $def?: string } | null | undefined)?.$def;

export function loadRegistry(
  src: FileSource,
  importer: Importer,
): LoadedRegistry {
  const library = loadLibrary(src);
  const diagnostics: Diagnostic[] = [...library.diagnostics];
  const exports = new Map<string, unknown>();
  const entry = (id: string) => library.byId.get(id);

  const load = (e: LoadedManifest): unknown => {
    const id = e.manifest.id;
    if (exports.has(id)) return exports.get(id);
    const ref = e.manifest.source;
    const hash = ref.lastIndexOf("#");
    let value: unknown;
    try {
      value = importer(
        e.path,
        joinConfined(dirOf(e.path), ref.slice(0, hash)),
        ref.slice(hash + 1),
      );
    } catch (err) {
      throw new AuthoringError(
        "registry.source",
        `${id}: ${(err as Error).message}`,
        e.path,
      );
    }
    if (value === undefined)
      throw new AuthoringError(
        "registry.source",
        `${id}: '${ref}' exports no '${ref.slice(hash + 1)}'`,
        e.path,
      );
    exports.set(id, value);
    return value;
  };

  const wrong = (e: LoadedManifest, expected: string): never => {
    throw new AuthoringError(
      "registry.source",
      `${e.manifest.id} is a ${e.manifest.kind}, but '${e.manifest.source}' does not export ${expected}`,
      e.path,
    );
  };

  const definition = (
    id: string,
  ): ModelDef | ConfigurableModel | ConstructionDef => {
    const e = entry(id);
    if (!e)
      throw new AuthoringError(
        "model.unknown-reusable",
        `unknown reusable '${id}'`,
      );
    const value = load(e);
    const tag = tagOf(value);
    if (!tag || !MODEL_DEFS.includes(tag))
      wrong(e, "a model or construction definition");
    const def = value as ModelDef | ConfigurableModel | ConstructionDef;
    const parameters =
      def.$def === "model" ? [] : Object.keys(def.config ?? {});
    if (e.manifest.kind === "fixed_model" && parameters.length > 0)
      wrong(e, "a fixed model (a fixed model has no parameters)");
    if (e.manifest.kind === "parametric_model" && parameters.length === 0)
      wrong(e, "a configurable model with parameters");
    return def;
  };

  const operation = <K extends OperationKind>(kind: K, id: string) => {
    const e = entry(id);
    if (!e || e.manifest.kind !== kind) {
      const ids = library.manifests
        .filter((m) => m.manifest.kind === kind)
        .map((m) => m.manifest.id);
      throw new AuthoringError(
        "operation.unknown",
        e
          ? `'${id}' is a ${e.manifest.kind}, not a ${kind} operation (${kind} operations: ${ids.join(", ") || "none"})`
          : `unknown ${kind} operation '${id}' (${kind} operations: ${ids.join(", ") || "none"})`,
      );
    }
    const value = load(e);
    if (tagOf(value) !== kind) wrong(e, `a ${kind} definition`);
    return {
      manifest: e.manifest,
      def: value as OperationOf<K> & OperationDef,
    };
  };

  const colorOf = (material: string): string => {
    const own = ownColor(material);
    if (own) return own;
    const colon = material.indexOf(":");
    const id = colon < 0 ? material : material.slice(0, colon);
    const e = entry(id);
    if (!e)
      throw new AuthoringError(
        "material.unknown",
        `unknown material '${material}'`,
      );
    const kind = e.manifest.kind;
    if (kind === "material" && colon < 0) {
      const v = load(e) as { $def?: string; color?: string };
      if (v.$def !== "material" || !HEX.test(v.color ?? ""))
        wrong(e, "a material definition");
      return (v.color as string).toUpperCase();
    }
    if (kind === "palette" && colon >= 0) {
      const key = material.slice(colon + 1);
      const entries = load(e) as Record<string, string | { color?: string }>;
      const c = Object.hasOwn(entries, key) ? entries[key] : undefined;
      const color = typeof c === "string" ? c : c?.color;
      if (color && HEX.test(color)) return color.toUpperCase();
      throw new AuthoringError(
        "material.unknown-entry",
        `palette '${id}' has no entry '${key}'`,
      );
    }
    throw new AuthoringError(
      "material.not-a-material",
      `'${material}' is a ${kind}, not a material or palette entry`,
    );
  };

  const recolorableIdOf = (material: string): string | null => {
    const e = material.includes(":") ? undefined : entry(material);
    if (e?.manifest.kind !== "material") return null;
    const value = load(e) as { key: string; recolorable?: unknown };
    if (value.recolorable !== true) return null;
    // the library module's own declaration identity, not the manifest id or the asset's
    const ref = e.manifest.source as string;
    const module = joinConfined(dirOf(e.path), ref.slice(0, ref.indexOf("#")));
    return `library/${module}#${value.key}`;
  };

  const parametersOf = (id: string): readonly ParamSpec[] => {
    const e = entry(id);
    if (!e || ["material", "palette"].includes(e.manifest.kind)) return [];
    const value = load(e) as { $def?: string; config?: never };
    // a fixed model or particle definition has no parameters; families and operations declare
    // their configuration schema
    if (
      value.$def === "model" ||
      (e.manifest.kind.startsWith("particle_") &&
        e.manifest.kind === value.$def)
    )
      return [];
    if (!value.config) wrong(e, "a definition with a configuration schema");
    return paramSpecs(value.config as never);
  };

  return {
    vocab: library.vocab,
    library,
    diagnostics,
    librarySource: src,
    manifest: (id) => entry(id)?.manifest,
    definition,
    operation,
    colorOf,
    recolorableIdOf,
    parametersOf,
    has: (id) => library.byId.has(id),
  };
}

export { joinConfined };
