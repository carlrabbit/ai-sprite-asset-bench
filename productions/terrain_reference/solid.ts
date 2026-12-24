// Production-local helper of the terrain references (M0025 A1): a module's solid as a set of 10 cm
// cells, turned into ordinary box pieces, and its exposed faces turned into planar regions with
// world-referenced appearance. It is geometry bookkeeping for these two scenes, not a terrain
// generator: every cell, finish and placement is authored by the module that calls it.

import type { RegionInput } from "ai-sprite-asset-bench/author";

/** Edge of one cell in cm. All module dimensions are whole cells. */
export const CELL = 10;

export type Cell = readonly [x: number, y: number, z: number];
/** Bottom faces are never seen by any profile of these scenes and carry no appearance. */
export type Facing = "top" | "front" | "back" | "left" | "right";

/** One appearance layer of a finish, in continuous (world-referenced) pattern coordinates. */
export interface Layer {
  readonly seed: number;
  readonly feature_cm: readonly [number, number];
  readonly palette?: readonly string[];
  readonly amplitude?: number;
}

const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** Occupied cells with their base material. Later writes replace the material, never duplicate. */
export class Solid {
  private readonly cells = new Map<string, { at: Cell; material: string }>();

  set(x: number, y: number, z: number, material: string): void {
    this.cells.set(key(x, y, z), { at: [x, y, z], material });
  }
  has(x: number, y: number, z: number): boolean {
    return this.cells.has(key(x, y, z));
  }
  remove(x: number, y: number, z: number): void {
    this.cells.delete(key(x, y, z));
  }
  /** Fill [x0, x1) x [y0, y1) x [z0, z1), in cm. */
  fill([x0, y0, z0]: Cell, [x1, y1, z1]: Cell, material: string): void {
    for (let x = x0 / CELL; x < x1 / CELL; x++)
      for (let y = y0 / CELL; y < y1 / CELL; y++)
        for (let z = z0 / CELL; z < z1 / CELL; z++) this.set(x, y, z, material);
  }
  get size(): number {
    return this.cells.size;
  }

  /**
   * Disjoint boxes covering exactly the occupied cells, merged per material along x, then z, then
   * y. Order and keys depend only on the cells.
   */
  pieces(prefix: string) {
    const order = [...this.cells.values()].sort(
      (a, b) => a.at[1] - b.at[1] || a.at[2] - b.at[2] || a.at[0] - b.at[0],
    );
    const used = new Set<string>();
    const free = (x: number, y: number, z: number, m: string): boolean =>
      !used.has(key(x, y, z)) && this.cells.get(key(x, y, z))?.material === m;
    const out: {
      key: string;
      minCm: readonly [number, number, number];
      sizeCm: readonly [number, number, number];
      material: string;
    }[] = [];
    for (const {
      at: [x, y, z],
      material,
    } of order) {
      if (used.has(key(x, y, z))) continue;
      let w = 1;
      while (free(x + w, y, z, material)) w++;
      const row = (yy: number, zz: number) =>
        Array.from({ length: w }, (_, i) =>
          free(x + i, yy, zz, material),
        ).every(Boolean);
      let d = 1;
      while (row(y, z + d)) d++;
      let h = 1;
      while (
        Array.from({ length: d }, (_, k) => row(y + h, z + k)).every(Boolean)
      )
        h++;
      for (let i = 0; i < w; i++)
        for (let j = 0; j < h; j++)
          for (let k = 0; k < d; k++) used.add(key(x + i, y + j, z + k));
      out.push({
        key: `${prefix}_${out.length}`,
        minCm: [x * CELL, y * CELL, z * CELL],
        sizeCm: [w * CELL, h * CELL, d * CELL],
        material,
      });
    }
    return out;
  }

