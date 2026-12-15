import { resolve } from "node:path";
import {
  type LoadedRegistry,
  loadRegistry,
} from "../../../src/authoring/registry";
import { DiskSource, diskImporter } from "../../../src/cli/disk";

let cached: LoadedRegistry | null = null;
const root = resolve(import.meta.dir, "../../../library");
/** The tracked repository library (manifests eagerly; sources and implementations lazily). */
export async function repoRegistry(): Promise<LoadedRegistry> {
  cached ??= loadRegistry(new DiskSource(root), diskImporter(root));
  return cached;
}

/** The tracked library plus extra in-memory documents (library-root relative paths). */
export function registryWith(
  extra: Readonly<Record<string, string>>,
  importer = diskImporter(root),
): LoadedRegistry {
  const disk = new DiskSource(root);
  return loadRegistry(
    {
      read: (p) => extra[p] ?? disk.read(p),
      list: (d) =>
        [
          ...new Set([
            ...disk.list(d),
            ...Object.keys(extra).filter((k) => k.startsWith(d)),
          ]),
        ].sort(),
    },
    importer,
  );
}

/** Fixture G: a 3x2x1 voxel geometry on a 10 cm grid; sand in a row of three, one blue cell above the first. */
export const FIXTURE_G = `material sand
    color #B0A090

material blue
    color #2040C0

geometry lshape
    size 3 2 1
    density 10
    fill sand from 0 0 0 to 2 0 0
    fill blue from 0 1 0 to 0 1 0
`;
