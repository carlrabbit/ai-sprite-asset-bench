import { resolve } from "node:path";
import {
  fill,
  type GeometryDef,
  geometry,
  material,
} from "../../../src/author/values";
import type { Authored } from "../../../src/authoring/asset";
import type { RGB } from "../../../src/authoring/effects";
import { type FaceName, faceRect } from "../../../src/authoring/faces";
import { sampleLayers } from "../../../src/authoring/regional";
import {
  type LoadedRegistry,
  loadRegistry,
} from "../../../src/authoring/registry";
import { applyFrame, invert } from "../../../src/authoring/spatial";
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
export const FIXTURE_G: GeometryDef = geometry({
  key: "lshape",
  size: [3, 2, 1],
  cellCm: 10,
  operations: [
    fill(material("sand", "#B0A090"), { from: [0, 0, 0], to: [2, 0, 0] }),
    fill(material("blue", "#2040C0"), { from: [0, 1, 0], to: [0, 1, 0] }),
  ],
});

/** Reads a nested key path from parsed JSON; a missing step fails with the path (useful assertion diagnostics). */
export function at(value: unknown, ...path: (string | number)[]): unknown {
  let cur = value;
  for (const [n, key] of path.entries()) {
    if (typeof cur !== "object" || cur === null || !(key in cur))
      throw new Error(
        `no '${path.slice(0, n + 1).join(".")}' in the JSON output`,
      );
    cur = Reflect.get(cur, key);
  }
  return cur;
}
/** The value as an array, otherwise a failing assertion. */
export function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("expected a JSON array");
  return value;
}
/** The string `key` of each element of a JSON array. */
export function pluck(value: unknown, key: string): string[] {
  return list(value).map((e) => String(at(e, key)));
}

/** Narrow test assertion: the value must exist, otherwise the test fails with a useful message. */
export function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined)
    throw new Error(`expected ${what} to exist`);
  return value;
}

/** Parses CLI JSON output; the result is navigated with {@link at}. */
export function parseJson(text: string): unknown {
  return JSON.parse(text);
}

/** Bound faces of one part side with their physical rectangle (part-local cm). */
export function boundFaces(a: Authored, part: string, face: FaceName) {
  const inst = must(a.plan.instances[0], "an instance");
  const planned = must(
    inst.parts.find((p) => p.name === part),
    `part ${part}`,
  );
  return a.appearance.bindings
    .filter((b) => b.part === part && b.face === face)
    .map((b) => ({
      rect: faceRect(planned, must(planned.boxes[b.box], "box"), face),
      layers: b.layers.map((m) => ({
        ...must(
          a.appearance.layers.find((l) => l.id === m.layer),
          `layer ${m.layer}`,
        ),
        origin: m.origin,
        u: m.u,
        v: m.v,
      })),
    }));
}

const INHERITED: RGB = [1, 2, 3];
/**
 * Appearance color at an asset rest point (cm) of one part side as "rrggbb", or null when the point is on no bound
 * face or every layer inherits there (the base material shows).
 */
export function detailAt(
  a: Authored,
  part: string,
  face: FaceName,
  point: readonly [number, number, number],
  base: RGB = INHERITED,
): string | null {
  const piece =
    a.flat.pieces[
      must(
        a.lowered.parts.find((p) => p.part === part),
        `part ${part}`,
      ).piece
    ];
  const local = applyFrame(invert(must(piece, "piece").frame), [...point]);
  for (const f of boundFaces(a, part, face)) {
    const inside = local.every((v, i) => {
      const lo = f.rect.min[i] as number;
      const hi = f.rect.max[i] as number;
      return lo === hi || (v >= lo && v < hi);
    });
    if (!inside) continue;
    const c = sampleLayers(f.layers, local, base);
    if (c.every((v, i) => v === base[i])) return null;
    return c.map((v) => v.toString(16).padStart(2, "0")).join("");
  }
  return null;
}
