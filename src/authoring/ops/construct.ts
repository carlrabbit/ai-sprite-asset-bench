// Initial general physical constructions. Each returns disjoint rectangular solids in the
// component-local frame plus authored regions derived from the same parameters. No resizing,
// no rounding: invalid dimensions are rejected.

import {
  type Box,
  boxOf,
  type Frame,
  frameOf,
  IDENTITY_FRAME,
  overlaps,
  requireInt,
  requireVec,
  type V3,
} from "../spatial";
import {
  AuthoringError,
  type CellCm,
  type ComponentGeometry,
  type Piece,
  type RegionSpec,
} from "../types";

const pos = (v: unknown, what: string): number => {
  const n = requireInt(v, what);
  if (n <= 0)
    throw new AuthoringError(
      "construct.not-positive",
      `${what} must be a positive number of centimeters; got ${n}`,
    );
  return n;
};
const nonNeg = (v: unknown, what: string): number => {
  const n = requireInt(v, what);
  if (n < 0)
    throw new AuthoringError(
      "construct.negative",
      `${what} must not be negative; got ${n}`,
    );
  return n;
};
const dims = (v: unknown, what: string): V3 => {
  const d = requireVec(v, what);
  d.forEach((x, i) => {
    pos(x, `${what}[${i}]`);
  });
  return d;
};
function cell(v: unknown): CellCm | undefined {
  if (v === undefined || v === null) return undefined;
  if (v === 1 || v === 10 || v === 100) return v;
  throw new AuthoringError(
    "construct.bad-cell",
    `cell_cm must be 100, 10 or 1; got ${JSON.stringify(v)}`,
  );
}
const mat = (v: unknown): string => {
  if (typeof v !== "string" || v.length === 0)
    throw new AuthoringError(
      "construct.bad-material",
      "material must be a #RRGGBB color or a material reference id",
    );
  return v;
};
const piece = (
  key: string,
  min: V3,
  size: V3,
  material: string,
  cellCm?: CellCm,
): Piece => ({
  key,
  box: boxOf(min, size),
  material,
  ...(cellCm ? { cellCm } : {}),
});

/** Planar frame whose local Z (outward normal) points +Y: U = +X, V = -Z. */
export const UP_FACE_ROTATION: V3 = [-90, 0, 0];
const boxRegion = (
  id: string,
  role: string,
  min: V3,
  size: V3,
): RegionSpec => ({
  id,
  kind: "box",
  role,
  frame: { r: IDENTITY_FRAME.r, t: min },
  size,
});

/** Rectangular solid / slab. Optionally designates its top face as a support face. */
export function slab(p: Record<string, unknown>): ComponentGeometry {
  const size = dims(p.size_cm, "size_cm");
  const material = mat(p.material);
  const pieces = [piece("body", [0, 0, 0], size, material, cell(p.cell_cm))];
  const regions: RegionSpec[] = [];
  if (p.support_top === true)
    regions.push({
      id: "top",
      kind: "face",
      role:
        typeof p.support_role === "string" ? p.support_role : "support_face",
      frame: frameOf([0, size[1], size[2]], UP_FACE_ROTATION),
      size: [size[0], size[2], 0],
      support: true,
    });
  return {
    pieces,
    regions,
    properties: { volume_cm3: size[0] * size[1] * size[2] },
  };
}

interface Opening {
  readonly id: string;
  readonly min: readonly [number, number];
  readonly size: readonly [number, number];
  readonly role: string;
}
function openings(raw: unknown, W: number, H: number): Opening[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw))
    throw new AuthoringError("wall.bad-openings", "openings must be a list");
  const out: Opening[] = raw.map((o, i) => {
    const r = o as Record<string, unknown>;
    const id = r.id;
    if (typeof id !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(id))
      throw new AuthoringError(
        "wall.bad-opening-id",
        `openings[${i}].id must be an identifier`,
      );
    const mn = requireVec(
      [...((r.min_cm as number[]) ?? []), 0],
      `openings[${i}].min_cm`,
    );
    const sz = requireVec(
      [...((r.size_cm as number[]) ?? []), 1],
      `openings[${i}].size_cm`,
    );
    pos(sz[0], `openings[${i}].size_cm[0]`);
    pos(sz[1], `openings[${i}].size_cm[1]`);
    return {
      id,
      min: [mn[0], mn[1]],
      size: [sz[0], sz[1]],
      role: typeof r.role === "string" ? r.role : "opening_volume",
    };
  });
  const ids = new Set<string>();
  out.forEach((o, i) => {
    if (ids.has(o.id))
      throw new AuthoringError(
        "wall.duplicate-opening",
        `opening id '${o.id}' is used twice`,
      );
    ids.add(o.id);
    if (
      o.min[0] < 0 ||
      o.min[1] < 0 ||
      o.min[0] + o.size[0] > W ||
      o.min[1] + o.size[1] > H
    )
      throw new AuthoringError(
        "wall.opening-out-of-bounds",
        `opening '${o.id}' [${o.min[0]},${o.min[0] + o.size[0]})x[${o.min[1]},${o.min[1] + o.size[1]}) is outside the ${W}x${H} wall`,
      );
    for (let j = 0; j < i; j++) {
      const q = out[j] as Opening;
      if (
        o.min[0] < q.min[0] + q.size[0] &&
        q.min[0] < o.min[0] + o.size[0] &&
        o.min[1] < q.min[1] + q.size[1] &&
        q.min[1] < o.min[1] + o.size[1]
      )
        throw new AuthoringError(
          "wall.overlapping-openings",
          `openings '${q.id}' and '${o.id}' overlap`,
        );
    }
  });
  return out;
}

