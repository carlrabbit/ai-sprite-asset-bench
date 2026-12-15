import { describe, expect, test } from "bun:test";
import {
  enclosure,
  firstOverlap,
  frame,
  shelving,
  slab,
  wall,
} from "../../../src/authoring/ops/construct";
import { boxVolume, containsPoint } from "../../../src/authoring/spatial";
import type { ComponentGeometry } from "../../../src/authoring/types";

const vol = (g: ComponentGeometry): number =>
  g.pieces.reduce((s, p) => s + boxVolume(p.box), 0);
const occupied = (g: ComponentGeometry, p: [number, number, number]): boolean =>
  g.pieces.some((q) => containsPoint(q.box, p));
const C = "#B0A090";

describe("P2 wall", () => {
  const w = wall({
    width_cm: 400,
    height_cm: 300,
    thickness_cm: 100,
    material: C,
    openings: [{ id: "win", min_cm: [100, 100], size_cm: [100, 100] }],
  });
  test("exact occupancy: 11,000,000 cm3 and the opening is empty", () => {
    expect(vol(w)).toBe(11_000_000);
    expect(w.properties?.volume_cm3).toBe(11_000_000);
    expect(occupied(w, [150, 150, 50])).toBe(false);
    expect(occupied(w, [99, 150, 50])).toBe(true);
    expect(occupied(w, [200, 150, 50])).toBe(true);
    expect(firstOverlap(w.pieces)).toBeNull();
  });
  test("opening region equals the source interval, no geometry in the hole", () => {
    const r = w.regions.find((x) => x.id === "opening_win");
    expect(r?.frame.t).toEqual([100, 100, 0]);
    expect(r?.size).toEqual([100, 100, 100]);
    expect(w.pieces.length).toBeLessThan(9); // merged tiles, not one per lattice cell
  });
  test("overlapping, out-of-bounds and invalid openings are rejected, not rounded", () => {
    const base = {
      width_cm: 400,
      height_cm: 300,
      thickness_cm: 100,
      material: C,
    };
    expect(() =>
      wall({
        ...base,
        openings: [
          { id: "a", min_cm: [0, 0], size_cm: [100, 100] },
          { id: "b", min_cm: [50, 50], size_cm: [100, 100] },
        ],
      }),
    ).toThrow(/overlap/);
    expect(() =>
      wall({
        ...base,
        openings: [{ id: "a", min_cm: [350, 0], size_cm: [100, 100] }],
      }),
    ).toThrow(/outside/);
    expect(() =>
      wall({
        ...base,
        openings: [{ id: "a", min_cm: [-1, 0], size_cm: [10, 10] }],
      }),
    ).toThrow(/outside/);
  });
});

describe("P2 frame, shelf, enclosure", () => {
  test("frame 100x100x10, border 10: aperture 80x80, solid 36,000 cm3, no overlap", () => {
    const f = frame({
      width_cm: 100,
      height_cm: 100,
      depth_cm: 10,
      border_cm: 10,
      material: C,
    });
    expect(vol(f)).toBe(36_000);
    expect(f.regions[0]?.size).toEqual([80, 80, 10]);
    expect(firstOverlap(f.pieces)).toBeNull();
    expect(() =>
      frame({
        width_cm: 20,
        height_cm: 100,
        depth_cm: 10,
        border_cm: 10,
        material: C,
      }),
    ).toThrow(/no aperture/);
  });
  test("shelf 120x40x160: board bottoms, compartments and support planes", () => {
    const s = shelving({
      width_cm: 120,
      depth_cm: 40,
      height_cm: 160,
      side_cm: 2,
      back_cm: 2,
      board_cm: 4,
      tiers: 3,
      material: C,
    });
    const boards = s.pieces
      .filter((p) => p.key.startsWith("board_"))
      .map((p) => p.box.min[1]);
    expect(boards).toEqual([0, 52, 104, 156]);
    const comps = s.regions.filter((r) => r.kind === "box");
    expect(comps.length).toBe(3);
    // frame: U=+X, V=-Z, W=+Y => AABB min = [2, y0, 2], size reported in (U,V,W)
    expect(comps.map((c) => c.frame.t[1])).toEqual([4, 56, 108]);
    expect(comps[0]?.size).toEqual([116, 38, 48]);
    expect(comps[0]?.frame.t).toEqual([2, 4, 40]);
    expect(firstOverlap(s.pieces)).toBeNull();
    expect(s.properties?.shelf_count).toBe(3);
  });
  test("uneven clear height gives the extra centimeters to the earliest compartments", () => {
    const s = shelving({
      width_cm: 60,
      depth_cm: 30,
      height_cm: 100,
      side_cm: 2,
      board_cm: 2,
      tiers: 3,
      material: C,
    });
    // clear = 100 - 4*2 = 92 -> 30,31?? 92/3 = 30 r2 -> [31,31,30]
    const heights = s.regions
      .filter((r) => r.kind === "box")
      .map((r) => r.size[2]);
    expect(heights).toEqual([31, 31, 30]);
    expect(() =>
      shelving({
        width_cm: 60,
        depth_cm: 30,
        height_cm: 10,
        side_cm: 2,
        board_cm: 4,
        tiers: 3,
        material: C,
      }),
    ).toThrow(/clear height/);
  });
  test("enclosure 30x40x50 t=2: inner 26x36x46 and 16,944 cm3 of disjoint panels", () => {
    const e = enclosure({
      width_cm: 30,
      height_cm: 40,
      depth_cm: 50,
      thickness_cm: 2,
      material: C,
    });
    expect(e.regions[0]?.size).toEqual([26, 36, 46]);
    expect(vol(e)).toBe(16_944);
    expect(firstOverlap(e.pieces)).toBeNull();
    const open = enclosure({
      width_cm: 30,
      height_cm: 40,
      depth_cm: 50,
      thickness_cm: 2,
      material: C,
      open_faces: ["front"],
    });
    expect(open.regions[0]?.size).toEqual([26, 36, 48]);
    expect(() =>
      enclosure({
        width_cm: 4,
        height_cm: 40,
        depth_cm: 50,
        thickness_cm: 2,
        material: C,
      }),
    ).toThrow(/no inner space/);
  });
  test("slab with a designated top support face", () => {
    const s = slab({ size_cm: [100, 10, 20], material: C, support_top: true });
    expect(s.regions[0]?.size).toEqual([100, 20, 0]);
    expect(vol(s)).toBe(20_000);
  });
});
