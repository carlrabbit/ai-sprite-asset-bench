// Raster seam characterization (M0028-A1) from native packages: independently produced tiles,
// composed as the review compositor does, against one natively produced combined tile.
//
//   bun productions/landscape/seams.ts --packages <dir> --control <dir> --out <new dir>
//
// `--control` holds the productions of `seams_control.ts`. Every number is measured on the colour
// and depth files of those packages; nothing is re-rendered or repaired.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cameraBasis, dot, project, type Vec3 } from "../../src/preview/camera";
import type { Rgba } from "../../src/preview/sheet";
import { enlarge, loadPackage, sheet } from "./compose";
import { EXPANSE, EXPANSE_TILES } from "./compositions";
import { writePng } from "./png";
import { BLOCK } from "./seams_control";
import { AZIMUTH, ELEVATION, PIXELS_PER_METRE } from "./view";

const BASIS = cameraBasis(AZIMUTH, ELEVATION);
const PPU = PIXELS_PER_METRE;
/** Two sprites rounded apart can differ by one pixel row of datum depth (0.039 m) on their own. */
const PAIR_TOLERANCE_M = 0.05;

interface Item {
  readonly root: string;
  readonly id: string;
  /** Package origin in metres. */
  readonly at: Vec3;
}

interface Raster {
  readonly width: number;
  readonly height: number;
  readonly color: Uint8Array;
  readonly depth: Float64Array;
  /**
   * 1 where the winning sprite pixel is a side face: the ray through it crosses the ground datum
   * y = 0 outside the sprite's produced footprint, so it cannot be that tile's top. Decided on the
   * sprite's own lattice; no depth tolerance is involved.
   */
  readonly side: Uint8Array;
  /** 1 where any sprite offers a top surface pixel, whether or not it wins. */
  readonly top: Uint8Array;
  /** Number of sprites covering each pixel. */
  readonly layers: Uint8Array;
}

/** Ground position [x, z] seen through the centre of a pixel relative to the origin. */
function datum(px: number, py: number): [number, number] {
  const u = (px + 0.5) / PPU;
  const v = -(py + 0.5) / PPU;
  const d = (-v * BASIS.U[1]) / BASIS.C[1];
  return [
    u * BASIS.R[0] + v * BASIS.U[0] + d * BASIS.C[0],
    u * BASIS.R[2] + v * BASIS.U[2] + d * BASIS.C[2],
  ];
}

/** Produced x and z extent of a package around its origin, metres. */
function footprint(item: Item): [[number, number], [number, number]] {
  const bounds = loadPackage(
    item.root,
    item.id,
  ).manifest.spatial.samples[0]?.components.find(
    (c) => c.componentId === 1,
  )?.bounds;
  if (!bounds) throw new Error(`${item.id}: no produced bounds`);
  const axis = (i: number): [number, number] => [
    bounds.min[i] as number,
    bounds.max[i] as number,
  ];
  return [axis(0), axis(2)];
}

/** `shift` is the common fractional pixel position of the scene origin. */
function raster(
  items: readonly Item[],
  shift: readonly [number, number],
  frame: { x: number; y: number; width: number; height: number },
  /**
   * Candidate consumer remedy, measured only: move each sprite's depth along the ground plane by
   * the same rounding that moved its pixels.
   */
  snapDepth = false,
): Raster {
  const { width, height } = frame;
  const color = new Uint8Array(width * height * 4);
  const depth = new Float64Array(width * height).fill(-Infinity);
  const layers = new Uint8Array(width * height);
  const side = new Uint8Array(width * height);
  const topCandidates = new Uint8Array(width * height);
  for (const item of items) {
    const sprite = loadPackage(item.root, item.id);
    const p = project(item.at, [0, 0, 0], BASIS, PPU);
    const left = Math.round(p.x + shift[0]) + sprite.offset[0] - frame.x;
    const top = Math.round(p.y + shift[1]) + sprite.offset[1] - frame.y;
    const rounded = Math.round(p.y + shift[1]) - (p.y + shift[1]);
    const lift =
      dot(item.at, BASIS.C) +
      (snapDepth ? ((rounded / PPU) * BASIS.U[1]) / BASIS.C[1] : 0);
    const [bx, bz] = footprint(item);
    for (let y = 0; y < sprite.color.height; y++)
      for (let x = 0; x < sprite.color.width; x++) {
        const i = (y * sprite.color.width + x) * 4;
        if (!sprite.color.data[i + 3]) continue;
        const [tx, ty] = [left + x, top + y];
        if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
        const to = ty * width + tx;
        const q =
          (sprite.depth.data[i] as number) * 256 +
          (sprite.depth.data[i + 1] as number);
        const local = sprite.min + (q * (sprite.max - sprite.min)) / 65535;
        const d = local + lift;
        layers[to] = (layers[to] as number) + 1;
        // Every candidate is classified, winner or not.
        const [gx, gz] = datum(x + sprite.offset[0], y + sprite.offset[1]);
        const isSide = gx < bx[0] || gx > bx[1] || gz < bz[0] || gz > bz[1];
        if (!isSide) topCandidates[to] = 1;
        if (d <= (depth[to] as number)) continue;
        depth[to] = d;
        side[to] = isSide ? 1 : 0;
        color.set(sprite.color.data.subarray(i, i + 4), to * 4);
      }
  }
  return { width, height, color, depth, side, top: topCandidates, layers };
}

