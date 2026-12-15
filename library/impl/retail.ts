// Trusted model generators for retail-store reusables (M0009). Each export implements the contract
// of a parametric_model manifest: `(params) => ComponentGeometry` in a component-local frame
// (+Y up, +Z front, min corner at the origin). Dimensions are integer centimeters; invalid
// combinations are refused, never resized or rounded. Model-specific geometry only: no placement,
// selection or appearance algorithms live here (those stay framework operations).

import {
  frame as frameConstruction,
  shelving,
} from "../../src/authoring/ops/construct";
import {
  applyFrame,
  boxOf,
  compose,
  type Frame,
  frameOf,
  requireInt,
  type V3,
} from "../../src/authoring/spatial";
import {
  AuthoringError,
  type CellCm,
  type ComponentGeometry,
  type Piece,
  type RegionSpec,
} from "../../src/authoring/types";

const int = (v: unknown, d: number, what: string, min = 1): number => {
  const n = requireInt(v ?? d, what);
  if (n < min)
    throw new AuthoringError(
      "retail.range",
      `${what} must be at least ${min}; got ${n}`,
    );
  return n;
};
const str = (v: unknown, d: string): string => (typeof v === "string" ? v : d);
const P = (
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
/** Planar region on an upward (+Y) face: U = +X, V = -Z. */
const upRegion = (
  id: string,
  role: string,
  x: number,
  y: number,
  zFront: number,
  w: number,
  d: number,
): RegionSpec => ({
  id,
  kind: "planar_region",
  role,
  frame: frameOf([x, y, zFront], [3, 0, 0]),
  size: [w, d, 0],
  stepCm: 1,
});
/** Planar region on a front (+Z) face: U = +X, V = +Y. */
const frontRegion = (
  id: string,
  role: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
): RegionSpec => ({
  id,
  kind: "planar_region",
  role,
  frame: frameOf([x, y, z], [0, 0, 0]),
  size: [w, h, 0],
  stepCm: 1,
});
/** Rigidly transform a geometry (quarter-turn frame): boxes re-normalized, regions composed. */
function transformed(
  g: ComponentGeometry,
  f: Frame,
  prefix: string,
  regionPrefix: string,
): ComponentGeometry {
  const pieces = g.pieces.map((p) => {
    const a = applyFrame(f, p.box.min);
    const b = applyFrame(f, p.box.max);
    return {
      ...p,
      key: `${prefix}${p.key}`,
      box: {
        min: [
          Math.min(a[0], b[0]),
          Math.min(a[1], b[1]),
          Math.min(a[2], b[2]),
        ] as V3,
        max: [
          Math.max(a[0], b[0]),
          Math.max(a[1], b[1]),
          Math.max(a[2], b[2]),
        ] as V3,
      },
    };
  });
  const regions = g.regions.map((r) => ({
    ...r,
    id: `${regionPrefix}${r.id}`,
    frame: compose(f, r.frame),
  }));
  return { pieces, regions };
}

/** Glass shop door: frame with threshold, kick plate, glass leaf and a vertical pull handle. */
export function doorGlass(p: Record<string, unknown>): ComponentGeometry {
  const W = int(p.width_cm, 120, "width_cm", 60);
  const H = int(p.height_cm, 220, "height_cm", 150);
  const D = int(p.depth_cm, 20, "depth_cm", 10);
  const rim = int(p.frame_cm, 8, "frame_cm", 2);
  const frameMat = str(p.frame_material, "#2B2E33");
  const glassMat = str(p.glass_material, "#8DB4BF");
  const base = frameConstruction({
    width_cm: W,
    height_cm: H,
    depth_cm: D,
    border_cm: [rim, rim, 2, rim],
    material: frameMat,
    aperture_role: "door_opening",
  });
  const iw = W - 2 * rim;
  const ih = H - 2 - rim;
  const z0 = Math.floor(D / 2) - 2;
  const pieces: Piece[] = [
    ...base.pieces.map((q) => ({ ...q, key: `frame_${q.key}` })),
    P("kick", [rim, 2, z0], [iw, 30, 4], frameMat),
    P("glass", [rim, 32, z0 + 1], [iw, ih - 30, 2], glassMat),
    P("pull", [W - rim - 14, 90, z0 + 4], [3, 50, 3], "#B9BDC2"),
  ];
  return {
    pieces,
    regions: [
      ...base.regions,
      frontRegion("leaf_surface", "panel_surface", rim, 2, D, iw, ih),
    ],
    properties: { clear_width_cm: iw, clear_height_cm: ih, depth_cm: D },
  };
}

/** Shopfront window: frame, glass, optional vertical mullions and a projecting sill. */
export function windowShopfront(p: Record<string, unknown>): ComponentGeometry {
  const W = int(p.width_cm, 200, "width_cm", 40);
  const H = int(p.height_cm, 140, "height_cm", 40);
  const D = int(p.depth_cm, 20, "depth_cm", 10);
  const rim = int(p.frame_cm, 6, "frame_cm", 2);
  const panes = int(p.panes, 1, "panes", 1);
  const frameMat = str(p.frame_material, "#2B2E33");
  const glassMat = str(p.glass_material, "#8DB4BF");
  const sillMat = str(p.sill_material, "#C9C2B2");
  const base = frameConstruction({
    width_cm: W,
    height_cm: H,
    depth_cm: D,
    border_cm: rim,
    material: frameMat,
    aperture_role: "window_opening",
  });
  const iw = W - 2 * rim;
  const ih = H - 2 * rim;
  const z0 = Math.floor(D / 2) - 1;
  const pieces: Piece[] = [
    ...base.pieces.map((q) => ({ ...q, key: `frame_${q.key}` })),
    P("glass", [rim, rim, z0], [iw, ih, 2], glassMat),
  ];
  const mw = 4;
  if ((iw - (panes - 1) * mw) % panes !== 0)
    throw new AuthoringError(
      "retail.panes",
      `${panes} panes of ${mw} cm mullions do not divide the ${iw} cm inner width evenly`,
    );
  const pane = (iw - (panes - 1) * mw) / panes;
  for (let i = 1; i < panes; i++)
    pieces.push(
      P(
        `mullion_${i}`,
        [rim + i * pane + (i - 1) * mw, rim, z0 - 1],
        [mw, ih, 4],
        frameMat,
      ),
    );
  pieces.push(P("sill", [-4, -4, D - 2], [W + 8, 4, 10], sillMat));
  return {
    pieces,
    regions: base.regions,
    properties: { clear_width_cm: iw, clear_height_cm: ih, panes },
  };
}

/** Awning: flat striped deck, front valance and two wall brackets. Stripe appearance is applied by the user. */
export function awningStriped(p: Record<string, unknown>): ComponentGeometry {
  const W = int(p.width_cm, 400, "width_cm", 40);
  const proj = int(p.projection_cm, 100, "projection_cm", 20);
  const drop = int(p.valance_cm, 20, "valance_cm", 5);
  const base = str(p.base_material, "#E8E2D0");
  const bracket = str(p.bracket_material, "#2B2E33");
  // z = 0 at the wall, deck from z = 0 to proj; deck sits at the top, valance hangs from the deck's front edge.
  const pieces: Piece[] = [
    P("deck", [0, drop, 0], [W, 6, proj], base),
    P("valance", [0, 0, proj - 6], [W, drop + 6, 6], base),
    P("bracket_left", [4, 0, 0], [4, drop, proj - 6], bracket),
    P("bracket_right", [W - 8, 0, 0], [4, drop, proj - 6], bracket),
  ];
  return {
    pieces,
    regions: [
      upRegion("top_surface", "exterior_surface", 0, drop + 6, proj, W, proj),
      frontRegion(
        "valance_surface",
        "exterior_surface",
        0,
        0,
        proj,
        W,
        drop + 6,
      ),
    ],
    properties: { width_cm: W, projection_cm: proj },
  };
}

/** Double-sided gondola: two back-to-back shelves with compartments on both aisle faces. */
export function gondolaDouble(p: Record<string, unknown>): ComponentGeometry {
  const W = int(p.width_cm, 120, "width_cm", 40);
  const sd = int(p.side_depth_cm, 35, "side_depth_cm", 20);
  const H = int(p.height_cm, 140, "height_cm", 40);
  const tiers = int(p.tiers, 4, "tiers", 1);
  const mat = str(p.material, "#C8C4B8");
  const one = shelving({
    width_cm: W,
    depth_cm: sd,
    height_cm: H,
    side_cm: 2,
    back_cm: 2,
    board_cm: 2,
    tiers,
    material: mat,
  });
  // Side B is side A turned 180 degrees about the vertical axis through the footprint centre.
  const turn: Frame = frameOf([W, 0, 2 * sd], [0, 2, 0]);
  const a = transformed(one, frameOf([0, 0, 0], [0, 0, 0]), "a_", "a_");
  const b = transformed(one, turn, "b_", "b_");
  return {
    pieces: [...a.pieces, ...b.pieces],
    regions: [...a.regions, ...b.regions],
    properties: {
      width_cm: W,
      depth_cm: 2 * sd,
      height_cm: H,
      compartments_per_side: tiers,
    },
  };
}

// ---- packaged goods (each small enough to rest in one shelf compartment) ----------------------------

/** Metal can: octagonal footprint from two crossing boxes plus a colored label band. */
export function goodsCan(p: Record<string, unknown>): ComponentGeometry {
  const d = int(p.diameter_cm, 8, "diameter_cm", 4);
  const h = int(p.height_cm, 11, "height_cm", 4);
  const label = str(p.label_color, "#C03020");
  const metal = str(p.metal_color, "#B9BDC2");
  const c = Math.max(1, Math.floor(d / 4));
  const lh = Math.max(2, h - 4);
  return {
    pieces: [
      P("body_x", [c, 0, 0], [d - 2 * c, h, d], metal),
      P("body_z", [0, 0, c], [d, h, d - 2 * c], metal),
      P("label_x", [c, 2, 0], [d - 2 * c, lh, d], label),
      P("label_z", [0, 2, c], [d, lh, d - 2 * c], label),
    ],
    regions: [],
    properties: { diameter_cm: d, height_cm: h },
  };
}

/** Bottle: wide body, shoulder, neck and cap. */
export function goodsBottle(p: Record<string, unknown>): ComponentGeometry {
  const d = int(p.diameter_cm, 7, "diameter_cm", 4);
  const h = int(p.height_cm, 24, "height_cm", 14);
  const body = str(p.body_color, "#3E7A4A");
  const cap = str(p.cap_color, "#E8E2D0");
  const label = str(p.label_color, "#E8E2D0");
  const neck = Math.max(2, Math.floor(d / 3));
  const nx = Math.floor((d - neck) / 2);
  const bodyH = Math.floor(h * 0.62);
  const neckH = h - bodyH - 3;
  return {
    pieces: [
      P("body", [0, 0, 0], [d, bodyH, d], body),
      P("label", [0, 3, 0], [d, Math.max(3, bodyH - 8), d], label),
      P("neck", [nx, bodyH, nx], [neck, neckH, neck], body),
      P("cap", [nx, h - 3, nx], [neck, 3, neck], cap),
    ],
    regions: [],
    properties: { diameter_cm: d, height_cm: h },
  };
}

/** Dry-goods box (cereal, pasta, tea): upright carton with a colored front panel. */
export function goodsBox(p: Record<string, unknown>): ComponentGeometry {
  const w = int(p.width_cm, 18, "width_cm", 6);
  const h = int(p.height_cm, 26, "height_cm", 6);
  const d = int(p.depth_cm, 7, "depth_cm", 2);
  const body = str(p.body_color, "#E7C45A");
  const panel = str(p.panel_color, "#C03020");
  return {
    pieces: [
      P("body", [0, 0, 0], [w, h, d], body),
      P(
        "panel",
        [2, Math.floor(h / 3), d],
        [w - 4, Math.max(3, Math.floor(h / 3)), 1],
        panel,
      ),
    ],
    regions: [],
    properties: { width_cm: w, height_cm: h, depth_cm: d },
  };
}

/** Beverage carton (milk, juice): gable-top carton. */
export function goodsCarton(p: Record<string, unknown>): ComponentGeometry {
  const s = int(p.side_cm, 7, "side_cm", 4);
  const h = int(p.height_cm, 19, "height_cm", 8);
  const body = str(p.body_color, "#EDEBE4");
  const band = str(p.band_color, "#3F6FB5");
  const top = Math.max(2, Math.floor(s / 3));
  return {
    pieces: [
      P("body", [0, 0, 0], [s, h - top, s], body),
      P("band", [0, 3, 0], [s, Math.max(3, Math.floor(h / 3)), s], band),
      P("gable", [Math.floor((s - top) / 2), h - top, 0], [top, top, s], body),
    ],
    regions: [],
    properties: { side_cm: s, height_cm: h },
  };
}

/** Glass jar with a lid and a body-colored contents. */
export function goodsJar(p: Record<string, unknown>): ComponentGeometry {
  const d = int(p.diameter_cm, 8, "diameter_cm", 4);
  const h = int(p.height_cm, 12, "height_cm", 5);
  const contents = str(p.contents_color, "#B5452B");
  const lid = str(p.lid_color, "#D9B24C");
  const c = Math.max(1, Math.floor(d / 4));
  return {
    pieces: [
      P("body_x", [c, 0, 0], [d - 2 * c, h - 2, d], contents),
      P("body_z", [0, 0, c], [d, h - 2, d - 2 * c], contents),
      P("lid", [c, h - 2, c], [d - 2 * c, 2, d - 2 * c], lid),
    ],
    regions: [],
    properties: { diameter_cm: d, height_cm: h },
  };
}

/** Flat snack bag with crimped top and a colored front. */
export function goodsBag(p: Record<string, unknown>): ComponentGeometry {
  const w = int(p.width_cm, 18, "width_cm", 8);
  const h = int(p.height_cm, 24, "height_cm", 8);
  const body = str(p.body_color, "#E58A2B");
  const accent = str(p.accent_color, "#F3E3A0");
  return {
    pieces: [
      P("body", [0, 0, 0], [w, h - 3, 5], body),
      P("crimp", [1, h - 3, 1], [w - 2, 3, 3], accent),
      P(
        "window",
        [3, 5, 5],
        [w - 6, Math.max(3, Math.floor(h / 3)), 1],
        accent,
      ),
    ],
    regions: [],
    properties: { width_cm: w, height_cm: h },
  };
}

/** Stepped hip skylight on a curb, sized to a roof opening (width x depth footprint). */
export function skylightHip(p: Record<string, unknown>): ComponentGeometry {
  const W = int(p.width_cm, 300, "width_cm", 100);
  const D = int(p.depth_cm, 200, "depth_cm", 100);
  const curb = int(p.curb_cm, 30, "curb_cm", 10);
  const frameMat = str(p.frame_material, "#2B2E33");
  const glassMat = str(p.glass_material, "#8DB4BF");
  const t = 8;
  const step = 24;
  if (W <= 4 * step || D <= 4 * step)
    throw new AuthoringError(
      "retail.skylight",
      `${W} x ${D} cm is too small for the stepped glass`,
    );
  return {
    pieces: [
      P("curb_front", [0, 0, D - t], [W, curb, t], frameMat),
      P("curb_back", [0, 0, 0], [W, curb, t], frameMat),
      P("curb_left", [0, 0, t], [t, curb, D - 2 * t], frameMat),
      P("curb_right", [W - t, 0, t], [t, curb, D - 2 * t], frameMat),
      P("glass_0", [t, curb, t], [W - 2 * t, 4, D - 2 * t], glassMat),
      P(
        "glass_1",
        [t + step, curb + 4, t + step],
        [W - 2 * (t + step), 4, D - 2 * (t + step)],
        glassMat,
      ),
      P(
        "glass_2",
        [t + 2 * step, curb + 8, t + 2 * step],
        [W - 2 * (t + 2 * step), 4, D - 2 * (t + 2 * step)],
        glassMat,
      ),
      P(
        "ridge",
        [t + 2 * step, curb + 12, t + 2 * step],
        [W - 2 * (t + 2 * step), 2, D - 2 * (t + 2 * step)],
        frameMat,
      ),
    ],
    regions: [],
    properties: { width_cm: W, depth_cm: D, height_cm: curb + 14 },
  };
}

/** Vertical downpipe with wall brackets every 100 cm. */
export function downpipeVertical(
  p: Record<string, unknown>,
): ComponentGeometry {
  const H = int(p.height_cm, 300, "height_cm", 50);
  const d = int(p.diameter_cm, 8, "diameter_cm", 4);
  const pipe = str(p.pipe_material, "#8C9196");
  const pieces: Piece[] = [P("pipe", [0, 0, 0], [d, H, d], pipe)];
  for (let y = 20, i = 0; y + 4 <= H; y += 100, i++)
    pieces.push(P(`bracket_${i}`, [-1, y, -1], [d + 2, 4, d + 2], "#5E6368"));
  return { pieces, regions: [], properties: { height_cm: H, diameter_cm: d } };
}
