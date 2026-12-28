// Review images from the delivered packages only: compositions are assembled by the consumer
// contract (origin registration on the common lattice, larger absolute depth wins), so they show
// the independently produced sprites and their joins, not a combined render.
//
//   bun productions/landscape/compose.ts --packages <dir of package directories> --out <new dir>
//     [--before <M0028 packages>]   also the ground expanse as the first delivery could show it

import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cameraBasis, dot, project, type Vec3 } from "../../src/preview/camera";
import { drawText, textWidth } from "../../src/preview/font";
import type { Rgba } from "../../src/preview/sheet";
import { ENTRIES } from "./catalogue";
import { COMPOSITIONS, type Composition, EXPANSE } from "./compositions";
import { readPng, writePng } from "./png";
import { AZIMUTH, ELEVATION, PIXELS_PER_METRE } from "./view";

const PPU = PIXELS_PER_METRE;
const BACKDROP = [30, 36, 44, 255] as const;

/** The manifest fields the review tools read. */
interface Manifest {
  readonly profile: { readonly depthMin: number; readonly depthMax: number };
  readonly sprites: readonly {
    readonly colorPath: string;
    readonly depthPath: string;
    readonly offset: readonly [number, number];
  }[];
  readonly regions: readonly { readonly id: string; readonly role: string }[];
  readonly visual: {
    readonly regions: readonly {
      readonly regions: readonly {
        readonly regionId: string;
        readonly outline: readonly [number, number][];
      }[];
    }[];
  };
  readonly spatial: {
    readonly samples: readonly {
      readonly components: readonly {
        readonly componentId: number;
        readonly bounds: {
          readonly min: readonly number[];
          readonly max: readonly number[];
        } | null;
      }[];
    }[];
    readonly maps: readonly {
      readonly name: string;
      readonly entries: readonly { readonly path: string | null }[];
    }[];
  };
}

export interface Sprite {
  readonly color: Rgba;
  readonly depth: Rgba;
  readonly offset: readonly [number, number];
  readonly min: number;
  readonly max: number;
  readonly manifest: Manifest;
}

const cache = new Map<string, Sprite>();
export function loadPackage(root: string, id: string): Sprite {
  const key = join(root, id);
  let found = cache.get(key);
  if (!found) {
    const manifest: Manifest = JSON.parse(
      readFileSync(join(key, "manifest.json"), "utf8"),
    );
    const s = manifest.sprites[0];
    if (!s) throw new Error(`${key}: no sprite`);
    found = {
      color: readPng(join(key, s.colorPath)),
      depth: readPng(join(key, s.depthPath)),
      offset: s.offset,
      min: manifest.profile.depthMin,
      max: manifest.profile.depthMax,
      manifest,
    };
    cache.set(key, found);
  }
  return found;
}

const canvas = (width: number, height: number): Rgba => {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(BACKDROP, i);
  return { width, height, data };
};

export const enlarge = (image: Rgba, k: number): Rgba => {
  const out = canvas(image.width * k, image.height * k);
  for (let y = 0; y < out.height; y++)
    for (let x = 0; x < out.width; x++) {
      const from = (Math.floor(y / k) * image.width + Math.floor(x / k)) * 4;
      out.data.set(
        image.data.subarray(from, from + 4),
        (y * out.width + x) * 4,
      );
    }
  return out;
};

const label = (image: Rgba, text: string, x: number, y: number, k = 1) =>
  drawText(text.toUpperCase(), x, y, k, (px, py) => {
    if (px >= 0 && py >= 0 && px < image.width && py < image.height)
      image.data.set([235, 235, 225, 255], (py * image.width + px) * 4);
  });

/** Camera of a set of packages: what registration needs beside the sprites. */
export interface ComposeView {
  readonly pixelsPerUnit: number;
  readonly elevation: number;
}
export const COMMON: ComposeView = { pixelsPerUnit: PPU, elevation: ELEVATION };

export interface Item {
  readonly sprite: Sprite;
  /** Package origin, metres. */
  readonly at: Vec3;
}