/** Wall W x H x T with full-thickness rectangular openings; disjoint tiles never fill an opening. */
export function wall(p: Record<string, unknown>): ComponentGeometry {
  const W = pos(p.width_cm, "width_cm");
  const H = pos(p.height_cm, "height_cm");
  const T = pos(p.thickness_cm, "thickness_cm");
  const material = mat(p.material);
  const grid = cell(p.cell_cm);
  const ops = openings(p.openings, W, H);
  const xs = new Set<number>([0, W]);
  const ys = new Set<number>([0, H]);
  for (const o of ops) {
    xs.add(o.min[0]);
    xs.add(o.min[0] + o.size[0]);
    ys.add(o.min[1]);
    ys.add(o.min[1] + o.size[1]);
  }
  const X = [...xs].sort((a, b) => a - b);
  const Y = [...ys].sort((a, b) => a - b);
  const inOpening = (cx: number, cy: number): boolean =>
    ops.some(
      (o) =>
        cx > o.min[0] &&
        cx < o.min[0] + o.size[0] &&
        cy > o.min[1] &&
        cy < o.min[1] + o.size[1],
    );
  const solid: boolean[][] = [];
  for (let j = 0; j < Y.length - 1; j++) {
    const row: boolean[] = [];
    for (let i = 0; i < X.length - 1; i++)
      row.push(
        !inOpening(
          ((X[i] as number) + (X[i + 1] as number)) / 2,
          ((Y[j] as number) + (Y[j + 1] as number)) / 2,
        ),
      );
    solid.push(row);
  }
  // Greedy merge of adjacent solid tiles into maximal rectangles (row-major), occupancy unchanged.
  const used = solid.map((r) => r.map(() => false));
  const pieces: Piece[] = [];
  for (let j = 0; j < solid.length; j++)
    for (let i = 0; i < (solid[j] as boolean[]).length; i++) {
      if (!(solid[j] as boolean[])[i] || (used[j] as boolean[])[i]) continue;
      let i1 = i + 1;
      while (
        i1 < X.length - 1 &&
        (solid[j] as boolean[])[i1] &&
        !(used[j] as boolean[])[i1]
      )
        i1++;
      let j1 = j + 1;
      for (; j1 < Y.length - 1; j1++) {
        let full = true;
        for (let k = i; k < i1 && full; k++)
          full =
            (solid[j1] as boolean[])[k] === true && !(used[j1] as boolean[])[k];
        if (!full) break;
      }
      for (let b = j; b < j1; b++)
        for (let a = i; a < i1; a++) (used[b] as boolean[])[a] = true;
      const min: V3 = [X[i] as number, Y[j] as number, 0];
      const size: V3 = [
        (X[i1] as number) - (X[i] as number),
        (Y[j1] as number) - (Y[j] as number),
        T,
      ];
      pieces.push(piece(`tile_${pieces.length}`, min, size, material, grid));
    }
  const regions: RegionSpec[] = [
    {
      id: "front_surface",
      kind: "planar_region",
      role: "exterior_surface",
      frame: frameOf([0, 0, T], [0, 0, 0]),
      size: [W, H, 0],
      stepCm: 1,
    },
    {
      id: "back_surface",
      kind: "planar_region",
      role: "interior_surface",
      frame: frameOf([W, 0, 0], [0, 180, 0]),
      size: [W, H, 0],
      stepCm: 1,
    },
  ];
  for (const o of ops)
    regions.push(
      boxRegion(
        `opening_${o.id}`,
        o.role,
        [o.min[0], o.min[1], 0],
        [o.size[0], o.size[1], T],
      ),
    );
  let openVolume = 0;
  for (const o of ops) openVolume += o.size[0] * o.size[1] * T;
  return {
    pieces,
    regions,
    properties: {
      volume_cm3: W * H * T - openVolume,
      opening_count: ops.length,
    },
  };
}

