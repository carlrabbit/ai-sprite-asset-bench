// Geological landforms. The escarpment family is built from one column rule: at every 10 cm cell a
// face depth per height band, with irregular fracture offsets that taper to zero 40 cm before a
// joining side. Joining sides therefore carry the identical cross section: lower apron, stepped
// face (z <= 100 below 60 cm, z <= 60 below 120 cm, z <= 0 above) and upper plateau.
//
// The face looks toward +Z and the plateau lies toward -Z, so that the common camera (front left)
// sees it. All assets are centred on their footprint; y = 0 is the lower support, except low
// landforms whose y = 0 is the ground they stand on.

import { model, physicalAsset } from "ai-sprite-asset-bench/author";
import { component, type Facing, frame, Mass, noise, support } from "./kit";

export const CLIFF = {
  /** Half length and half depth of a module, cm. */
  half: 200,
  /** End section: [below height cm, face z cm]. */
  face: [
    [60, 100],
    [120, 60],
    [200, 0],
  ],
  tallFace: [
    [60, 110],
    [120, 80],
    [200, 40],
    [300, 0],
  ],
} as const;

type Section = readonly (readonly [number, number])[];
const HALF = CLIFF.half / 10;

/** Face depth (exclusive z cell) of the shared end section at cell height y. */
const baseFace = (section: Section, y: number): number => {
  const cm = y * 10;
  for (const [below, z] of section) if (cm < below) return z / 10;
  return (section[section.length - 1]?.[1] ?? 0) / 10;
};

/** 0 at a joining side, 1 from 80 cm inward; `d` is cells from that side. */
const taper = (d: number): number => Math.max(0, Math.min(1, (d - 3) / 4));

/**
 * Irregular offset (cells, -3..3) of the face at position `u` along the wall and height y:
 * vertical fracture columns of 40..70 cm, a few narrow clefts and block-wise relief.
 */
const relief = (u: number, y: number, seed: number): number => {
  const warp = Math.floor(noise(Math.floor((y + 3) / 7), seed, 1) * 3);
  const column = Math.floor((u + 100 + warp) / 5);
  const block = noise(column, Math.floor((y + (column % 3) * 2) / 6), seed);
  const buttress = noise(Math.floor((u + 100 + warp) / 11), seed, 2);
  let off = Math.round((block - 0.5) * 3.2 + (buttress - 0.5) * 3.6);
  if (noise(u + 100, seed, 4) > 0.9) off -= 2;
  return Math.max(-3, Math.min(3, off));
};

const faceDepth = (
  section: Section,
  u: number,
  y: number,
  weight: number,
  seed: number,
): number => baseFace(section, y) + Math.round(relief(u, y, seed) * weight);

/** Geological banding by height; the dark and red seams step by a cell along the wall. */
const stratum = (along: number, y: number): string => {
  const step = noise(Math.floor((along + 400) / 9), 17) > 0.55 ? 1 : 0;
  const cm = (y + step) * 10;
  if (cm < 20) return "stratumDark";
  if (cm < 50) return "stratum";
  if (cm < 70) return "stratumDark";
  if (cm < 100) return "stratumMid";
  if (cm < 110) return "redseam";
  if (cm < 140) return "stratum";
  if (cm < 180) return "stratumLight";
  if (cm < 220) return "stratumMid";
  if (cm < 240) return "stratumDark";
  return "stratum";
};

const cliffFinish = (
  facing: Facing,
  [x, y, z]: readonly [number, number, number],
  own: string,
): string => {
  if (own !== "stratum" || facing === "top") return own;
  return stratum(facing === "front" || facing === "back" ? x : z, y);
};

/** Dry grass patches and exposed soil of the plateau top. */
export const plateauTop = (x: number, z: number): string =>
  noise(Math.floor((x + 100) / 4), Math.floor((z + 100) / 4), 29) +
    noise(x, z, 31) * 0.35 >
  0.72
    ? "grass"
    : "earth";

export type CliffForm =
  | "straight"
  | "return_left"
  | "return_right"
  | "end_left"
  | "end_right"
  | "path";

