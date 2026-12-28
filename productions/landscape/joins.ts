// Join checks of the delivered packages against combined native renders (M0028-A4).
//
//   bun productions/landscape/joins.ts jobs --out <new dir> --jobs <jobs.json>
//   bun run asset -- batch --file <jobs.json>
//   bun productions/landscape/joins.ts measure --references <that dir> --packages <common packages>
//     --previous <packages of the earlier view> --out <new dir>
//
// Every pixel is compared, silhouettes included:
//   hole       the reference is covered, no sprite covers the pixel
//   excess     a sprite covers a pixel the reference leaves empty
//   differing  any colour difference, including both of the above and one texel shifts
//   gross      a difference a one pixel displacement cannot explain
//   depth      both covered, depth differs by more than 10 cm

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Vec3 } from "../../src/preview/camera";
import type { Rgba } from "../../src/preview/sheet";
import {
  COMMON,
  type ComposeView,
  draw,
  enlarge,
  frameOf,
  type Item,
  loadPackage,
  sheet,
} from "./compose";
import { JOIN_SCENES, onLattice } from "./joins_scenes";
import { writePng } from "./png";

const arg = (name: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  const value = i < 0 ? undefined : process.argv[i + 1];
  if (!value) throw new Error(`--${name} is required`);
  return value;
};

const VIEWS: Readonly<Record<string, ComposeView>> = {
  common: COMMON,
  previous: { pixelsPerUnit: 32, elevation: 35 },
};

function jobs() {
  const out = arg("out");
  const list = Object.keys(VIEWS).flatMap((profile) => {
    mkdirSync(join(out, profile), { recursive: true });
    return JOIN_SCENES.map(({ key }) => ({
      id: `${profile}-${key}`,
      args: [
        "--source",
        "productions/landscape/joins_assets.ts",
        "--asset",
        `all_${key}`,
        "--workspace",
        "productions",
        "--profile-source",
        "productions/landscape/joins_profiles.ts",
        "--profile",
        profile,
        "--out",
        `${out}/${profile}/all_${key}`,
      ],
    }));
  });
  writeFileSync(arg("jobs"), `${JSON.stringify({ jobs: list }, null, 1)}\n`);
  console.log(`${list.length} jobs`);
}

