// Library-backed registry. Loading reads only the vocabulary and manifests (metadata); model
// sources, voxel geometry documents and trusted implementations are read/imported lazily, only
// for the reusables a resolution actually selects, so metadata commands never execute generators.

import { type Library, loadLibrary } from "./library";
import type { Manifest } from "./manifest";
import type { Implementation, Registry } from "./model";
import { joinConfined } from "./registry-paths";
import type { FileSource } from "./source";
import { AuthoringError, type Diagnostic, type Json } from "./types";
import { createVoxelLoader } from "./voxels";

/** Import `exportName` of the module at library-relative `relPath` (synchronous: Bun `require`). */
export type Importer = (
  manifestPath: string,
  relPath: string,
  exportName: string,
) => unknown;

export interface LoadedRegistry extends Registry {
  readonly library: Library;
  readonly diagnostics: readonly Diagnostic[];
  /** The library root's file source (used to bind a request-specific workspace). */
  readonly librarySource: FileSource;
  /** `#RRGGBB` for a color literal, a `material.*` id or a `palette.*:entry` reference. */
  colorOf(material: string): string;
  has(id: string): boolean;
}

const dirOf = (p: string): string => p.slice(0, p.lastIndexOf("/") + 1);

export function loadRegistry(
  src: FileSource,
  importer: Importer,
): LoadedRegistry {
  const library = loadLibrary(src);
  const diagnostics: Diagnostic[] = [...library.diagnostics];
  const sources = new Map<string, Json>();
  const impls = new Map<string, Implementation>();
  const entry = (id: string) => library.byId.get(id);

  const source = (id: string): Json | undefined => {
    const e = entry(id);
    if (!e || e.manifest.source === undefined) return undefined;
    const hit = sources.get(id);
    if (hit !== undefined) return hit;
    let text: string | null;
    try {
      text = src.read(joinConfined(dirOf(e.path), e.manifest.source));
    } catch (err) {
      throw new AuthoringError(
        "registry.source",
        `${id}: ${(err as Error).message}`,
        e.path,
      );
    }
    if (text === null)
      throw new AuthoringError(
        "registry.source",
        `${id}: source '${e.manifest.source}' not found`,
        e.path,
      );
    let parsed: Json;
    try {
      parsed = JSON.parse(text) as Json;
    } catch (err) {
      throw new AuthoringError(
        "registry.source",
        `${id}: source is not valid JSON: ${(err as Error).message}`,
        e.path,
      );
    }
    sources.set(id, parsed);
    return parsed;
  };

  const implementation = (id: string): Implementation | undefined => {
    const e = entry(id);
    if (!e || e.manifest.implementation === undefined) return undefined;
    const hit = impls.get(id);
    if (hit) return hit;
    const m = /^(.+)#([A-Za-z_][A-Za-z0-9_]*)$/.exec(e.manifest.implementation);
    if (!m)
      throw new AuthoringError(
        "registry.implementation",
        `${id}: implementation must be 'path.ts#export'; got '${e.manifest.implementation}'`,
        e.path,
      );
    let fn: unknown;
    try {
      fn = importer(
        e.path,
        joinConfined(dirOf(e.path), m[1] as string),
        m[2] as string,
      );
    } catch (err) {
      throw new AuthoringError(
        "registry.implementation",
        `${id}: ${(err as Error).message}`,
        e.path,
      );
    }
    if (typeof fn !== "function")
      throw new AuthoringError(
        "registry.implementation",
        `${id}: export '${m[2]}' of '${m[1]}' is not a function`,
        e.path,
      );
    impls.set(id, fn as Implementation);
    return fn as Implementation;
  };

  const colorOf = (material: string): string => {
    if (/^#[0-9A-Fa-f]{6}$/.test(material)) return material.toUpperCase();
    const colon = material.indexOf(":");
    const id = colon < 0 ? material : material.slice(0, colon);
    const m: Manifest | undefined = entry(id)?.manifest;
    if (!m)
      throw new AuthoringError(
        "material.unknown",
        `unknown material '${material}'`,
      );
    if (m.kind === "material" && m.color) return m.color.toUpperCase();
    if (m.kind === "palette" && colon >= 0) {
      const c = m.entries?.[material.slice(colon + 1)];
      if (c) return c.toUpperCase();
      throw new AuthoringError(
        "material.unknown-entry",
        `palette '${id}' has no entry '${material.slice(colon + 1)}'`,
      );
    }
    throw new AuthoringError(
      "material.not-a-material",
      `'${material}' is a ${m.kind}, not a material or palette entry`,
    );
  };

  return {
    vocab: library.vocab,
    library,
    diagnostics,
    manifest: (id) => entry(id)?.manifest,
    source,
    implementation,
    librarySource: src,
    sourceDir: (id) => {
      const e = entry(id);
      return e?.manifest.source === undefined
        ? ""
        : dirOf(joinConfined(dirOf(e.path), e.manifest.source));
    },
    voxel: createVoxelLoader({ library: src }),
    operation: (kind, id) => {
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
      const fn = implementation(id);
      if (!fn)
        throw new AuthoringError(
          "operation.no-implementation",
          `${kind} operation '${id}' declares no implementation`,
          e.path,
        );
      return { manifest: e.manifest, fn: fn as never };
    },
    colorOf,
    has: (id) => library.byId.has(id),
  };
}

export { joinConfined };