export interface CliffSpec {
  readonly name: string;
  readonly form?: CliffForm;
  readonly heightCm?: 200 | 300;
  readonly seed: number;
  /** Turned to face -X (runs along Z), as a separate configuration. */
  readonly facingWest?: boolean;
  /** Appearance window: [x, z] of the origin in the plateau patch and finish fields, cm. */
  readonly phaseCm?: readonly [number, number];
}

/** The stepped path of `path` modules: ten treads of 30 x 20 cm, 200 cm wide, ascending to -Z. */
export const PATH = { half: 100, tread: 30, rise: 20, count: 10, foot: 140 };

/** Height in cells of the path floor at z cell (0 = lower apron, 20 = upper). */
const pathHeight = (z: number): number => {
  const cm = z * 10 + 5;
  if (cm >= PATH.foot) return 0;
  const step = Math.floor((PATH.foot - cm) / PATH.tread) + 1;
  return (Math.min(step, PATH.count) * PATH.rise) / 10;
};

export function cliffAsset(spec: CliffSpec) {
  const form = spec.form ?? "straight";
  const height = (spec.heightCm ?? 200) / 10;
  const [px, pz] = spec.phaseCm ?? [0, 0];
  const section: Section = height === 30 ? CLIFF.tallFace : CLIFF.face;
  const face = new Mass();
  const upper = new Mass();
  const apron = new Mass();
  const path = new Mass();
  const rubble = new Mass();

  /** Ceiling (cells) of the rock column at x,z: lower at an open end. */
  const ceiling = (x: number, z: number): number => {
    if (form !== "end_left" && form !== "end_right") return height;
    const d = form === "end_left" ? x + HALF : HALF - 1 - x;
    // Terraced descent over the outer 3 m, joined side keeps full height.
    const block = noise(
      Math.floor((x + 100) / 5),
      Math.floor((z + 100) / 6),
      3,
    );
    if (d >= 30) return height;
    const step = Math.floor((d + block * 8) / 6);
    return Math.max(
      block > 0.5 ? 3 : 2,
      Math.min(height, 3 + step * Math.round(height / 5)),
    );
  };

  /** Exclusive z limit of rock at height y. */
  const front = (x: number, y: number): number => {
    let weight = taper(Math.min(x + HALF, HALF - 1 - x));
    if (form === "return_left" || form === "end_left")
      weight = taper(HALF - 1 - x);
    if (form === "return_right" || form === "end_right")
      weight = taper(x + HALF);
    return faceDepth(section, x, y, weight, spec.seed);
  };
  const occupied = (x: number, y: number, z: number): boolean => {
    if (y >= ceiling(x, z)) return false;
    // The stepped path replaces the face profile across its width, so its lower treads may reach
    // past the rock face onto the apron.
    if (form === "path" && x >= -PATH.half / 10 && x < PATH.half / 10)
      return y < pathHeight(z);
    if (z >= front(x, y)) return false;
    // A return exposes a second face toward its open side with the mirrored section.
    if (form === "return_left" || form === "return_right") {
      const weight = taper(z + HALF);
      const depth = faceDepth(section, z, y, weight, spec.seed + 41);
      if (form === "return_left" ? x < -depth : x >= depth) return false;
    }
    return true;
  };

  for (let x = -HALF; x < HALF; x++)
    for (let z = -HALF; z < HALF; z++) {
      const inPath =
        form === "path" && x >= -PATH.half / 10 && x < PATH.half / 10;
      for (let y = -5; y < 0; y++)
        apron.set(x, y, z, "earth", y > -4 ? "soilFace" : "soilFaceDark");
      for (let y = 0; y < height; y++) {
        if (!occupied(x, y, z)) continue;
        const surface = !occupied(x, y + 1, z);
        if (inPath && z >= -18 && z < PATH.foot / 10) {
          // Tread body: earth treads, basalt risers.
          path.set(x, y, z, "earth", "stratumMid");
          continue;
        }
        const cap = y >= height - 2;
        const top = surface
          ? y === height - 1
            ? plateauTop(x + px / 10, z + pz / 10)
            : "ledge"
          : "stratum";
        const side = cap ? "cap" : "stratum";
        (z < -4 ? upper : face).set(x, y, z, top, side);
      }
    }

  // Fallen blocks at the foot, standing on the apron well clear of the lower support strip.
  const westReturn = form === "return_left";
  const eastReturn = form === "return_right";
  for (let i = 0; i < 7; i++) {
    const x = -HALF + 5 + Math.floor(noise(i, spec.seed, 51) * (HALF * 2 - 12));
    if (form === "path" && x > -14 && x < 12) continue;
    const z = front(x, 0) + Math.floor(noise(i, spec.seed, 52) * 2);
    if (form === "end_left" && x < -10) continue;
    if (form === "end_right" && x > 8) continue;
    if (westReturn && x < -8) continue;
    if (eastReturn && x > 6) continue;
    const w = 2 + Math.floor(noise(i, spec.seed, 53) * 3);
    const h = 1 + Math.floor(noise(i, spec.seed, 54) * 2.5);
    for (let a = 0; a < w; a++)
      for (let b = 0; b < 2; b++)
        for (let y = 0; y < h; y++) {
          const zz = z + b;
          if (zz >= 14 || face.has(x + a, y, zz)) continue;
          if (y > 0 && (a === 0 || a === w - 1) && b === 1) continue;
          rubble.set(x + a, y, zz, "ledge", "stratumMid");
        }
  }

  if (spec.facingWest)
    for (const mass of [face, upper, apron, path, rubble]) turnWest(mass);

  const built = (mass: Mass, prefix: string) =>
    mass.build(prefix, cliffFinish, spec.phaseCm);
  const children = [
    component(spec.name, "rockface", built(face, "f")),
    component(spec.name, "plateau", built(upper, "u")),
    component(spec.name, "apron", built(apron, "a")),
  ];
  if (rubble.solid.size > 0)
    children.push(component(spec.name, "rubble", built(rubble, "s")));
  if (form === "path")
    children.push(component(spec.name, "path", built(path, "p")));

  const h = height * 10;
  const regions = [];
  if (spec.facingWest) {
    regions.push(
      support("upper", 40, 200, h, -200, 200),
      support("lower", -200, -140, 0, -200, 200),
      frame("start", [200, h, 200]),
      frame("end", [200, h, -200]),
    );
  } else {
    const x0 = form === "return_left" ? 40 : form === "end_left" ? 100 : -200;
    const x1 =
      form === "return_right" ? -40 : form === "end_right" ? -100 : 200;
    const zBack = -40;
    if (form === "path") {
      regions.push(
        support("upper_left", -200, -100, h, -200, zBack),
        support("upper_right", 100, 200, h, -200, zBack),
        support("lower", -200, 200, 0, 140, 200),
        support("landing", -100, 100, h, -200, -160),
        frame("path_lower", [0, 0, PATH.foot]),
        frame("path_upper", [0, h, -200]),
      );
      for (let i = 1; i <= PATH.count; i++) {
        const z1 = PATH.foot - (i - 1) * PATH.tread;
        const z0 = Math.max(-200, z1 - PATH.tread);
        regions.push(
          support(`tread_${i - 1}`, -100, 100, i * PATH.rise, z0, z1),
        );
      }
    } else {
      regions.push(
        support("upper", x0, x1, h, -200, zBack),
        support("lower", -200, 200, 0, 140, 200),
      );
    }
    // Joining sides: frames at the plateau level on the module's rear edge.
    if (form !== "end_left" && form !== "return_left")
      regions.push(frame("start", [-200, h, -200]));
    if (form !== "end_right" && form !== "return_right")
      regions.push(frame("end", [200, h, -200]));
  }

  return physicalAsset({
    key: spec.name,
    model: model({ key: spec.name, children, regions }),
  });
}

