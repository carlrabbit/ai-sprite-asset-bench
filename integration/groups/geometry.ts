/**
 * geometry: merged cuboids, one common physical scale, geometry origin, native texture/UV materials.
 * Expected values come from tests/fixtures/realization/README.md (voxel seed), not from the adapter.
 */
import { expect } from "bun:test";
import { bundleOf } from "../../src/author/bundle";
import {
  appearance,
  asset,
  layer,
  part,
  rig,
  rigContract,
} from "../../src/author/index";
import type { Bundle } from "../../src/domain";
import { voxelDefs } from "../../tests/fixtures/realization/seeds";
import { expectNear, type GroupContext, realizeOk } from "../context";
import { bb, type FrameJson } from "../probe";

/** The voxel seed plus a minimal rig/appearance/asset that places both geometries (inline contrast). */
function geometrySource(): Bundle {
  const seed = voxelDefs();
  const single = rigContract({
    key: "single",
    bones: [{ name: "root", parent: null }],
  });
  const singleRig = rig({
    key: "single_rig",
    contract: single,
    bones: [{ name: "root", position: [0, 0, 0] }],
  });
  const look = appearance({
    key: "geo_appearance",
    rig: singleRig,
    layers: [
      layer("body", 0, [
        part("solid_part", seed.solid, { attach: "root" }),
        part("mixed_part", seed.mixed, { attach: "root", position: [2, 0, 0] }),
      ]),
    ],
  });
  return bundleOf("geometry.ts", [
    ...Object.values(seed),
    asset({ key: "geo_asset", appearance: look }),
  ]);
}

const MIXED_ORIGIN = [0.25, 0.5, 0.75];
const MIXED_PART_POSITION = [2, 0, 0];
/** README: exact occupied coordinate/material pairs of `mixed`. */
const MIXED_CELLS = [
  "0,1,0=red",
  "0,0,0=red",
  "1,0,0=red",
  "0,0,1=red",
  "1,1,0=same_red",
  "1,1,1=blue",
].sort();