  /**
   * Planar regions and variation effects over the exposed faces. `finish` names the appearance of
   * one exposed cell face (null leaves the base material). Pattern coordinates come from the cell's
   * world position (`world` is the module's origin in the scene), so a module shows the same field
   * whether it is produced alone or in the scene:
   *   top (U +x, V -z): [x, ref - z]     front (U +x): [x, y]     left (U +z): [z, y]
   *   right (U -z): [ref - z, y]         back (U -x): [ref - x, y]
   */
  surfaces(
    world: Cell,
    ref: number,
    finishes: Readonly<Record<string, readonly Layer[]>>,
    finish: (facing: Facing, cell: Cell) => string | null,
  ) {
    const planes = new Map<string, Map<string, string>>();
    for (const {
      at: [x, y, z],
    } of this.cells.values()) {
      const faces: [Facing, boolean, number, number, number][] = [
        ["top", this.has(x, y + 1, z), y + 1, x, -z - 1],
        ["front", this.has(x, y, z + 1), z + 1, x, y],
        ["back", this.has(x, y, z - 1), z, -x - 1, y],
        ["left", this.has(x - 1, y, z), x, z, y],
        ["right", this.has(x + 1, y, z), x + 1, -z - 1, y],
      ];
      for (const [facing, buried, plane, u, v] of faces) {
        if (buried) continue;
        const name = finish(facing, [x, y, z]);
        if (name === null) continue;
        const id = `${facing}|${plane}`;
        let face = planes.get(id);
        if (!face) {
          face = new Map();
          planes.set(id, face);
        }
        face.set(`${u},${v}`, name);
      }
    }
    const regions: RegionInput[] = [];
    const effects: {
      region: string;
      use: "detailing.variation";
      parameters: Record<string, unknown>;
    }[] = [];
    for (const [id, face] of [...planes].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const [facing, at] = id.split("|") as [Facing, string];
      const plane = Number(at) * CELL;
      for (const [name, u0, v0, u1, v1] of rectangles(face)) {
        const region = `${facing}_${at}_${u0}_${v0}`.replaceAll("-", "m");
        const size = [(u1 - u0) * CELL, (v1 - v0) * CELL] as const;
        const [a, b] = [u0 * CELL, v0 * CELL];
        const [na, nb] = [0 - a, 0 - b];
        const [wx, wy, wz] = world;
        const placed = {
          // v = -z - 1 per cell, so the region's V origin is its nearest (largest) z
          top: {
            positionCm: [a, plane, nb] as const,
            frame: { up: "+y", front: "+z" } as const,
            offset: [wx + a, ref - wz + b],
          },
          front: {
            positionCm: [a, b, plane] as const,
            offset: [wx + a, wy + b],
          },
          back: {
            positionCm: [na, b, plane] as const,
            rotation: [0, 180, 0] as const,
            offset: [ref - wx + a, wy + b],
          },
          left: {
            positionCm: [plane, b, a] as const,
            rotation: [0, -90, 0] as const,
            offset: [wz + a, wy + b],
          },
          right: {
            positionCm: [plane, b, na] as const,
            rotation: [0, 90, 0] as const,
            offset: [ref - wz + a, wy + b],
          },
        }[facing];
        const { offset, ...frame } = placed;
        regions.push({
          id: region,
          kind: "planar_region",
          role: "exterior_surface",
          sizeCm: size,
          stepCm: CELL,
          ...frame,
        });
        for (const layer of finishes[name] ?? [])
          effects.push({
            region,
            use: "detailing.variation",
            parameters: { ...layer, sample_offset_cm: offset },
          });
      }
    }
    return { regions, effects };
  }
}

/**
 * Rectangles of one finish each covering the named cells of a plane. One finish whose bounding
 * rectangle holds no cell of another finish becomes a single rectangle (the other cells inside it
 * are buried); otherwise cells are merged greedily, so finishes never bleed into each other.
 */
function rectangles(
  face: ReadonlyMap<string, string>,
): [string, number, number, number, number][] {
  const cells = [...face].map(([k, name]) => {
    const [u, v] = k.split(",").map(Number) as [number, number];
    return { u, v, name };
  });
  cells.sort((a, b) => a.v - b.v || a.u - b.u);
  const out: [string, number, number, number, number][] = [];
  const merged = new Set<string>();
  for (const name of new Set(cells.map((c) => c.name))) {
    const own = cells.filter((c) => c.name === name);
    const u0 = Math.min(...own.map((c) => c.u));
    const v0 = Math.min(...own.map((c) => c.v));
    const u1 = Math.max(...own.map((c) => c.u)) + 1;
    const v1 = Math.max(...own.map((c) => c.v)) + 1;
    const clean = !cells.some(
      (c) => c.name !== name && c.u >= u0 && c.u < u1 && c.v >= v0 && c.v < v1,
    );
    if (clean) {
      out.push([name, u0, v0, u1, v1]);
      continue;
    }
    const free = (u: number, v: number) =>
      face.get(`${u},${v}`) === name && !merged.has(`${u},${v}`);
    for (const { u, v } of own) {
      if (!free(u, v)) continue;
      let w = 1;
      while (free(u + w, v)) w++;
      let h = 1;
      while (
        Array.from({ length: w }, (_, i) => free(u + i, v + h)).every(Boolean)
      )
        h++;
      for (let i = 0; i < w; i++)
        for (let j = 0; j < h; j++) merged.add(`${u + i},${v + j}`);
      out.push([name, u, v, u + w, v + h]);
    }
  }
  return out;
}

/** A stable 0..1 value of integer coordinates, for authored irregular edges of patches. */
export function jitter(a: number, b: number, c = 0): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (c | 0), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The shared views: one lit common view, supplements and an isolated detail density. */
export const LIGHTING = {
  fps: 1,
  depthRange: [-16, 16] as [number, number],
  channels: ["color", "depth"] as ("color" | "depth")[],
  ambient: 0.62,
  lights: [
    { direction: [0.25, 1, 0.55] as [number, number, number], intensity: 0.48 },
  ],
};
