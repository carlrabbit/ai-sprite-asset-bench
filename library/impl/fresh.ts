import { frameOf, type V3 } from "../../src/authoring/spatial";
import type {
  ComponentGeometry,
  Piece,
  RegionSpec,
} from "../../src/authoring/types";

const steel = "#414B49",
  green = "#315C46",
  pale = "#C8CDC3",
  rail = "#E0DFD4",
  glass = "#719496",
  dark = "#303C39",
  silver = "#89948D",
  wood = "#B29A73";
class Geometry {
  pieces: Piece[] = [];
  regions: RegionSpec[] = [];
  box(
    x: number,
    y: number,
    z: number,
    X: number,
    Y: number,
    Z: number,
    material: string,
  ) {
    if (X <= x || Y <= y || Z <= z) throw new Error("Invalid FRESH model box");
    this.pieces.push({
      key: "part_" + this.pieces.length,
      box: { min: [x, y, z], max: [X, Y, Z] },
      material,
    });
  }
  frame(id: string, role: string, p: V3 = [0, 0, 0], q: V3 = [0, 0, 0]) {
    this.regions.push({
      id,
      role,
      kind: "frame",
      frame: frameOf(p, q),
      size: [0, 0, 0],
    });
  }
  area(
    id: string,
    role: string,
    p: V3,
    size: V3,
    q: V3 = [3, 0, 0],
    face = false,
  ) {
    this.regions.push({
      id,
      role,
      kind: face ? "face" : "box",
      frame: frameOf(p, q),
      size,
      support: true,
    });
  }
  opening(p: V3, size: V3) {
    this.regions.push({
      id: "clear_opening",
      role: "door_opening",
      kind: "box",
      frame: frameOf(p, [0, 0, 0]),
      size,
    });
  }
  done(mount = false): ComponentGeometry {
    if (mount) this.frame("mount", "mounting_frame");
    return {
      pieces: this.pieces.map((p, i) => ({ ...p, key: "part_" + i })),
      regions: this.regions,
    };
  }
}
export function commercialGlazed(
  p: Record<string, unknown>,
): ComponentGeometry {
  const g = new Geometry(),
    w = Number(p.width_cm),
    h = Number(p.height_cm),
    d = Number(p.depth_cm);
  const f = String(p.frame_material ?? steel),
    v = String(p.glass_material ?? glass),
    n = Number(p.bays);
  const b = g.box.bind(g);
  b(0, 0, 0, w, 5, d, f);
  b(0, h - 5, 0, w, h, d, f);
  b(0, 5, 0, 5, h - 5, d, f);
  b(w - 5, 5, 0, w, h - 5, d, f);
  let left = 5;
  for (let i = 1; i <= n; i++) {
    const right = i === n ? w - 5 : Math.floor((w * i) / n) - 2;
    const pane = Math.floor(d / 2);
    if (p.transom) {
      if (h > 40) b(left, 5, pane, right, h - 35, pane + 2, v);
      b(left, h - 35, 0, right, h - 30, d, f);
      b(left, h - 30, pane, right, h - 5, pane + 2, v);
    } else {
      b(left, 5, pane, right, h - 5, pane + 2, v);
    }
    if (i < n) {
      b(right, 5, 0, right + 5, h - 5, d, f);
      left = right + 5;
    }
  }
  return g.done(true);
}
export function louveredGrille(p: Record<string, unknown>): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g),
    w = Number(p.width_cm),
    h = Number(p.height_cm),
    d = Number(p.depth_cm),
    f = String(p.frame_material ?? silver);
  b(0, 0, 0, w, h, 2, dark);
  b(0, 0, 2, w, 4, d, f);
  b(0, h - 4, 2, w, h, d, f);
  b(0, 4, 2, 4, h - 4, d, f);
  b(w - 4, 4, 2, w, h - 4, d, f);
  for (let y = 5; y < h - 5; y += 6)
    b(4, y, 2, w - 4, Math.min(y + 3, h - 4), d - 2, f);
  return g.done(true);
}
export function telescopicEntrance(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(0, 0, 0, 10, 230, 20, steel);
  b(190, 0, 0, 200, 230, 20, steel);
  b(-70, 230, 0, 270, 250, 30, steel);
  for (const x of [-70, 220]) {
    b(x, 0, 20, x + 50, 230, 23, steel);
    b(x + 3, 5, 23, x + 47, 225, 28, glass);
    b(x + 23, 5, 28, x + 26, 225, 30, steel);
  }
  g.opening([10, 0, 0], [180, 230, 20]);
  return g.done(true);
}
export function rollupService(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(0, 0, 0, 10, 230, 20, steel);
  b(130, 0, 0, 140, 230, 20, steel);
  b(0, 230, 0, 140, 240, 40, silver);
  b(0, 240, 20, 140, 260, 40, silver);

  // Raised cassette trim is flush with the specified front plane.

  b(10, 232, 39, 130, 235, 40, steel);
  g.opening([10, 0, 0], [120, 230, 20]);
  return g.done(true);
}
export function interiorPortal(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(0, 0, 0, 5, 220, 10, steel);
  b(105, 0, 0, 110, 220, 10, steel);
  b(-110, 220, -10, 110, 230, 10, steel);
  b(-110, 0, -10, 0, 220, -3, "#69796C");
  b(-15, 90, -3, -10, 125, 0, steel);
  g.opening([5, 0, 0], [100, 220, 10]);
  return g.done(true);
}
export function roofSkylight(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(0, 0, 0, 180, 10, 10, steel);
  b(0, 0, 210, 180, 10, 220, steel);
  b(0, 0, 10, 10, 10, 210, steel);
  b(170, 0, 10, 180, 10, 210, steel);
  b(0, 10, 0, 180, 20, 10, steel);
  b(0, 10, 210, 180, 20, 220, steel);
  b(0, 10, 10, 10, 20, 210, steel);
  b(170, 10, 10, 180, 20, 210, steel);
  for (let z = 10; z < 210; z += 50) {
    b(10, 20, z, 170, 32, z + 46, glass);
    b(10, 20, z + 46, 170, 35, z + 50, steel);
  }
  return g.done(true);
}
export function condenser(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(5, 0, 5, 20, 10, 85, steel);
  b(120, 0, 5, 135, 10, 85, steel);
  b(0, 10, 0, 140, 80, 86, silver);
  b(0, 10, 86, 140, 16, 90, silver);
  b(0, 74, 86, 140, 80, 90, silver);
  b(0, 16, 86, 5, 74, 90, silver);
  b(135, 16, 86, 140, 74, 90, silver);
  b(5, 16, 86, 111, 74, 88, dark);
  b(111, 16, 86, 135, 74, 90, steel);
  for (let y = 20; y < 70; y += 7) b(8, y, 88, 108, y + 2, 90, silver);

  b(0, 80, 0, 140, 85, 90, steel);
  for (const x of [12, 75]) {
    b(x + 6, 85, 12, x + 47, 88, 78, dark);
    b(x, 85, 20, x + 6, 88, 70, dark);
    b(x + 47, 85, 20, x + 53, 88, 70, dark);
    for (let z = 22; z < 70; z += 12)
      b(x + 6, 88, z, x + 47, 90, z + 2, silver);
  }
  g.frame(
    "electrical_connector",
    "electrical_connector",
    [120, 35, 0],
    [0, 2, 0],
  );
  return g.done(true);
}
export function roofVent(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(0, 0, 0, 60, 8, 60, silver);
  b(12, 8, 12, 48, 48, 48, silver);
  b(6, 48, 6, 54, 60, 54, dark);
  b(0, 60, 0, 60, 70, 60, silver);
  return g.done(true);
}
export function downpipe(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(5, 15, 0, 15, 330, 10, steel);
  b(5, 0, 5, 15, 15, 20, steel);
  for (const y of [45, 150, 260]) b(2, y, 0, 18, y + 4, 12, silver);
  return g.done(true);
}
export function ceilingLight(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(0, 4, 0, 120, 12, 20, steel);
  b(4, 0, 3, 116, 4, 17, "#E7E3C9");
  return g.done(true);
}
export function wallLight(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(8, 3, 0, 22, 22, 8, steel);
  b(0, 5, 7, 30, 25, 20, steel);
  b(3, 3, 9, 27, 5, 19, "#E7E3C9");
  return g.done(true);
}