/** Where the sprite of a package at this origin lands, and the depth its origin adds. */
export function place({ sprite, at }: Item, view: ComposeView) {
  const basis = cameraBasis(AZIMUTH, view.elevation);
  const p = project(at, [0, 0, 0], basis, view.pixelsPerUnit);
  return {
    sprite,
    left: Math.round(p.x) + sprite.offset[0],
    top: Math.round(p.y) + sprite.offset[1],
    shift: dot(at, basis.C),
  };
}

export interface Frame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export function frameOf(
  items: readonly Item[],
  view: ComposeView,
  padding: number,
): Frame {
  const placed = items.map((i) => place(i, view));
  const x = Math.min(...placed.map((i) => i.left)) - padding;
  const y = Math.min(...placed.map((i) => i.top)) - padding;
  return {
    x,
    y,
    width:
      Math.max(...placed.map((i) => i.left + i.sprite.color.width)) +
      padding -
      x,
    height:
      Math.max(...placed.map((i) => i.top + i.sprite.color.height)) +
      padding -
      y,
  };
}

/**
 * The composition rule: registration by rounded origin, larger absolute depth wins, the first of
 * equals stays. `depth` is -Infinity where no sprite covers.
 */
export function draw(
  items: readonly Item[],
  frame: Frame,
  view: ComposeView,
): { image: Rgba; depth: Float64Array } {
  const out = canvas(frame.width, frame.height);
  const nearest = new Float64Array(frame.width * frame.height).fill(-Infinity);
  for (const item of items) {
    const { sprite, left, top, shift } = place(item, view);
    const { color, depth, min, max } = sprite;
    for (let y = 0; y < color.height; y++)
      for (let x = 0; x < color.width; x++) {
        const i = (y * color.width + x) * 4;
        if ((color.data[i + 3] as number) === 0) continue;
        const q =
          (depth.data[i] as number) * 256 + (depth.data[i + 1] as number);
        const d = min + (q * (max - min)) / 65535 + shift;
        const to = (top - frame.y + y) * frame.width + (left - frame.x + x);
        if (d <= (nearest[to] as number)) continue;
        nearest[to] = d;
        out.data.set(color.data.subarray(i, i + 4), to * 4);
      }
  }
  return { image: out, depth: nearest };
}

export function compose(root: string, scene: Composition) {
  const items = scene.placements.map(([id, x, y, z]) => ({
    sprite: loadPackage(root, id),
    at: [x, y, z] as Vec3,
  }));
  return draw(items, frameOf(items, COMMON, 8), COMMON).image;
}

/** Labelled cells of equal size in rows, sprites bottom-centred. */
export function sheet(
  cells: readonly { label: string; image: Rgba }[],
  columns: number,
): Rgba {
  const cw =
    Math.max(
      ...cells.map((c) => Math.max(c.image.width, textWidth(c.label, 1))),
    ) + 8;
  const ch = Math.max(...cells.map((c) => c.image.height)) + 18;
  const out = canvas(cw * columns, ch * Math.ceil(cells.length / columns));
  cells.forEach(({ label: text, image }, n) => {
    const x0 = (n % columns) * cw;
    const y0 = Math.floor(n / columns) * ch;
    label(out, text, x0 + 4, y0 + 3);
    const left = x0 + Math.floor((cw - image.width) / 2);
    const top = y0 + ch - image.height - 3;
    for (let y = 0; y < image.height; y++)
      for (let x = 0; x < image.width; x++) {
        const i = (y * image.width + x) * 4;
        if ((image.data[i + 3] as number) === 0) continue;
        out.data.set(
          image.data.subarray(i, i + 4),
          ((top + y) * out.width + left + x) * 4,
        );
      }
  });
  return out;
}

