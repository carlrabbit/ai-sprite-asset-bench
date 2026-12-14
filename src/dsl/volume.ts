// Canonical discrete voxel volume: integer cell indices holding material identities.
// Independent of any host. Physical placement (density, origin) is carried alongside, never baked in.

import type { Vec3 } from "./math";
import type { MaterialIdentity } from "./model";

export interface VoxelCell {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly material: MaterialIdentity;
}

/** Mutable construction buffer used by the evaluator. */
export class VolumeBuilder {
  readonly cells: Uint32Array;
  readonly table: MaterialIdentity[] = [];
  private readonly lookup = new Map<string, number>();
  constructor(
    readonly size: Vec3,
    readonly density: number,
    readonly origin: Vec3,
  ) {
    this.cells = new Uint32Array(size[0] * size[1] * size[2]);
  }
  index(x: number, y: number, z: number): number {
    return x + this.size[0] * (y + this.size[1] * z);
  }
  /** Slot in the material table (1-based; 0 means empty). */
  intern(m: MaterialIdentity): number {
    let i = this.lookup.get(m.id);
    if (i === undefined) {
      this.table.push(m);
      i = this.table.length;
      this.lookup.set(m.id, i);
    }
    return i;
  }
  set(x: number, y: number, z: number, slot: number): void {
    this.cells[this.index(x, y, z)] = slot;
  }
  get(x: number, y: number, z: number): number {
    return this.cells[this.index(x, y, z)] ?? 0;
  }
  finish(): VoxelVolume {
    return new VoxelVolume(
      this.size,
      this.density,
      this.origin,
      this.cells,
      this.table,
    );
  }
}

/**
 * Read-only evaluation result. Storage is held in runtime-private (`#`) fields, the instance and its
 * exposed dimension arrays and material identities are frozen, and every query that returns
 * collections returns fresh copies, so supported use cannot change the compiler's shared result.
 * (This is encapsulation of the voxel data, not a security boundary.) Cell index (x, y, z) covers physical
 * [i/density - origin, (i+1)/density - origin) on each axis.
 * Iteration order is x fastest, then y, then z.
 */
export class VoxelVolume {
  readonly size: Vec3;
  readonly density: number;
  readonly origin: Vec3;
  readonly physicalSize: Vec3;
  readonly occupiedCount: number;
  readonly #cells: Uint32Array;
  readonly #table: readonly MaterialIdentity[];
  constructor(
    size: Vec3,
    density: number,
    origin: Vec3,
    cellData: Uint32Array,
    table: readonly MaterialIdentity[],
  ) {
    this.size = Object.freeze([size[0], size[1], size[2]]) as unknown as Vec3;
    this.density = density;
    this.origin = Object.freeze([
      origin[0],
      origin[1],
      origin[2],
    ]) as unknown as Vec3;
    this.physicalSize = Object.freeze([
      size[0] / density,
      size[1] / density,
      size[2] / density,
    ]) as unknown as Vec3;
    this.#cells = cellData;
    this.#table = Object.freeze(table.map((m) => Object.freeze(m)));
    let n = 0;
    for (const c of cellData) if (c !== 0) n++;
    this.occupiedCount = n;
    Object.freeze(this);
  }

  inBounds(x: number, y: number, z: number): boolean {
    return (
      Number.isInteger(x) &&
      Number.isInteger(y) &&
      Number.isInteger(z) &&
      x >= 0 &&
      y >= 0 &&
      z >= 0 &&
      x < this.size[0] &&
      y < this.size[1] &&
      z < this.size[2]
    );
  }

  /** Material at a cell, or null for an empty or out-of-bounds cell. */
  get(x: number, y: number, z: number): MaterialIdentity | null {
    if (!this.inBounds(x, y, z)) return null;
    const slot = this.#cells[x + this.size[0] * (y + this.size[1] * z)] ?? 0;
    return slot === 0 ? null : (this.#table[slot - 1] ?? null);
  }

  isOccupied(x: number, y: number, z: number): boolean {
    return this.get(x, y, z) !== null;
  }

  /** All occupied cells in deterministic order. */
  cells(): VoxelCell[] {
    const out: VoxelCell[] = [];
    const [sx, sy] = this.size;
    for (let i = 0; i < this.#cells.length; i++) {
      const slot = this.#cells[i] ?? 0;
      if (slot === 0) continue;
      const material = this.#table[slot - 1];
      if (!material) continue;
      out.push({
        x: i % sx,
        y: Math.floor(i / sx) % sy,
        z: Math.floor(i / (sx * sy)),
        material,
      });
    }
    return out;
  }

  /** Occupied cell count per material id. */
  materialCounts(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const c of this.#cells) {
      if (c === 0) continue;
      const id = this.#table[c - 1]?.id;
      if (id !== undefined) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }

  /** Physical extent of one cell: [index/density - origin, (index+1)/density - origin). */
  cellBounds(x: number, y: number, z: number): { min: Vec3; max: Vec3 } {
    const d = this.density;
    const [ox, oy, oz] = this.origin;
    return {
      min: [x / d - ox, y / d - oy, z / d - oz],
      max: [(x + 1) / d - ox, (y + 1) / d - oy, (z + 1) / d - oz],
    };
  }

  /** Sorted `x,y,z=materialId` strings: convenient exact-set comparison. */
  cellKeys(): string[] {
    return this.cells()
      .map((c) => `${c.x},${c.y},${c.z}=${c.material.id}`)
      .sort();
  }
}