/** Pixel centre lies on the datum inside [x0,x1] x [z0,z1] metres, shrunk by `margin` pixels. */
function inside(
  px: number,
  py: number,
  shift: readonly [number, number],
  [x0, x1, z0, z1]: readonly [number, number, number, number],
  margin: number,
): boolean {
  const u = (px + 0.5 - shift[0]) / PPU;
  const v = -(py + 0.5 - shift[1]) / PPU;
  const d = (-v * BASIS.U[1]) / BASIS.C[1];
  const x = u * BASIS.R[0] + v * BASIS.U[0] + d * BASIS.C[0];
  const z = u * BASIS.R[2] + v * BASIS.U[2] + d * BASIS.C[2];
  const m = margin / PPU;
  return x > x0 + m && x < x1 - m && z > z0 + m && z < z1 - m;
}

interface Tally {
  /** Interior pixels examined. */
  pixels: number;
  /** No sprite covers the pixel: alpha 0 in the composite. */
  uncovered: number;
  /** The winner lies below the ground datum: an exposed side face. */
  side: number;
  /** Coverage defect: a side wins where no sprite offers a top pixel. */
  sideNoTop: number;
  /** Depth-selection defect: a side wins although a top pixel was available. */
  sideOverTop: number;
  /** Covered by two or more sprites. */
  overlap: number;
  /** Winner depth differs from the reference by more than the tolerance. */
  depth: number;
  /** Winner colour differs from the reference. */
  color: number;
}
const zero = (): Tally => ({
  pixels: 0,
  uncovered: 0,
  side: 0,
  sideNoTop: 0,
  sideOverTop: 0,
  overlap: 0,
  depth: 0,
  color: 0,
});

/** Classifies the interior pixels; returns a marked copy of the composite for inspection. */
function classify(
  out: Raster,
  frame: { x: number; y: number },
  shift: readonly [number, number],
  rect: readonly [number, number, number, number],
  tally: Tally,
  reference?: Raster,
): Rgba {
  const marked = new Uint8Array(out.color);
  for (let y = 0; y < out.height; y++)
    for (let x = 0; x < out.width; x++) {
      const [px, py] = [x + frame.x, y + frame.y];
      if (!inside(px, py, shift, rect, 1.5)) continue;
      const to = y * out.width + x;
      tally.pixels++;
      const mark = (rgb: readonly [number, number, number]) =>
        marked.set([...rgb, 255], to * 4);
      if ((out.layers[to] as number) > 1) tally.overlap++;
      if (!out.layers[to]) {
        tally.uncovered++;
        mark([255, 0, 255]);
        continue;
      }
      if (out.side[to]) {
        tally.side++;
        if (out.top[to]) tally.sideOverTop++;
        else tally.sideNoTop++;
        // cyan: no top pixel exists there; yellow: a top pixel lost to it.
        mark(out.top[to] ? [255, 230, 0] : [0, 255, 255]);
      }
      if (!reference) continue;
      if (
        Math.abs((out.depth[to] as number) - (reference.depth[to] as number)) >
        PAIR_TOLERANCE_M
      )
        tally.depth++;
      if (
        [0, 1, 2].some(
          (c) => out.color[to * 4 + c] !== reference.color[to * 4 + c],
        )
      )
        tally.color++;
    }
  return { width: out.width, height: out.height, data: marked };
}

const crop = (
  image: Rgba,
  x0: number,
  y0: number,
  w: number,
  h: number,
): Rgba => {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    data.set(
      image.data.subarray(
        ((y0 + y) * image.width + x0) * 4,
        ((y0 + y) * image.width + x0 + w) * 4,
      ),
      y * w * 4,
    );
  return { width: w, height: h, data };
};

