// Composes the independently produced parts of every lab scene with the repository's review rule
// (rounded origins, larger absolute depth wins) and compares each composite with the natively
// rendered combined scene.
//
//   bun productions/raster_lab/measure.ts --in <production dir> --out <new dir> [--log <batch log>]
//
// Every pixel of a composite is compared, silhouettes included:
//   hole       the reference is covered, no sprite covers the pixel
//   excess     the composite is covered, the reference is not (a filled opening, or overhang)
//   selection  wrong colour although some sprite offered the reference colour there
//   coverage   wrong colour and no sprite offered the reference colour there
// `gross` counts the differing pixels that a displacement of one pixel cannot explain: the reference
// colour is not in the composite's 3 x 3 neighbourhood, or the reverse.

import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cameraBasis, dot, project, type Vec3 } from "../../src/preview/camera";
import type { Rgba } from "../../src/preview/sheet";
import { enlarge, loadPackage, sheet } from "../landscape/compose";
import { writePng } from "../landscape/png";
import { type Candidate, off } from "./lattice";
import { PLAN, profilesOf, REFERENCES, type Reference } from "./plan";
import { SCENES } from "./scenes";

const NONE = -1;
type Strategy = "exact-depth" | "snapped-depth";

interface Frame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface Image {
  readonly colour: Int32Array;
  readonly depth: Float64Array;
  /** Every colour any sprite offered at a pixel. */
  readonly offered: (Set<number> | undefined)[];
}

const rgbAt = (data: ArrayLike<number>, i: number) =>
  ((data[i] as number) << 16) |
  ((data[i + 1] as number) << 8) |
  (data[i + 2] as number);

interface Item {
  readonly root: string;
  readonly asset: string;
  readonly at: Vec3;
}

function placedSprite(c: Candidate, item: Item) {
  const sprite = loadPackage(item.root, item.asset);
  const basis = cameraBasis(315, c.elevation);
  const p = project(item.at, [0, 0, 0], basis, c.pixelsPerUnit);
  return {
    sprite,
    left: Math.round(p.x) + sprite.offset[0],
    top: Math.round(p.y) + sprite.offset[1],
    exact: dot(item.at, basis.C),
    // Depth of the position the rounding actually moved the sprite to, along the ground.
    moved:
      (((Math.round(p.y) - p.y) / c.pixelsPerUnit) * basis.U[1]) / basis.C[1],
  };
}

function draw(
  c: Candidate,
  items: readonly Item[],
  frame: Frame,
  strategy: Strategy,
): Image {
  const size = frame.width * frame.height;
  const colour = new Int32Array(size).fill(NONE);
  const depth = new Float64Array(size).fill(-Infinity);
  const offered: (Set<number> | undefined)[] = new Array(size);
  for (const item of items) {
    const { sprite, left, top, exact, moved } = placedSprite(c, item);
    const lift = exact + (strategy === "snapped-depth" ? moved : 0);
    const { color, depth: z, min, max } = sprite;
    for (let y = 0; y < color.height; y++)
      for (let x = 0; x < color.width; x++) {
        const i = (y * color.width + x) * 4;
        if (!color.data[i + 3]) continue;
        const to = (top - frame.y + y) * frame.width + (left - frame.x + x);
        const q = (z.data[i] as number) * 256 + (z.data[i + 1] as number);
        const d = min + (q * (max - min)) / 65535 + lift;
        const rgb = rgbAt(color.data, i);
        let set = offered[to];
        if (!set) {
          set = new Set();
          offered[to] = set;
        }
        set.add(rgb);
        if (d <= (depth[to] as number)) continue;
        depth[to] = d;
        colour[to] = rgb;
      }
  }
  return { colour, depth, offered };
}

function frameOf(c: Candidate, items: readonly Item[]): Frame {
  const placed = items.map((i) => placedSprite(c, i));
  const x = Math.min(...placed.map((p) => p.left)) - 2;
  const y = Math.min(...placed.map((p) => p.top)) - 2;
  return {
    x,
    y,
    width:
      Math.max(...placed.map((p) => p.left + p.sprite.color.width)) + 2 - x,
    height:
      Math.max(...placed.map((p) => p.top + p.sprite.color.height)) + 2 - y,
  };
}

export interface Tally {
  covered: number;
  differing: number;
  hole: number;
  excess: number;
  selection: number;
  coverage: number;
  gross: number;
  /** Differing pixels where neither side shows a free object. */
  awayFromObjects: number;
  /**
   * Differing pixels more than one pixel away from every sprite whose origin is between pixels:
   * what remains when rounding cannot be the cause.
   */
  clearOfOffLattice: number;
  /** Equal colour but depth differing by more than 2 mm. */
  depthOnly: number;
  /** Pixels that change when the sprites are drawn in reverse order (depth ties). */
  orderDependent: number;
}

function near(image: Image, width: number, at: number, rgb: number): boolean {
  const x = at % width;
  for (const dy of [-width, 0, width])
    for (const dx of [-1, 0, 1]) {
      // no wrapping into the neighbouring row
      if (x + dx < 0 || x + dx >= width) continue;
      if ((image.colour[at + dy + dx] ?? NONE) === rgb) return true;
    }
  return false;
}