export async function geometry(ctx: GroupContext): Promise<void> {
  const { page } = ctx;

  await ctx.scenario(
    "geometry",
    "solid volume is one native cuboid with exact size and texture",
    async () => {
      await realizeOk(page, {
        bundle: geometrySource(),
        target: { kind: "asset", id: "geo_asset" },
      });
      const names = (await bb<string[]>(page, "cubes")).filter((n) =>
        n.includes(":solid_part#"),
      );
      expect(names).toHaveLength(1); // 27 cells, one box
      const [lo, hi] = [
        await bb<number[]>(page, "corner", names[0], "lo"),
        await bb<number[]>(page, "corner", names[0], "hi"),
      ];
      expectNear(lo, [0, 0, 0], 1e-6, "solid lo");
      expectNear(hi, [0.3, 0.3, 0.3], 1e-6, "solid hi"); // 3 cells of 10 cm
      const faces = await bb<
        Record<string, { texture: string; rgb: string; uv: number[] }>
      >(page, "faces", names[0]);
      expect(Object.keys(faces).sort()).toEqual([
        "down",
        "east",
        "north",
        "south",
        "up",
        "west",
      ]);
      for (const f of Object.values(faces)) {
        expect(f.texture).toBe("mat:geometry.ts#red");
        expect(f.rgb).toBe("#A04030"); // real texture pixel at the face UV centre, opaque
      }
    },
  );

  await ctx.scenario(
    "geometry",
    "mixed volume: exact cells, identities and shared textures",
    async () => {
      const r = await realizeOk(page, {
        bundle: geometrySource(),
        target: { kind: "asset", id: "geo_asset" },
      });
      // Rebuild the occupied cell set from the native cuboids' real world bounds and face textures.
      const cells: string[] = [];
      const cubes = (await bb<string[]>(page, "cubes")).filter((n) =>
        n.includes(":mixed_part#"),
      );
      for (const n of cubes) {
        const b = await bb<{ lo: number[]; hi: number[] }>(page, "bounds", n);
        const faces = await bb<Record<string, { texture: string }>>(
          page,
          "faces",
          n,
        );
        const materials = new Set(Object.values(faces).map((f) => f.texture));
        expect(materials.size).toBe(1); // one material per box
        const id = [...materials][0]?.replace("mat:geometry.ts#", "");
        const lo = b.lo.map((v, i) =>
          Math.round(
            (v -
              (MIXED_PART_POSITION[i] as number) +
              (MIXED_ORIGIN[i] as number)) *
              10,
          ),
        );
        const hi = b.hi.map((v, i) =>
          Math.round(
            (v -
              (MIXED_PART_POSITION[i] as number) +
              (MIXED_ORIGIN[i] as number)) *
              10,
          ),
        );
        for (let z = lo[2] as number; z < (hi[2] as number); z++)
          for (let y = lo[1] as number; y < (hi[1] as number); y++)
            for (let x = lo[0] as number; x < (hi[0] as number); x++)
              cells.push(`${x},${y},${z}=${id}`);
      }
      expect(cells.sort()).toEqual(MIXED_CELLS); // no lost, extra or overlapping cells
      expect(cubes.length).toBeLessThan(6 + 1); // merging may reduce but never exceeds the cell count

      // Materials: one small texture per identity, never per voxel; equal RGB keeps distinct identities.
      const tex = await bb<
        {
          name: string;
          width: number;
          height: number;
          uniform: boolean;
          rgb: string;
          alpha: number;
        }[]
      >(page, "textures");
      expect(tex.map((t) => t.name).sort()).toEqual([
        "mat:geometry.ts#blue",
        "mat:geometry.ts#red",
        "mat:geometry.ts#same_red",
      ]);
      const byName = Object.fromEntries(tex.map((t) => [t.name, t]));
      expect(byName["mat:geometry.ts#red"]?.rgb).toBe("#A04030");
      expect(byName["mat:geometry.ts#same_red"]?.rgb).toBe("#A04030");
      expect(byName["mat:geometry.ts#blue"]?.rgb).toBe("#3050A0");
      for (const t of tex) {
        expect(t.uniform).toBe(true);
        expect(t.alpha).toBe(255); // opaque
        expect(t.width).toBe(16);
        expect(t.height).toBe(16);
      }
      expect(r.summary.counts.textures).toBe(3);
    },
  );

  await ctx.scenario(
    "geometry",
    "origin and density: block and pin dimensions in the transform seed",
    async () => {
      const { transformSeed } = await import(
        "../../tests/fixtures/realization/seeds"
      );
      await realizeOk(page, {
        bundle: transformSeed(),
        target: { kind: "asset", id: "hinge_asset" },
      });
      // block: 2x1x1 half-metre cells, origin (0.25,0.5,0.75) -> local box (-0.25,-0.5,-0.75)..(0.75,0,-0.25);
      // the pin is 0.25 on every edge: one common scale, independent of the source grid.
      const plate = "hinge_asset/shell:plate#0";
      const pin = "hinge_asset/trim:base_pin#0";
      const pb = await bb<{ lo: number[]; hi: number[] }>(
        page,
        "bounds",
        plate,
      );
      const extent = pb.hi.map((v, i) => v - (pb.lo[i] as number));
      expect(extent.slice().sort()).toEqual([0.5, 0.5, 1].sort().map((v) => v)); // 1 x 0.5 x 0.5 in some orientation
      const bounds = await bb<{ lo: number[]; hi: number[] }>(
        page,
        "bounds",
        pin,
      );
      const pe = bounds.hi.map((v, i) => v - (bounds.lo[i] as number));
      expectNear(pe, [0.25, 0.25, 0.25], 1e-6, "pin extent");
      const frame = await bb<FrameJson>(page, "frame", pin);
      expectNear(
        frame.t,
        [1, 2, 3],
        1e-6,
        "pin cube origin is its part origin at the root pivot",
      );
    },
  );
}