if (import.meta.main) {
  const arg = (name: string) => {
    const i = process.argv.indexOf(`--${name}`);
    const value = i < 0 ? undefined : process.argv[i + 1];
    if (!value) throw new Error(`--${name} is required`);
    return value;
  };
  const packages = arg("packages");
  const control = arg("control");
  const out = arg("out");
  mkdirSync(out, { recursive: true });

  const metres = (cm: number) => cm / 100;
  const tiles: Item[] = Object.entries(BLOCK).map(([v, [x, z]]) => ({
    root: packages,
    id: `ground_earth_${v}`,
    at: [metres(x), 0, metres(z)],
  }));
  const shared: Item[] = Object.keys(BLOCK).map((v) => ({
    root: control,
    id: `control_${v}`,
    at: [0, 0, 0],
  }));
  const combined: Item[] = [
    { root: packages, id: "ground_earth_400", at: [0, 0, 0] },
  ];
  const frame = { x: -112, y: -80, width: 224, height: 176 };
  const block = [-2, 2, -2, 2] as const;

  // The geometry statement the comparison rests on: produced component bounds at the placements,
  // and the projected origins.
  const placedXZ = (t: Item) =>
    footprint(t).map((axis, n) => axis.map((v) => v + (t.at[n * 2] as number)));
  const offsets = tiles.map((t) => {
    const p = project(t.at, [0, 0, 0], BASIS, PPU);
    return {
      id: t.id,
      originPx: [p.x, p.y],
      sprite: loadPackage(packages, t.id).offset,
      placedXZ: placedXZ(t),
    };
  });

  // Control: one shared pixel lattice.
  const exact = zero();
  classify(
    raster(shared, [0, 0], frame),
    frame,
    [0, 0],
    block,
    exact,
    raster(combined, [0, 0], frame),
  );

  // Independent placements: a 16 x 16 sweep of the fractional position of the block.
  const sweep = zero();
  const phases: { shift: [number, number]; tally: Tally }[] = [];
  const crops: { label: string; image: Rgba }[] = [];
  for (let j = 0; j < 16; j++)
    for (let i = 0; i < 16; i++) {
      const shift: [number, number] = [i / 16, j / 16];
      const tally = zero();
      classify(
        raster(tiles, shift, frame),
        frame,
        shift,
        block,
        tally,
        raster(combined, shift, frame),
      );
      for (const key of Object.keys(sweep) as (keyof Tally)[])
        sweep[key] += tally[key];
      phases.push({ shift, tally });
    }
  const bad = (t: Tally) => t.uncovered + t.side;
  const ordered = [...phases].sort((a, b) => bad(a.tally) - bad(b.tally));
  const shown = [
    ordered[0],
    ordered[Math.floor(ordered.length / 2)],
    ordered.at(-1),
  ] as (typeof ordered)[number][];
  const window = [62, 40, 100, 96] as const;
  for (const [n, { shift, tally }] of shown.entries()) {
    const name = ["best", "median", "worst"][n] as string;
    const tileRaster = raster(tiles, shift, frame);
    const marked = classify(tileRaster, frame, shift, block, zero());
    const reference = raster(combined, shift, frame);
    for (const [kind, image] of [
      ["combined", { ...reference, data: reference.color }],
      ["tiles", { ...tileRaster, data: tileRaster.color }],
      ["marked", marked],
    ] as const)
      crops.push({
        label: `${name} ${kind} ${tally.uncovered}u ${tally.side}s`,
        image: enlarge(crop(image, ...window), 6),
      });
  }
  writePng(join(out, "seams_crops.png"), sheet(crops, 3));

  const snapped = zero();
  for (const { shift } of phases)
    classify(
      raster(tiles, shift, frame, true),
      frame,
      shift,
      block,
      snapped,
      raster(combined, shift, frame, true),
    );

  // The larger composition at its own placement: there is no combined reference, only coverage.
  const items: Item[] = EXPANSE.placements.map(([id, x, y, z]) => ({
    root: packages,
    id,
    at: [x, y, z],
  }));
  const half = [EXPANSE_TILES.x, EXPANSE_TILES.z] as const;
  const big = { x: -640, y: -400, width: 1280, height: 800 };
  const expanse = zero();
  const marked = classify(
    raster(items, [0, 0], big),
    big,
    [0, 0],
    [-half[0], half[0], -half[1], half[1]],
    expanse,
  );
  writePng(join(out, "seams_expanse_marked.png"), marked);
  const expanseSnapped = zero();
  classify(
    raster(items, [0, 0], big, true),
    big,
    [0, 0],
    [-half[0], half[0], -half[1], half[1]],
    expanseSnapped,
  );

  const report = {
    pixelsPerMetre: PPU,
    toleranceMetres: { againstCombined: PAIR_TOLERANCE_M },
    tileOrigins: offsets,
    sharedLatticeControl: exact,
    independentPlacementSweep: {
      phases: phases.length,
      total: sweep,
      phasesWithoutUncovered: phases.filter((p) => !p.tally.uncovered).length,
      phasesWithoutSide: phases.filter((p) => !p.tally.side).length,
      maxUncovered: Math.max(...phases.map((p) => p.tally.uncovered)),
      maxSide: Math.max(...phases.map((p) => p.tally.side)),
    },
    expanse,
    measuredConsumerRemedy: {
      name: "depth moved with the rounded pixel position",
      sweep: snapped,
      expanse: expanseSnapped,
    },
  };
  writeFileSync(
    join(out, "seams.json"),
    `${JSON.stringify(report, null, 1)}\n`,
  );
  console.log(JSON.stringify(report));
}