function compare(
  reference: Image,
  composite: Image,
  reversed: Image,
  width: number,
  objects: ReadonlySet<number>,
  nearOffLattice: Uint8Array,
) {
  const t: Tally = {
    covered: 0,
    differing: 0,
    hole: 0,
    excess: 0,
    selection: 0,
    coverage: 0,
    gross: 0,
    awayFromObjects: 0,
    clearOfOffLattice: 0,
    depthOnly: 0,
    orderDependent: 0,
  };
  const marks: (readonly [number, number])[] = [];
  for (let i = 0; i < reference.colour.length; i++) {
    const want = reference.colour[i] as number;
    const got = composite.colour[i] as number;
    if (want !== NONE) t.covered++;
    if (got !== reversed.colour[i]) t.orderDependent++;
    if (want === got) {
      if (
        want !== NONE &&
        Math.abs(
          (reference.depth[i] as number) - (composite.depth[i] as number),
        ) > 0.002
      )
        t.depthOnly++;
      continue;
    }
    t.differing++;
    if (!nearOffLattice[i]) t.clearOfOffLattice++;
    if (!objects.has(want) && !objects.has(got)) t.awayFromObjects++;
    let mark: number;
    if (got === NONE) {
      t.hole++;
      mark = 0xff00ff;
    } else if (want === NONE) {
      t.excess++;
      mark = 0xffffff;
    } else if (composite.offered[i]?.has(want)) {
      t.selection++;
      mark = 0xffe600;
    } else {
      t.coverage++;
      mark = 0x00ffff;
    }
    if (!near(composite, width, i, want) || !near(reference, width, i, got))
      t.gross++;
    marks.push([i, mark]);
  }
  return { tally: t, marks };
}

const BACKDROP = 0x1e242c;
function rgba(colour: Int32Array, width: number, height: number): Rgba {
  const data = new Uint8Array(width * height * 4);
  colour.forEach((c, i) => {
    const v = c === NONE ? BACKDROP : c;
    data.set([v >> 16, (v >> 8) & 255, v & 255, 255], i * 4);
  });
  return { width, height, data };
}

function crop(image: Rgba, x: number, y: number, w: number, h: number): Rgba {
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++)
    data.set(
      image.data.subarray(
        ((y + j) * image.width + x) * 4,
        ((y + j) * image.width + x + w) * 4,
      ),
      j * w * 4,
    );
  return { width: w, height: h, data };
}

/** Top-left of the window of the given size holding most marks. */
function busiest(
  marks: readonly (readonly [number, number])[],
  frame: Frame,
  w: number,
  h: number,
): [number, number] {
  let best: [number, number] = [
    Math.max(0, (frame.width - w) >> 1),
    Math.max(0, (frame.height - h) >> 1),
  ];
  let most = 0;
  for (let y = 0; y + h <= frame.height; y += h >> 2)
    for (let x = 0; x + w <= frame.width; x += w >> 2) {
      let n = 0;
      for (const [i] of marks) {
        const [px, py] = [i % frame.width, Math.floor(i / frame.width)];
        if (px >= x && px < x + w && py >= y && py < y + h) n++;
      }
      if (n > most) {
        most = n;
        best = [x, y];
      }
    }
  return best;
}

