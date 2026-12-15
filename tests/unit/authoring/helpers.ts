import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  type LoadedRegistry,
  loadRegistry,
} from "../../../src/authoring/registry";
import { DiskSource } from "../../../src/cli/disk";

let cached: Promise<LoadedRegistry> | null = null;
/** The tracked repository library, loaded once (manifests, sources and real implementations). */
export function repoRegistry(): Promise<LoadedRegistry> {
  if (!cached) {
    const root = resolve(import.meta.dir, "../../../library");
    cached = loadRegistry(
      new DiskSource(root),
      async (_m, rel, name) =>
        (await import(pathToFileURL(resolve(root, rel)).href))[name],
    );
  }
  return cached;
}