/** Turns a mass by -90 degrees of yaw: the +Z face looks toward -X. */
function turnWest(mass: Mass): void {
  const cells: [number, number, number, string, string][] = [];
  for (let x = -HALF; x < HALF; x++)
    for (let z = -HALF; z < HALF + 4; z++)
      for (let y = -5; y < 40; y++) {
        const tag = mass.tag(x, y, z);
        if (tag) cells.push([x, y, z, tag.top, tag.side]);
      }
  for (const [x, y, z] of cells) mass.remove(x, y, z);
  for (const [x, y, z, top, side] of cells) mass.set(-z - 1, y, x, top, side);
}

// ---- free-standing low landforms -----------------------------------------------------------

export interface ShelfSpec {
  readonly name: string;
  readonly widthCm: number;
  readonly depthCm: number;
  /** Total relief in cm (multiple of 10). */
  readonly heightCm: number;
  readonly seed: number;
  readonly kind: "shelf" | "embankment" | "plateau";
  /** The +Z edge is straight and finished for an ascending connection. */
  readonly straightFront?: boolean;
  /** Square, edge-to-edge mass that continues a plateau behind the escarpment. */
  readonly square?: boolean;
  /** Appearance window: [x, z] of the origin in the plateau patch and finish fields, cm. */
  readonly phaseCm?: readonly [number, number];
}