if (import.meta.main) {
  const arg = (name: string, optional = false): string => {
    const i = process.argv.indexOf(`--${name}`);
    const value = i < 0 ? undefined : process.argv[i + 1];
    if (!value && !optional) throw new Error(`--${name} is required`);
    return value ?? "";
  };
  const root = arg("in");
  const out = arg("out");
  mkdirSync(out, { recursive: true });

  const results: Record<string, unknown>[] = [];
  const crops = new Map<string, { label: string; image: Rgba }[]>();
  const content: { label: string; image: Rgba }[] = [];
  const manifests: Record<string, unknown> = {};

  for (const ref of REFERENCES as readonly Reference[]) {
    const { scene, profile: c } = ref;
    const dir = join(root, c.key);
    const combined: Item[] = [{ root: dir, asset: ref.asset, at: [0, 0, 0] }];
    const items: Item[] = ref.parts.map((p) => ({
      root: dir,
      asset: p.asset,
      at: p.at,
    }));
    const frame = frameOf(c, [...combined, ...items]);
    const reference = draw(c, combined, frame, "exact-depth");

    const objects = new Set<number>();
    const parts = SCENES[scene.key];
    parts?.forEach((part, i) => {
      if (!part.free) return;
      const { data } = loadPackage(dir, `part_${scene.key}_${i}`).color;
      for (let j = 0; j < data.length; j += 4)
        if (data[j + 3]) objects.add(rgbAt(data, j));
    });

    // The camera phase of this reference: the pixel fraction its offset projects to.
    const basis = cameraBasis(315, c.elevation);
    const shift = project(ref.offset, [0, 0, 0], basis, c.pixelsPerUnit);
    const phase = [shift.x, shift.y].map(
      (v) => +(v - Math.floor(v)).toFixed(3),
    );
    const loose = items.filter((i) => {
      const p = project(i.at, [0, 0, 0], basis, c.pixelsPerUnit);
      return off(p.x, p.y) > 1e-6;
    });
    const offLattice = loose.length;
    const nearOffLattice = new Uint8Array(frame.width * frame.height);
    for (const item of loose) {
      const { colour } = draw(c, [item], frame, "exact-depth");
      colour.forEach((v, i) => {
        if (v === NONE) return;
        for (const dy of [-frame.width, 0, frame.width])
          for (const dx of [-1, 0, 1]) nearOffLattice[i + dy + dx] = 1;
      });
    }

    for (const strategy of ["exact-depth", "snapped-depth"] as const) {
      const composite = draw(c, items, frame, strategy);
      const reversed = draw(c, [...items].reverse(), frame, strategy);
      const { tally, marks } = compare(
        reference,
        composite,
        reversed,
        frame.width,
        objects,
        nearOffLattice,
      );
      results.push({
        scene: scene.key,
        profile: c.key,
        variant: ref.variant,
        phase,
        offLatticeParts: offLattice,
        parts: items.length,
        strategy,
        ...tally,
      });
      if (strategy !== "snapped-depth" || ref.variant !== "p0") continue;
      if (scene.real)
        content.push({
          label: `${scene.key} ${c.key} ${c.pixelsPerUnit.toFixed(2)}ppm ${c.elevation.toFixed(2)}deg`,
          image: rgba(composite.colour, frame.width, frame.height),
        });
      const [w, h] = [96, 72];
      const [x, y] = busiest(marks, frame, w, h);
      const marked = new Int32Array(composite.colour);
      for (const [i, m] of marks) marked[i] = m;
      const list = crops.get(scene.key) ?? [];
      crops.set(scene.key, list);
      for (const [kind, colour] of [
        ["combined", reference.colour],
        ["parts", composite.colour],
        ["marked", marked],
      ] as const)
        list.push({
          label: `${c.key} ${kind} ${tally.differing}`,
          image: enlarge(
            crop(rgba(colour, frame.width, frame.height), x, y, w, h),
            5,
          ),
        });
    }
  }

  // Manifest serialization of the profile numbers, and cost.
  const log = arg("log", true);
  const elapsed = new Map<string, number>();
  if (log) {
    const text = readFileSync(log, "utf8");
    const parsed = JSON.parse(
      text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1),
    ) as {
      jobs: {
        id: string;
        result?: { production?: { elapsedMs: number } };
      }[];
    };
    for (const j of parsed.jobs)
      elapsed.set(j.id, j.result?.production?.elapsedMs ?? 0);
  }
  const hii = PLAN.find((s) => s.key === "hii") as (typeof PLAN)[number];
  const cost = profilesOf(hii).map((c) => {
    const real = [...new Set(hii.parts.map((p) => p.asset))];
    let pixels = 0;
    let bytes = 0;
    let ms = 0;
    for (const asset of real) {
      const s = loadPackage(join(root, c.key), asset);
      pixels += s.color.width * s.color.height;
      const m = JSON.parse(
        readFileSync(join(root, c.key, asset, "manifest.json"), "utf8"),
      );
      for (const f of [m.sprites[0].colorPath, m.sprites[0].depthPath])
        bytes += statSync(join(root, c.key, asset, f)).size;
      ms += elapsed.get(`${c.key}-${asset}`) ?? 0;
      manifests[c.key] = {
        pixelsPerUnit: m.profile.pixelsPerUnit,
        elevationDegrees: m.profile.elevationDegrees,
        exactlyAsDeclared:
          m.profile.pixelsPerUnit === c.pixelsPerUnit &&
          m.profile.elevationDegrees === c.elevation,
      };
    }
    return {
      profile: c.key,
      assets: real.length,
      spritePixels: pixels,
      imageBytes: bytes,
      productionMs: ms,
    };
  });

  for (const [scene, list] of crops)
    writePng(join(out, `lab_crops_${scene}.png`), sheet(list, 3));
  for (const name of new Set(content.map((c) => c.label.split(" ")[0])))
    writePng(
      join(out, `lab_content_${name}.png`),
      sheet(
        content.filter((c) => c.label.startsWith(`${name} `)),
        2,
      ),
    );
  writeFileSync(
    join(out, "raster_lab.json"),
    `${JSON.stringify({ manifests, cost, results }, null, 1)}\n`,
  );
  console.log(JSON.stringify({ manifests, cost }));
  const columns = [
    "differing",
    "hole",
    "excess",
    "selection",
    "coverage",
    "gross",
    "awayFromObjects",
    "clearOfOffLattice",
    "depthOnly",
    "orderDependent",
  ];
  console.log(
    ["scene", "profile", "v", "strategy", "offLattice", ...columns].join("\t"),
  );
  for (const r of results)
    console.log(
      [
        r.scene,
        r.profile,
        r.variant,
        (r.strategy as string).split("-")[0],
        r.offLatticeParts,
        ...columns.map((k) => r[k]),
      ].join("\t"),
    );
}