export function gondola(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(0, 0, 0, 90, 12, 110, green);
  b(3, 12, 50, 87, 160, 60, pale);
  b(0, 12, 48, 3, 160, 62, steel);
  b(87, 12, 48, 90, 160, 62, steel);
  const ys = [12, 52, 92, 132],
    hs = [38, 38, 38, 28];
  for (let i = 0; i < 4; i++) {
    const y = ys[i]!;
    if (i > 0) {
      b(3, y - 2, 0, 87, y, 50, pale);
      b(3, y - 2, 60, 87, y, 110, pale);
    }
    for (const rear of [false, true]) {
      const side = rear ? "rear" : "front",
        pos: V3 = rear ? [87, y, 0] : [3, y, 110],
        rot: V3 = rear ? [3, 2, 0] : [3, 0, 0];
      g.area(side + "_" + i, "storage_volume", pos, [84, 48, hs[i]!], rot);
      g.area(
        side + "_support_" + i,
        "shelf_support",
        pos,
        [84, 48, 0],
        rot,
        true,
      );
      if (i > 0) b(3, y - 2, rear ? 0 : 108, 87, y, rear ? 2 : 110, rail);
    }
  }
  return g.done();
}
export function chiller(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(0, 0, 0, 180, 22, 80, green);
  b(0, 22, 0, 8, 195, 80, "#D9DED5");
  b(172, 22, 0, 180, 195, 80, "#D9DED5");
  b(8, 22, 0, 172, 195, 15, "#53605A");
  b(0, 195, 0, 180, 210, 80, green);
  const ys = [22, 68, 111, 154],
    hs = [43, 40, 40, 41];
  for (let i = 0; i < 4; i++) {
    const y = ys[i]!;
    if (i > 0) {
      b(8, y - 3, 15, 172, y, 80, pale);
      b(8, y - 3, 78, 172, y, 80, rail);
    }
    g.area("tier_" + i, "display_volume", [8, y, 75], [164, 60, hs[i]!]);
    g.area(
      "tier_support_" + i,
      "shelf_support",
      [8, y, 75],
      [164, 60, 0],
      [3, 0, 0],
      true,
    );
  }
  for (let y = 5; y < 18; y += 5) b(10, y, 79, 130, y + 2, 80, dark);
  return g.done();
}
export function freezer(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g),
    white = "#D9DED5",
    inner = "#82979A";
  b(0, 0, 0, 180, 12, 80, green);
  b(0, 12, 0, 180, 60, 80, inner);
  b(0, 60, 0, 8, 100, 80, white);
  b(172, 60, 0, 180, 100, 80, white);
  b(8, 60, 0, 172, 100, 8, white);
  b(8, 60, 72, 172, 100, 80, white);
  b(86, 60, 8, 94, 100, 72, white);
  b(145, 35, 79, 166, 45, 80, steel);
  for (const [i, x] of [8, 94].entries()) {
    g.area("bin_" + i, "containment_volume", [x, 60, 72], [78, 64, 40]);
  }
  return g.done();
}
export function produceStand(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  for (const x of [0, 125])
    for (const z of [0, 75]) b(x, 0, z, x + 5, z === 0 ? 90 : 65, z + 5, steel);
  b(5, 12, 5, 125, 17, 75, wood);
  b(5, 60, 40, 125, 65, 80, wood);
  b(5, 85, 0, 125, 90, 40, wood);
  for (const [z, y] of [
    [40, 65],
    [0, 90],
  ] as const) {
    b(0, y, z, 5, y + 20, z + 40, wood);
    b(125, y, z, 130, y + 20, z + 40, wood);
    b(5, y, z, 125, y + 20, z + 2, wood);
    b(5, y, z + 39, 125, y + 3, z + 40, wood);
    b(63, y, z + 2, 67, y + 20, z + 39, wood);
  }
  for (const [tier, y, z] of [
    ["front", 65, 77],
    ["rear", 90, 39],
  ] as const) {
    for (const [side, x] of [
      ["left", 5],
      ["right", 67],
    ] as const) {
      const id = tier + "_" + side;
      g.area(id, "display_volume", [x, y, z], [58, 35, 20]);
      g.area(
        id + "_support",
        "shelf_support",
        [x, y, z],
        [58, 35, 0],
        [3, 0, 0],
        true,
      );
    }
  }
  return g.done();
}
export function checkout(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(5, 0, 5, 175, 10, 45, steel);
  b(0, 10, 0, 180, 90, 50, "#D0CCBF");
  b(0, 20, 49, 180, 28, 50, green);
  b(0, 90, 0, 180, 95, 50, steel);
  b(108, 95, 5, 150, 99, 44, silver);
  b(153, 95, 7, 175, 100, 42, steel);
  b(157, 100, 12, 170, 113, 22, steel);
  b(150, 113, 10, 175, 125, 24, dark);
  g.area("bagging_volume", "placement_volume", [5, 95, 45], [95, 40, 25]);
  g.area(
    "bagging_support",
    "tabletop_support",
    [5, 95, 45],
    [95, 40, 0],
    [3, 0, 0],
    true,
  );
  return g.done();
}
export function bench(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  for (const x of [10, 140]) {
    b(x, 0, 5, x + 10, 40, 50, steel);
    b(x, 40, 0, x + 10, 85, 6, steel);
  }
  for (let z = 8; z < 50; z += 11) b(0, 40, z, 160, 45, z + 8, wood);
  for (const y of [55, 70]) b(0, y, 0, 160, y + 10, 5, wood);
  g.area(
    "seating_volume",
    "placement_volume",
    [10, 45, 10],
    [140, 40, 35],
    [0, 0, 0],
  );
  return g.done();
}
export function planter(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(0, 0, 0, 80, 5, 50, "#8D8D80");
  b(0, 5, 0, 5, 55, 50, "#8D8D80");
  b(75, 5, 0, 80, 55, 50, "#8D8D80");
  b(5, 5, 0, 75, 55, 5, "#8D8D80");
  b(5, 5, 45, 75, 55, 50, "#8D8D80");
  b(5, 5, 5, 75, 45, 45, "#665540");
  g.area("soil", "growing_volume", [5, 45, 45], [70, 40, 65]);
  return g.done();
}
export function shrub(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(12, 0, 12, 18, 24, 18, "#665540");
  b(5, 15, 5, 25, 38, 25, "#557047");
  b(0, 22, 8, 10, 38, 22, "#3F593A");
  b(19, 26, 0, 30, 42, 16, "#78935B");
  b(8, 38, 5, 22, 50, 23, "#557047");
  b(12, 49, 10, 21, 55, 20, "#78935B");
  b(3, 35, 19, 14, 44, 30, "#78935B");
  return g.done();
}
export function wasteBin(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  b(3, 0, 3, 47, 8, 47, steel);
  b(0, 8, 0, 50, 70, 50, green);
  b(0, 70, 0, 5, 87, 50, green);
  b(45, 70, 0, 50, 87, 50, green);
  b(5, 70, 0, 45, 87, 6, dark);
  b(5, 70, 44, 45, 74, 50, steel);
  b(0, 87, 0, 50, 95, 50, steel);
  return g.done();
}
export function pallet(): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g);
  for (const z of [0, 34, 68]) {
    b(0, 0, z, 120, 3, z + 12, wood);
    for (const x of [0, 50, 100]) b(x, 3, z, x + 20, 11, z + 12, wood);
  }
  for (let x = 0; x < 120; x += 24) b(x, 11, 0, x + 20, 15, 80, wood);
  g.area("cargo", "storage_volume", [0, 15, 80], [120, 80, 60]);
  g.area("top", "support_face", [0, 15, 80], [120, 80, 0], [3, 0, 0], true);
  return g.done();
}