/** The sprite with the outlines of its support faces (projected region metadata). */
function withRegions(sprite: Sprite): Rgba {
  const { color, offset, manifest } = sprite;
  const out = { ...color, data: new Uint8Array(color.data) };
  const kinds = new Map(manifest.regions.map((r) => [r.id, r.role]));
  for (const r of manifest.visual.regions[0]?.regions ?? []) {
    if (kinds.get(r.regionId) !== "support_face") continue;
    const points = r.outline;
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length] as [number, number];
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])) * 2 + 1;
      for (let s = 0; s <= steps; s++) {
        const x = Math.floor(a[0] + ((b[0] - a[0]) * s) / steps) - offset[0];
        const y = Math.floor(a[1] + ((b[1] - a[1]) * s) / steps) - offset[1];
        if (x >= 0 && y >= 0 && x < out.width && y < out.height)
          out.data.set([90, 230, 255, 255], (y * out.width + x) * 4);
      }
    });
  }
  return out;
}

/** Every named physical map of one package, side by side. */
function maps(root: string, id: string) {
  const { manifest } = loadPackage(root, id);
  return manifest.spatial.maps.flatMap((m) =>
    m.entries
      .flatMap((e) => (e.path ? [e.path] : []))
      .map((path) => ({
        label: `${id}:${m.name}`,
        image: enlarge(readPng(join(root, id, path)), 3),
      })),
  );
}

if (import.meta.main) {
  const arg = (name: string) => {
    const i = process.argv.indexOf(`--${name}`);
    const value = i < 0 ? undefined : process.argv[i + 1];
    if (!value) throw new Error(`--${name} is required`);
    return value;
  };
  const root = arg("packages");
  const out = arg("out");
  mkdirSync(out, { recursive: true });
  for (const scene of COMPOSITIONS) {
    const image = compose(root, scene);
    writePng(join(out, `composition_${scene.name}.png`), image);
    writePng(join(out, `composition_${scene.name}_x2.png`), enlarge(image, 2));
    console.log(scene.name, image.width, image.height);
  }
  if (process.argv.includes("--before")) {
    // The first delivery had two variants per material and one interior per straight transition:
    // the same layout and selection, folded onto those identities.
    const image = compose(arg("before"), {
      ...EXPANSE,
      placements: EXPANSE.placements.map(([id, x, y, z]) => [
        id
          .replace(/^(ground_[a-z]+)_c$/, "$1_a")
          .replace(/^(ground_[a-z]+)_d$/, "$1_b")
          .replace(/(_r\d+)_b$/, "$1"),
        x,
        y,
        z,
      ]),
    });
    writePng(join(out, "composition_ground_expanse_before.png"), image);
  }
  const groups: Record<string, (family: string, id: string) => boolean> = {
    ground: (f, id) => f === "ground" && id.startsWith("ground_"),
    transitions: (f, id) => f === "ground" && !id.startsWith("ground_"),
    landforms: (f) =>
      ["cliff", "path", "landform", "embankment", "boulder"].includes(f),
    constructed: (f) =>
      ["ascent", "terrace", "pad", "road", "walk"].includes(f),
    vegetation: (f) => ["woody", "tuft"].includes(f),
  };
  for (const [name, take] of Object.entries(groups)) {
    const entries = ENTRIES.filter((e) => take(e.family, e.id));
    const cells = entries.map((e) => ({
      label: e.id,
      image: loadPackage(root, e.id).color,
    }));
    const columns = name === "transitions" ? 8 : 4;
    writePng(join(out, `sheet_${name}.png`), enlarge(sheet(cells, columns), 2));
  }
  const supports = [
    "cliff_a",
    "cliff_path",
    "cliff_end_left",
    "slope_100",
    "stair_100",
    "terrace_400",
    "road_ew",
    "plateau_low",
    "shelf_low",
  ];
  writePng(
    join(out, "overlay_support_regions.png"),
    enlarge(
      sheet(
        supports.map((id) => ({
          label: id,
          image: withRegions(loadPackage(root, id)),
        })),
        3,
      ),
      2,
    ),
  );
  const mapped = [
    "cliff_a",
    "cliff_path",
    "embankment",
    "terrace_400",
    "road_ns",
    "tree_dryland",
    "palm_coast_a",
    "slope_100",
  ];
  writePng(
    join(out, "maps_physical.png"),
    sheet(
      mapped.flatMap((id) => maps(root, id)),
      4,
    ),
  );
}