/**
 * A free-standing irregular mass: every lower tier reaches further out than the one above, the
 * perimeter is ragged per 10 cm and the broad top is flat. No side of these joins anything, except
 * a straight front edge where asked.
 */
export function shelfAsset(spec: ShelfSpec) {
  const hx = spec.widthCm / 20;
  const hz = spec.depthCm / 20;
  const height = spec.heightCm / 10;
  const [px, pz] = spec.phaseCm ?? [0, 0];
  const top0 = (x: number, z: number) => plateauTop(x + px / 10, z + pz / 10);
  const body = new Mass();
  const outcrop = new Mass();
  const tiers = Math.max(2, Math.min(5, Math.round(height / 3)));
  /** Perimeter inset (cells) of one side at position p, for the tier. */
  const inset = (side: number, p: number, tier: number): number => {
    if (spec.square) return 0;
    const coarse = noise(Math.floor((p + 200) / 6), side, spec.seed) * 4;
    const fine = noise(p, side, spec.seed + 1) * 2;
    const run = spec.kind === "embankment" && side === 0 ? 3.2 : 1.6;
    return Math.round(coarse + fine * 0.8 + tier * run);
  };
  const topOf = (x: number, z: number): number => {
    let level = -1;
    for (let tier = 0; tier < tiers; tier++) {
      const front = spec.straightFront ? 0 : inset(0, x, tier);
      if (
        z < hz - front &&
        z >= -hz + inset(1, x, tier) &&
        x >= -hx + inset(2, z, tier) &&
        x < hx - inset(3, z, tier)
      )
        level = tier;
    }
    if (level < 0) return 0;
    return Math.round(((level + 1) * height) / tiers);
  };
  for (let x = -hx; x < hx; x++)
    for (let z = -hz; z < hz; z++) {
      const top = topOf(x, z);
      for (let y = 0; y < top; y++) {
        const isTop = y === top - 1;
        let surface: string;
        let side: string;
        if (spec.kind === "embankment") {
          surface = isTop
            ? top === height
              ? top0(x, z)
              : "earth"
            : "soilFace";
          side = y >= height - 2 ? "cap" : y < 3 ? "soilFaceDark" : "soilFace";
        } else if (spec.kind === "plateau") {
          surface = isTop ? (top === height ? top0(x, z) : "ledge") : "stratum";
          side = y >= height - 2 ? "cap" : "stratum";
        } else {
          surface = isTop
            ? top === height
              ? "stratumMid"
              : "ledge"
            : "stratum";
          side = y === top - 1 ? "stratumMid" : "stratumDark";
        }
        body.set(x, y, z, surface, side);
      }
    }
  // Exposed rock through the soil of embankments.
  if (spec.kind === "embankment")
    for (let i = 0; i < 9; i++) {
      const x = -hx + 6 + Math.floor(noise(i, spec.seed, 61) * (2 * hx - 14));
      let z = hz - 1;
      while (z > -hz && !body.has(x, 0, z)) z--;
      const h = 2 + Math.floor(noise(i, spec.seed, 62) * (height * 0.55));
      const w = 2 + Math.floor(noise(i, spec.seed, 63) * 4);
      for (let a = 0; a < w; a++)
        for (let y = 0; y < h - (a === 0 || a === w - 1 ? 1 : 0); y++)
          for (let b = -3; b <= (y < h - 1 ? 0 : -1); b++) {
            const zz = z + b - Math.floor(y / 2);
            body.remove(x + a, y, zz);
            outcrop.set(x + a, y, zz, "ledge", "stratumMid");
          }
    }

  const children = [
    component(spec.name, "body", body.build("b", cliffFinish, spec.phaseCm)),
  ];
  if (outcrop.solid.size > 0)
    children.push(
      component(
        spec.name,
        "outcrop",
        outcrop.build("o", cliffFinish, spec.phaseCm),
      ),
    );

  // Conservative flat top: inside the largest inset of the top tier.
  const worst = spec.square ? 0 : Math.ceil(5.6 + (tiers - 1) * 1.6) * 10;
  const worstFront =
    spec.kind === "embankment"
      ? Math.ceil(5.6 + (tiers - 1) * 3.2) * 10
      : worst;
  const half = [spec.widthCm / 2, spec.depthCm / 2] as const;
  const regions = [
    support(
      "top",
      -half[0] + worst,
      half[0] - worst,
      spec.heightCm,
      -half[1] + worst,
      spec.straightFront ? half[1] : half[1] - worstFront,
    ),
  ];
  if (spec.square)
    regions.push(
      frame("north", [0, spec.heightCm, -half[1]]),
      frame("south", [0, spec.heightCm, half[1]]),
      frame("west", [-half[0], spec.heightCm, 0]),
      frame("east", [half[0], spec.heightCm, 0]),
    );
  if (spec.straightFront)
    regions.push(frame("connect", [0, spec.heightCm, half[1]]));
  return physicalAsset({
    key: spec.name,
    model: model({ key: spec.name, children, regions }),
  });
}

