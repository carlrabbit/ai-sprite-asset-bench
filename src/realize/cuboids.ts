// Deterministic exact covering of a concrete voxel volume by axis-aligned same-material boxes.
// Pure and host independent: it knows nothing about Blockbench.

import type { Vec3 } from "../domain/math";
import type { MaterialIdentity, VoxelVolume } from "../domain/model";

/** A box of cells with half-open integer bounds [lo, hi) and one material identity. */
export interface Cuboid {
  readonly lo: Vec3;
  readonly hi: Vec3;
  readonly material: MaterialIdentity;
}

/**
 * Greedy scan in stable order (x fastest, then y, then z): the first unvisited occupied cell
 * starts a box that grows along X, then along Y with full matching strips, then along Z with
 * full matching planes. Boxes only join cells of the same material identity (never by RGB), cover
 * every occupied cell exactly once and never overlap. This is an exact deterministic covering,
 * not a minimal one.
 */
export function decomposeCuboids(volume: VoxelVolume): Cuboid[] {
  const [sx, sy, sz] = volume.size;
  const slots = new Int32Array(sx * sy * sz).fill(-1);
  const table: MaterialIdentity[] = [];
  const slotOf = new Map<string, number>();
  for (const c of volume.cells()) {
    let s = slotOf.get(c.material.id);
    if (s === undefined) {
      s = table.length;
      table.push(c.material);
      slotOf.set(c.material.id, s);
    }
    slots[c.x + sx * (c.y + sy * c.z)] = s;
  }
  const at = (x: number, y: number, z: number): number =>
    slots[x + sx * (y + sy * z)] ?? -1;
  const visited = new Uint8Array(slots.length);
  const free = (x: number, y: number, z: number, s: number): boolean =>
    at(x, y, z) === s && visited[x + sx * (y + sy * z)] === 0;

  const out: Cuboid[] = [];
  for (let z = 0; z < sz; z++) {
    for (let y = 0; y < sy; y++) {
      for (let x = 0; x < sx; x++) {
        const s = at(x, y, z);
        if (s < 0 || visited[x + sx * (y + sy * z)] !== 0) continue;
        let x1 = x + 1;
        while (x1 < sx && free(x1, y, z, s)) x1++;
        let y1 = y + 1;
        for (; y1 < sy; y1++) {
          let full = true;
          for (let i = x; i < x1 && full; i++) full = free(i, y1, z, s);
          if (!full) break;
        }
        let z1 = z + 1;
        for (; z1 < sz; z1++) {
          let full = true;
          for (let j = y; j < y1 && full; j++)
            for (let i = x; i < x1 && full; i++) full = free(i, j, z1, s);
          if (!full) break;
        }
        for (let k = z; k < z1; k++)
          for (let j = y; j < y1; j++)
            for (let i = x; i < x1; i++) visited[i + sx * (j + sy * k)] = 1;
        out.push({
          lo: [x, y, z],
          hi: [x1, y1, z1],
          material: table[s] as MaterialIdentity,
        });
      }
    }
  }
  return out;
}

/** Physical bounds of a cuboid in the geometry frame: lo/density - origin, hi/density - origin. */
export function cuboidPhysical(
  box: Cuboid,
  volume: Pick<VoxelVolume, "density" | "origin">,
): { lo: Vec3; hi: Vec3 } {
  const d = volume.density;
  const [ox, oy, oz] = volume.origin;
  return {
    lo: [box.lo[0] / d - ox, box.lo[1] / d - oy, box.lo[2] / d - oz],
    hi: [box.hi[0] / d - ox, box.hi[1] / d - oy, box.hi[2] / d - oz],
  };
}