function goods(kind: string, p: Record<string, unknown>): ComponentGeometry {
  const g = new Geometry(),
    b = g.box.bind(g),
    c = String(p.body_color),
    a = String(p.accent_color);
  // Three overlapping bands form a chamfered footprint without a dense voxel volume.
  const round = (
    w: number,
    y: number,
    Y: number,
    d: number,
    inset: number,
    col: string,
  ) => {
    b(inset, y, 0, w - inset, Y, d, col);
    b(0, y, inset, inset, Y, d - inset, col);
    b(w - inset, y, inset, w, Y, d - inset, col);
  };
  switch (kind) {
    case "can":
      round(9, 0, 1, 9, 2, silver);
      round(9, 1, 11, 9, 2, c);
      round(9, 11, 12, 9, 2, silver);
      break;
    case "condiment_jar":
      round(10, 0, 2, 10, 2, c);
      round(10, 2, 11, 10, 2, c);
      round(10, 11, 15, 10, 2, a);

      break;
    case "drink_bottle":
      round(8, 0, 2, 8, 2, c);
      round(8, 2, 17, 8, 2, c);
      round(8, 17, 20, 8, 2, c);
      b(2, 20, 2, 6, 24, 6, c);
      b(2, 24, 2, 6, 27, 6, a);
      break;
    case "yogurt_cup":
      round(9, 0, 3, 9, 3, c);
      round(9, 3, 8, 9, 2, c);
      round(9, 8, 9, 9, 1, a);
      break;
    case "apple":
      round(9, 0, 2, 9, 2, c);
      round(9, 2, 6, 9, 1, c);
      b(2, 6, 2, 7, 8, 7, c);
      b(4, 8, 4, 5, 10, 5, "#65513A");
      b(5, 8, 3, 8, 9, 5, a);
      break;
    case "orange":
      round(10, 0, 2, 10, 3, c);
      round(10, 2, 7, 10, 1, c);
      b(2, 7, 2, 8, 9, 8, c);
      b(4, 9, 4, 6, 10, 6, a);
      break;
    case "pepper":
      round(10, 0, 3, 10, 3, c);
      round(10, 3, 8, 10, 1, c);
      for (const x of [1, 4, 7]) b(x, 8, 2, x + 2, 10, 8, c);
      b(4, 9, 4, 6, 13, 6, "#557047");
      break;
    case "cabbage":
      round(17, 0, 3, 17, 5, c);
      round(17, 3, 10, 17, 2, c);
      b(3, 10, 3, 14, 13, 14, c);
      b(6, 13, 6, 11, 15, 11, a);
      b(0, 5, 4, 2, 9, 12, a);
      b(4, 5, 0, 11, 9, 2, a);
      break;
    case "dry_pouch":
      b(1, 0, 1, 14, 3, 9, c);
      b(0, 3, 0, 15, 16, 10, c);
      b(1, 16, 1, 14, 20, 9, c);
      b(1, 20, 3, 14, 22, 7, a);

      break;
    case "snack_bag":
      b(1, 0, 2, 15, 3, 6, a);
      b(0, 3, 0, 16, 18, 8, c);
      b(1, 18, 1, 15, 21, 7, c);
      b(1, 21, 2, 15, 24, 6, a);
      break;
    case "detergent_bottle":
      b(0, 0, 0, 14, 17, 10, c);
      b(0, 17, 1, 9, 23, 9, c);
      b(2, 23, 2, 7, 27, 8, c);
      b(2, 27, 2, 7, 30, 8, a);
      b(9, 17, 2, 14, 20, 8, c);
      b(11, 20, 2, 14, 24, 8, c);
      b(7, 23, 2, 14, 25, 8, c);
      break;
    case "dairy_carton":
      b(0, 0, 0, 10, 19, 10, c);
      b(1, 19, 0, 9, 22, 10, c);
      b(3, 22, 0, 7, 24, 10, a);
      break;
    case "juice_carton":
      b(0, 0, 0, 10, 19, 10, c);
      b(0, 19, 1, 10, 21, 9, c);
      b(2, 21, 2, 6, 23, 6, a);
      break;
    case "shipping_carton":
      b(0, 0, 0, 30, 24, 24, c);
      break;
    case "frozen_box":
      b(0, 0, 0, 20, 6, 16, c);
      break;
    case "tissue_pack":
      b(1, 0, 0, 21, 13, 16, c);
      b(0, 2, 2, 1, 11, 14, c);
      b(21, 2, 2, 22, 11, 14, c);
      break;
    case "dry_carton":
      b(0, 0, 0, 18, 28, 8, c);
      break;
    default:
      throw new Error("Unknown FRESH merchandise " + kind);
  }
  // Flat label panels are physical subdivisions of the front face, inset into its surface.
  // Place them on the front plane by cutting the corresponding body piece.
  const labels: Record<string, [number, number, number, number, number]> = {
    can: [2, 4, 7, 8, 9],
    condiment_jar: [2, 4, 8, 9, 10],
    drink_bottle: [2, 6, 6, 13, 8],
    yogurt_cup: [2, 3, 7, 7, 9],
    dry_pouch: [2, 6, 13, 13, 10],
    snack_bag: [2, 6, 14, 15, 8],
    detergent_bottle: [2, 4, 11, 13, 10],
    dairy_carton: [1, 5, 9, 15, 10],
    juice_carton: [1, 4, 9, 14, 10],
    dry_carton: [2, 6, 16, 19, 8],
    tissue_pack: [3, 3, 19, 10, 16],
  };
  const label = labels[kind];
  if (label) {
    const [x, y, X, Y, z] = label;
    const idx = g.pieces.findIndex(
      (q) =>
        q.box.min[0] <= x &&
        q.box.max[0] >= X &&
        q.box.min[1] <= y &&
        q.box.max[1] >= Y &&
        q.box.max[2] === z,
    );
    if (idx >= 0) {
      const old = g.pieces.splice(idx, 1)[0]!;
      const { min: m, max: M } = old.box,
        col = old.material;
      const add = (
        l: number,
        t: number,
        k: number,
        r: number,
        u: number,
        v: number,
        mat: string,
      ) => {
        if (r > l && u > t && v > k) b(l, t, k, r, u, v, mat);
      };
      add(m[0], m[1], m[2], x, M[1], M[2], col);
      add(X, m[1], m[2], M[0], M[1], M[2], col);
      add(x, m[1], m[2], X, y, M[2], col);
      add(x, Y, m[2], X, M[1], M[2], col);
      add(x, y, m[2], X, Y, z - 1, col);
      add(x, y, z - 1, X, Y, z, a);
    }
  }
  if (kind === "frozen_box" || kind === "shipping_carton") {
    const q = g.pieces.pop()!,
      { max: M } = q.box,
      y = M[1];
    b(0, 0, 0, M[0], y - 1, M[2], c);
    b(0, y - 1, 0, M[0], y, M[2], c);
    if (kind === "shipping_carton") {
      // Tape is a top-face subdivision.
      g.pieces.pop();
      b(0, y - 1, 0, 12, y, M[2], c);
      b(12, y - 1, 0, 18, y, M[2], a);
      b(18, y - 1, 0, 30, y, M[2], c);
    } else {
      g.pieces.pop();
      b(0, y - 1, 0, 3, y, M[2], c);
      b(3, y - 1, 2, 17, y, 14, a);
      b(3, y - 1, 0, 17, y, 2, c);
      b(3, y - 1, 14, 17, y, M[2], c);
      b(17, y - 1, 0, 20, y, M[2], c);
    }
  }
  return g.done();
}
export function goods_apple(p: Record<string, unknown>): ComponentGeometry {
  return goods("apple", p);
}
export function goods_cabbage(p: Record<string, unknown>): ComponentGeometry {
  return goods("cabbage", p);
}
export function goods_can(p: Record<string, unknown>): ComponentGeometry {
  return goods("can", p);
}
export function goods_condiment_jar(
  p: Record<string, unknown>,
): ComponentGeometry {
  return goods("condiment_jar", p);
}
export function goods_dairy_carton(
  p: Record<string, unknown>,
): ComponentGeometry {
  return goods("dairy_carton", p);
}
export function goods_detergent_bottle(
  p: Record<string, unknown>,
): ComponentGeometry {
  return goods("detergent_bottle", p);
}
export function goods_drink_bottle(
  p: Record<string, unknown>,
): ComponentGeometry {
  return goods("drink_bottle", p);
}
export function goods_dry_carton(
  p: Record<string, unknown>,
): ComponentGeometry {
  return goods("dry_carton", p);
}
export function goods_dry_pouch(p: Record<string, unknown>): ComponentGeometry {
  return goods("dry_pouch", p);
}
export function goods_frozen_box(
  p: Record<string, unknown>,
): ComponentGeometry {
  return goods("frozen_box", p);
}
export function goods_juice_carton(
  p: Record<string, unknown>,
): ComponentGeometry {
  return goods("juice_carton", p);
}
export function goods_orange(p: Record<string, unknown>): ComponentGeometry {
  return goods("orange", p);
}
export function goods_pepper(p: Record<string, unknown>): ComponentGeometry {
  return goods("pepper", p);
}
export function goods_shipping_carton(
  p: Record<string, unknown>,
): ComponentGeometry {
  return goods("shipping_carton", p);
}
export function goods_snack_bag(p: Record<string, unknown>): ComponentGeometry {
  return goods("snack_bag", p);
}
export function goods_tissue_pack(
  p: Record<string, unknown>,
): ComponentGeometry {
  return goods("tissue_pack", p);
}
export function goods_yogurt_cup(
  p: Record<string, unknown>,
): ComponentGeometry {
  return goods("yogurt_cup", p);
}