/** Rectangular frame: two full-height side members with top/bottom members between them. */
export function frame(p: Record<string, unknown>): ComponentGeometry {
  const W = pos(p.width_cm, "width_cm");
  const H = pos(p.height_cm, "height_cm");
  const D = pos(p.depth_cm, "depth_cm");
  const material = mat(p.material);
  const grid = cell(p.cell_cm);
  const b = p.border_cm;
  let l: number;
  let r: number;
  let bo: number;
  let t: number;
  if (Array.isArray(b)) {
    if (b.length !== 4)
      throw new AuthoringError(
        "frame.bad-border",
        "border_cm list must be [left, right, bottom, top]",
      );
    [l, r, bo, t] = b.map((x, i) => pos(x, `border_cm[${i}]`)) as [
      number,
      number,
      number,
      number,
    ];
  } else l = r = bo = t = pos(b, "border_cm");
  if (l + r >= W || bo + t >= H)
    throw new AuthoringError(
      "frame.no-aperture",
      `border widths leave no aperture inside ${W}x${H}`,
    );
  const pieces = [
    piece("left", [0, 0, 0], [l, H, D], material, grid),
    piece("right", [W - r, 0, 0], [r, H, D], material, grid),
    piece("bottom", [l, 0, 0], [W - l - r, bo, D], material, grid),
    piece("top", [l, H - t, 0], [W - l - r, t, D], material, grid),
  ];
  const role =
    typeof p.aperture_role === "string" ? p.aperture_role : "opening_volume";
  const aw = W - l - r;
  const ah = H - bo - t;
  return {
    pieces,
    regions: [boxRegion("aperture", role, [l, bo, 0], [aw, ah, D])],
    properties: {
      aperture_width_cm: aw,
      aperture_height_cm: ah,
      volume_cm3: W * H * D - aw * ah * D,
    },
  };
}

/**
 * Shelving: side supports, optional back, n+1 boards (floor board to top board) and one bounded
 * compartment above each usable board whose support face is the board's top surface.
 */
export function shelving(p: Record<string, unknown>): ComponentGeometry {
  const W = pos(p.width_cm, "width_cm");
  const D = pos(p.depth_cm, "depth_cm");
  const H = pos(p.height_cm, "height_cm");
  const side = nonNeg(p.side_cm ?? 2, "side_cm");
  const back = nonNeg(p.back_cm ?? 0, "back_cm");
  const board = pos(p.board_cm, "board_cm");
  const material = mat(p.material);
  const grid = cell(p.cell_cm);
  if (2 * side >= W)
    throw new AuthoringError(
      "shelving.no-inner-width",
      `side supports of ${side} cm leave no inner width in ${W}`,
    );
  if (back >= D)
    throw new AuthoringError(
      "shelving.no-inner-depth",
      `back of ${back} cm leaves no inner depth in ${D}`,
    );
  let bottoms: number[];
  if (Array.isArray(p.board_bottoms_cm)) {
    bottoms = (p.board_bottoms_cm as unknown[]).map((x, i) =>
      requireInt(x, `board_bottoms_cm[${i}]`),
    );
    if (bottoms.length < 2)
      throw new AuthoringError(
        "shelving.too-few-boards",
        "board_bottoms_cm needs at least two boards",
      );
    bottoms.forEach((y, i) => {
      if (y < 0 || y + board > H)
        throw new AuthoringError(
          "shelving.board-out-of-range",
          `board ${i} [${y},${y + board}) is outside height ${H}`,
        );
      if (i > 0 && y < (bottoms[i - 1] as number) + board + 1)
        throw new AuthoringError(
          "shelving.no-clearance",
          `boards ${i - 1} and ${i} leave no clear height`,
        );
    });
  } else {
    const n = pos(p.tiers, "tiers");
    const clear = H - (n + 1) * board;
    if (clear < n)
      throw new AuthoringError(
        "shelving.no-clear-height",
        `${n} tiers of ${board} cm boards leave only ${clear} cm of clear height in ${H}`,
      );
    const each = Math.floor(clear / n);
    const extra = clear - each * n;
    bottoms = [0];
    for (let i = 0; i < n; i++)
      bottoms.push((bottoms[i] as number) + board + each + (i < extra ? 1 : 0));
  }
  const pieces: Piece[] = [];
  if (side > 0) {
    pieces.push(piece("side_left", [0, 0, 0], [side, H, D], material, grid));
    pieces.push(
      piece("side_right", [W - side, 0, 0], [side, H, D], material, grid),
    );
  }
  if (back > 0)
    pieces.push(
      piece("back", [side, 0, 0], [W - 2 * side, H, back], material, grid),
    );
  bottoms.forEach((y, i) => {
    pieces.push(
      piece(
        `board_${i}`,
        [side, y, back],
        [W - 2 * side, board, D - back],
        material,
        grid,
      ),
    );
  });
  const regions: RegionSpec[] = [];
  const clearW = W - 2 * side;
  const clearD = D - back;
  for (let i = 0; i < bottoms.length - 1; i++) {
    const y0 = (bottoms[i] as number) + board;
    const y1 = bottoms[i + 1] as number;
    // Placement domain: U = +X, V = -Z (front toward the viewer), W = +Y up from the board top.
    regions.push({
      id: `compartment_${i}`,
      kind: "box",
      role: "storage_volume",
      frame: frameOf([side, y0, D], UP_FACE_ROTATION),
      size: [clearW, clearD, y1 - y0],
      support: true,
    });
    regions.push({
      id: `support_${i}`,
      kind: "face",
      role: "shelf_support",
      frame: frameOf([side, y0, D], UP_FACE_ROTATION),
      size: [clearW, clearD, 0],
      support: true,
    });
  }
  return {
    pieces,
    regions,
    properties: {
      shelf_count: bottoms.length - 1,
      clear_width_cm: clearW,
      clear_depth_cm: clearD,
    },
  };
}