// ---- boulders --------------------------------------------------------------------------------

/** A fractured basalt block: an ellipsoid on a broad base, cut by authored oblique planes. */
export function boulderAsset(
  name: string,
  widthCm: number,
  heightCm: number,
  depthCm: number,
  seed: number,
) {
  const rock = new Mass();
  const [rx, ry, rz] = [widthCm / 20, heightCm / 10, depthCm / 20];
  const planes = Array.from({ length: 7 }, (_, i) => {
    const a = noise(i, seed, 1) * Math.PI * 2;
    const up = 0.15 + noise(i, seed, 2) * 0.8;
    const len = Math.hypot(Math.cos(a), up, Math.sin(a));
    return {
      n: [Math.cos(a) / len, up / len, Math.sin(a) / len] as const,
      d: 0.68 + noise(i, seed, 3) * 0.28,
    };
  });
  for (let x = -Math.ceil(rx); x < Math.ceil(rx); x++)
    for (let y = 0; y < Math.ceil(ry); y++)
      for (let z = -Math.ceil(rz); z < Math.ceil(rz); z++) {
        const u = (x + 0.5) / rx;
        const v = (y + 0.5) / ry;
        const w = (z + 0.5) / rz;
        // Slightly boxy envelope, widest just above the ground.
        const e = Math.abs(u) ** 2.6 + Math.abs(v - 0.2) ** 2.2 * 1.4;
        if (e + Math.abs(w) ** 2.6 > 1.08) continue;
        if (planes.some(({ n, d }) => u * n[0] + v * n[1] + w * n[2] > d))
          continue;
        rock.set(
          x,
          y,
          z,
          v > 0.7 ? "stratumLight" : "stratumMid",
          v > 0.35 ? "stratumMid" : "stratum",
        );
      }
  return physicalAsset({
    key: name,
    model: model({
      key: name,
      children: [component(name, "rock", rock.build("r"))],
    }),
  });
}