function measure() {
  const references = arg("references");
  const roots: Record<string, string> = {
    common: arg("packages"),
    previous: arg("previous"),
  };
  const out = arg("out");
  mkdirSync(out, { recursive: true });
  const results: Record<string, unknown>[] = [];
  const images: { label: string; image: Rgba }[] = [];
  const crops = new Map<string, { label: string; image: Rgba }[]>();

  for (const scene of JOIN_SCENES) {
    const window = new Map<string, [number, number]>();
    for (const [name, view] of Object.entries(VIEWS)) {
      const root = roots[name] as string;
      const items: Item[] = scene.placements.map(([id, x, y, z]) => ({
        sprite: loadPackage(root, id),
        at: [x, y, z] as Vec3,
      }));
      const combined: Item = {
        sprite: loadPackage(join(references, name), `all_${scene.key}`),
        at: [0, 0, 0],
      };
      const frame = frameOf([...items, combined], view, 2);
      const truth = draw([combined], frame, view);
      const parts = draw(items, frame, view);
      const reversed = draw([...items].reverse(), frame, view);
      // Pixels within one pixel of a sprite whose origin is between pixels of the common view.
      const loose = new Uint8Array(frame.width * frame.height);
      scene.placements.forEach((placement, n) => {
        if (onLattice(placement)) return;
        const own = draw([items[n] as Item], frame, view).depth;
        own.forEach((d, i) => {
          if (d === -Infinity) return;
          for (const dy of [-frame.width, 0, frame.width])
            for (const dx of [-1, 0, 1]) loose[i + dy + dx] = 1;
        });
      });

      const t = {
        covered: 0,
        hole: 0,
        excess: 0,
        differing: 0,
        gross: 0,
        depth10cm: 0,
        clearOfOffLattice: 0,
        orderDependent: 0,
      };
      const a = { data: truth.image.data, depth: truth.depth };
      const b = { data: parts.image.data, depth: parts.depth };
      const r = { data: reversed.image.data, depth: reversed.depth };
      // The canvas is opaque: coverage is where a depth was written.
      const rgb = ({ data, depth }: typeof a, i: number) =>
        depth[i] === -Infinity
          ? -1
          : ((data[i * 4] as number) << 16) |
            ((data[i * 4 + 1] as number) << 8) |
            (data[i * 4 + 2] as number);
      const near = (image: typeof a, at: number, want: number) => {
        const x = at % frame.width;
        for (const dy of [-frame.width, 0, frame.width])
          for (const dx of [-1, 0, 1]) {
            const i = at + dy + dx;
            if (x + dx < 0 || x + dx >= frame.width) continue;
            if (i < 0 || i >= frame.width * frame.height) continue;
            if (rgb(image, i) === want) return true;
          }
        return false;
      };
      const marks: [number, number][] = [];
      for (let i = 0; i < truth.depth.length; i++) {
        const want = rgb(a, i);
        const got = rgb(b, i);
        if (want !== -1) t.covered++;
        if (got !== rgb(r, i)) t.orderDependent++;
        if (want !== -1 && got !== -1) {
          const e = Math.abs(
            (truth.depth[i] as number) - (parts.depth[i] as number),
          );
          if (e > 0.1) t.depth10cm++;
        }
        if (want === got) continue;
        t.differing++;
        if (!loose[i]) t.clearOfOffLattice++;
        if (got === -1) t.hole++;
        if (want === -1) t.excess++;
        if (!near(b, i, want) || !near(a, i, got)) t.gross++;
        marks.push([
          i,
          got === -1 ? 0xff00ff : want === -1 ? 0xffffff : 0x00ffff,
        ]);
      }
      // A capture that lost its graphics context reads back blank without an error.
      let present = 0;
      for (const d of truth.depth) if (d !== -Infinity) present++;
      let composed = 0;
      for (const d of parts.depth) if (d !== -Infinity) composed++;
      if (present < composed * 0.98)
        throw new Error(
          `${name}/${scene.key}: the reference covers ${present} pixels, the parts ${composed}`,
        );
      results.push({
        scene: scene.key,
        view: name,
        parts: items.length,
        offLattice: scene.placements.filter((p) => !onLattice(p)).length,
        ...t,
      });

      if (scene.key.endsWith("_grid")) continue;
      images.push({ label: `${scene.key} ${name}`, image: parts.image });
      const [w, h] = [128, 96];
      let at = window.get("at");
      if (!at) {
        let most = -1;
        at = [0, 0];
        for (let y = 0; y + h <= frame.height; y += h >> 1)
          for (let x = 0; x + w <= frame.width; x += w >> 1) {
            let n = 0;
            for (const [i] of marks) {
              const px = i % frame.width;
              const py = Math.floor(i / frame.width);
              if (px >= x && px < x + w && py >= y && py < y + h) n++;
            }
            if (n > most) {
              most = n;
              at = [x, y];
            }
          }
        window.set("at", at);
      }
      // The two views have different pixel grids: the window is the same fraction of each frame.
      const marked = { ...parts.image, data: new Uint8Array(parts.image.data) };
      for (const [i, m] of marks)
        marked.data.set([m >> 16, (m >> 8) & 255, m & 255, 255], i * 4);
      const list = crops.get(scene.key) ?? [];
      crops.set(scene.key, list);
      for (const [kind, image] of [
        ["combined", truth.image],
        ["parts", parts.image],
        ["marked", marked],
      ] as const)
        list.push({
          label: `${name} ${kind} ${t.differing}`,
          image: enlarge(crop(image, at[0], at[1], w, h), 4),
        });
    }
  }
  for (const [scene, list] of crops)
    writePng(join(out, `joins_crops_${scene}.png`), sheet(list, 3));
  writePng(join(out, "joins_scenes.png"), sheet(images, 2));
  writeFileSync(
    join(out, "joins.json"),
    `${JSON.stringify(results, null, 1)}\n`,
  );
  console.table(results);
}

function crop(image: Rgba, x: number, y: number, w: number, h: number): Rgba {
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h && y + j < image.height; j++)
    data.set(
      image.data.subarray(
        ((y + j) * image.width + x) * 4,
        ((y + j) * image.width + Math.min(image.width, x + w)) * 4,
      ),
      j * w * 4,
    );
  return { width: w, height: h, data };
}

if (import.meta.main) {
  const [command] = process.argv.slice(2);
  if (command === "jobs") jobs();
  else if (command === "measure") measure();
  else throw new Error("command: jobs | measure");
}
