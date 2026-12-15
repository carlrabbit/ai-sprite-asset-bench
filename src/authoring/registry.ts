// Library-backed registry: manifests, parsed model sources, imported trusted implementations,
// material and palette resources. Loading is async (dynamic import); resolution stays synchronous.

import { type Library, loadLibrary } from "./library";
import type { Manifest } from "./manifest";
import type { Implementation, Registry } from "./model";
import type { FileSource } from "./source";
import { AuthoringError, type Diagnostic, type Json } from "./types";

/** Resolve a manifest-relative `path#export` to a function; supplied by the host (CLI or tests). */
export type Importer = (
  manifestPath: string,
  relPath: string,
  exportName: string,
) => Promise<unknown>;

export interface LoadedRegistry extends Registry {
  readonly library: Library;
  readonly diagnostics: readonly Diagnostic[];
  /** `#RRGGBB` for a color literal, a `material.*` id or a `palette.*:entry` reference. */
  colorOf(material: string): string;
  /** Manifest ids of operations declared in the library. */
  has(id: string): boolean;
}

const dirOf = (p: string): string => p.slice(0, p.lastIndexOf("/") + 1);
export function joinConfined(base: string, rel: string): string {
  const out: string[] = [];
  for (const s of (base + rel).split("/")) {
    if (s === "" || s === ".") continue;
    if (s === "..") {
      if (out.length === 0)
        throw new AuthoringError(
          "registry.escape",
          `'${rel}' leaves the library root`,
        );
      out.pop();
    } else out.push(s);
  }
  return out.join("/");
}

export async function loadRegistry(
  src: FileSource,
  importer: Importer,
): Promise<LoadedRegistry> {
  const library = loadLibrary(src);
  const diagnostics: Diagnostic[] = [...library.diagnostics];
  const sources = new Map<string, Json>();
  const impls = new Map<string, Implementation>();
  for (const { manifest, path } of library.manifests) {
    if (manifest.source !== undefined) {
      try {
        const file = joinConfined(dirOf(path), manifest.source);
        const text = src.read(file);
        if (text === null)
          throw new Error(`source '${manifest.source}' not found`);
        sources.set(manifest.id, JSON.parse(text) as Json);
      } catch (e) {
        diagnostics.push({
          severity: "error",
          code: "registry.source",
          message: `${manifest.id}: ${(e as Error).message}`,
          path,
        });
      }
    }
    if (manifest.implementation !== undefined) {
      const m = /^(.+)#([A-Za-z_][A-Za-z0-9_]*)$/.exec(manifest.implementation);
      if (!m) {
        diagnostics.push({
          severity: "error",
          code: "registry.implementation",
          message: `${manifest.id}: implementation must be 'path.ts#export'`,
          path,
        });
        continue;
      }
      try {
        const rel = joinConfined(dirOf(path), m[1] as string);
        const mod = await importer(path, rel, m[2] as string);
        if (typeof mod !== "function")
          throw new Error(`export '${m[2]}' is not a function`);
        impls.set(manifest.id, mod as Implementation);
      } catch (e) {
        diagnostics.push({
          severity: "error",
          code: "registry.implementation",
          message: `${manifest.id}: ${(e as Error).message}`,
          path,
        });
      }
    }
  }
  const colorOf = (material: string): string => {
    if (/^#[0-9A-Fa-f]{6}$/.test(material)) return material.toUpperCase();
    const colon = material.indexOf(":");
    const id = colon < 0 ? material : material.slice(0, colon);
    const m: Manifest | undefined = library.byId.get(id)?.manifest;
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
    manifest: (id) => library.byId.get(id)?.manifest,
    source: (id) => sources.get(id),
    implementation: (id) => impls.get(id),
    colorOf,
    has: (id) => library.byId.has(id),
  };
}