/** Rectangular enclosure of disjoint panels with explicit open faces. */
export function enclosure(p: Record<string, unknown>): ComponentGeometry {
  const W = pos(p.width_cm, "width_cm");
  const H = pos(p.height_cm, "height_cm");
  const D = pos(p.depth_cm, "depth_cm");
  const t = pos(p.thickness_cm, "thickness_cm");
  const material = mat(p.material);
  const grid = cell(p.cell_cm);
  const open = new Set<string>();
  if (p.open_faces !== undefined) {
    if (!Array.isArray(p.open_faces))
      throw new AuthoringError(
        "enclosure.bad-open",
        "open_faces must be a list",
      );
    for (const f of p.open_faces) {
      if (
        !["top", "bottom", "left", "right", "front", "back"].includes(
          f as string,
        )
      )
        throw new AuthoringError(
          "enclosure.bad-open",
          `unknown face '${String(f)}'`,
        );
      open.add(f as string);
    }
  }
  const has = (f: string): boolean => !open.has(f);
  const x0 = has("left") ? t : 0;
  const x1 = has("right") ? W - t : W;
  const y0 = has("bottom") ? t : 0;
  const y1 = has("top") ? H - t : H;
  const z0 = has("back") ? t : 0;
  const z1 = has("front") ? D - t : D;
  if (x1 - x0 <= 0 || y1 - y0 <= 0 || z1 - z0 <= 0)
    throw new AuthoringError(
      "enclosure.no-interior",
      `thickness ${t} leaves no inner space in ${W}x${H}x${D}`,
    );
  const pieces: Piece[] = [];
  const add = (key: string, min: V3, max: V3): void => {
    pieces.push(
      piece(
        key,
        min,
        [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
        material,
        grid,
      ),
    );
  };
  if (has("bottom")) add("bottom", [0, 0, 0], [W, t, D]);
  if (has("top")) add("top", [0, H - t, 0], [W, H, D]);
  if (has("left")) add("left", [0, y0, 0], [t, y1, D]);
  if (has("right")) add("right", [W - t, y0, 0], [W, y1, D]);
  if (has("back")) add("back", [x0, y0, 0], [x1, y1, t]);
  if (has("front")) add("front", [x0, y0, D - t], [x1, y1, D]);
  const inner: V3 = [x1 - x0, y1 - y0, z1 - z0];
  let solid = 0;
  for (const q of pieces)
    solid +=
      (q.box.max[0] - q.box.min[0]) *
      (q.box.max[1] - q.box.min[1]) *
      (q.box.max[2] - q.box.min[2]);
  return {
    pieces,
    regions: [boxRegion("interior", "containment_volume", [x0, y0, z0], inner)],
    properties: {
      inner_width_cm: inner[0],
      inner_height_cm: inner[1],
      inner_depth_cm: inner[2],
      volume_cm3: solid,
    },
  };
}

/** Test/diagnostic helper: first overlapping pair of pieces, or null. */
export function firstOverlap(
  pieces: readonly Piece[],
): [string, string] | null {
  for (let i = 0; i < pieces.length; i++)
    for (let j = 0; j < i; j++)
      if (overlaps((pieces[i] as Piece).box, (pieces[j] as Piece).box))
        return [(pieces[j] as Piece).key, (pieces[i] as Piece).key];
  return null;
}
export type { Box, Frame };
