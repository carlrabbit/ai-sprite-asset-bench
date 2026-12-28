// What a change of view must not change (M0028-A4): physical metadata and ground maps equal the
// earlier packages; every sprite and its depth stay inside the projection of the produced bounds.
//
//   bun productions/landscape/equivalence.ts --packages <new> --previous <earlier>

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { cameraBasis, dot, project, type Vec3 } from "../../src/preview/camera";
import { ENTRIES } from "./catalogue";
import { loadPackage } from "./compose";
import { AZIMUTH, ELEVATION, PIXELS_PER_METRE } from "./view";

const arg = (name: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  const value = i < 0 ? undefined : process.argv[i + 1];
  if (!value) throw new Error(`--${name} is required`);
  return value;
};
const packages = arg("packages");
const previous = arg("previous");
const read = (root: string, path: string) =>
  JSON.parse(readFileSync(join(root, path), "utf8"));

const SAME = [
  "schemaVersion",
  "sourceId",
  "target",
  "profileId",
  "durationSeconds",
  "loop",
  "directions",
  "orientations",
  "frames",
  "layers",
  "events",
  "instances",
  "identity",
  "recolor",
  "components",
  "regions",
  "spatial",
] as const;

const basis = cameraBasis(AZIMUTH, ELEVATION);
let maps = 0;
let pixels = 0;
let nearest = -Infinity;
let farthest = Infinity;
const failures: string[] = [];
for (const { id } of ENTRIES) {
  const now = read(join(packages, id), "manifest.json");
  const then = read(join(previous, id), "manifest.json");
  const fail = (why: string) => failures.push(`${id}: ${why}`);
  for (const key of SAME)
    if (!isDeepStrictEqual(now[key], then[key])) fail(`${key} changed`);
  const { pixelsPerUnit, elevationDegrees, ...rest } = now.profile;
  const { pixelsPerUnit: _p, elevationDegrees: _e, ...earlier } = then.profile;
  if (!isDeepStrictEqual(rest, earlier)) fail("other profile settings changed");
  if (pixelsPerUnit !== PIXELS_PER_METRE || elevationDegrees !== ELEVATION)
    fail("scale or elevation is not the common view at full precision");
  for (const map of now.spatial.maps)
    for (const entry of map.entries) {
      if (!entry.path) continue;
      maps++;
      if (
        !readFileSync(join(packages, id, entry.path)).equals(
          readFileSync(join(previous, id, entry.path)),
        )
      )
        fail(`${entry.path} differs`);
    }

  const bounds = now.spatial.samples[0].components.find(
    (c: { componentId: number }) => c.componentId === 1,
  ).bounds as { min: Vec3; max: Vec3 };
  const corners: Vec3[] = [0, 1, 2, 3, 4, 5, 6, 7].map(
    (n) =>
      [0, 1, 2].map((a) =>
        n & (1 << a) ? bounds.max[a] : bounds.min[a],
      ) as unknown as Vec3,
  );
  const screen = corners.map((c) =>
    project(c, [0, 0, 0], basis, PIXELS_PER_METRE),
  );
  const depths = corners.map((c) => dot(c, basis.C));
  const sprite = loadPackage(packages, id);
  const [x, y] = sprite.offset;
  if (
    x < Math.floor(Math.min(...screen.map((p) => p.x))) ||
    y < Math.floor(Math.min(...screen.map((p) => p.y))) ||
    x + sprite.color.width > Math.ceil(Math.max(...screen.map((p) => p.x))) ||
    y + sprite.color.height > Math.ceil(Math.max(...screen.map((p) => p.y)))
  )
    fail("sprite reaches outside the projected bounds");
  const [low, high] = [Math.min(...depths), Math.max(...depths)];
  let outside = 0;
  for (let i = 0; i < sprite.color.data.length; i += 4) {
    if (!sprite.color.data[i + 3]) continue;
    const q =
      (sprite.depth.data[i] as number) * 256 +
      (sprite.depth.data[i + 1] as number);
    const d = sprite.min + (q * (sprite.max - sprite.min)) / 65535;
    pixels++;
    nearest = Math.max(nearest, d);
    farthest = Math.min(farthest, d);
    if (d < low - 0.001 || d > high + 0.001) outside++;
  }
  if (outside) fail(`${outside} depth samples outside the geometry`);
}
for (const line of failures) console.log(line);
console.log(
  `${ENTRIES.length} packages, ${maps} ground maps identical unless listed, ${pixels} covered pixels, depth ${farthest.toFixed(3)} .. ${nearest.toFixed(3)} m; ${failures.length} failures`,
);
if (failures.length) process.exit(1);
