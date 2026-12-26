// Host-free particle renderer on the common orthographic lattice. Every particle is one solid
// oriented box: per pixel its nearest hit only (never back or inner faces), composited far to near
// with linear-light source-over over an optional opaque image with exact nearest depth (or, for
// baked effects, only hidden by it).
//
// Pixel (x, y) of a crop samples the world ray p(d) = P + d*C with
//   P = ((crop.x + x + 0.5) / ppu) * R - ((crop.y + y + 0.5) / ppu) * U;   larger d is nearer.

import type { Mat3, Vec3 } from "../domain/math";
import { MAX_BUFFER_BYTES } from "../domain/representation";
import { type CameraBasis, type Crop, dot, project } from "../preview/camera";
import {
  illumination,
  linearToSrgb,
  srgbToLinear,
  type WorldLight,
} from "../preview/lighting";
import { ParticleError } from "./types";

export interface Box {
  readonly center: Vec3;
  /** Local-to-world rotation, row-major. */
  readonly rotation: Mat3;
  /** Half side lengths, meters. */
  readonly half: Vec3;
}

export interface ParticleBox extends Box {
  /** Lexical tie-break: of two equal-depth hits the later identity lies on top. */
  readonly id: string;
  /** Linear-light color. */
  readonly color: Vec3;
  readonly alpha: number;
  /** Lights in scene axes, as they apply to this particle. */
  readonly lights: readonly WorldLight[];
}

export interface OpaqueLayer {
  /** Straight RGBA8 of the opaque image on the same lattice (coverage is binary). */
  readonly rgba: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  readonly offset: readonly [number, number];
  /** Nearest opaque depth per covered pixel of the layer. */
  readonly depth: Float64Array;
}

export const boxCorners = (b: Box): Vec3[] => {
  const out: Vec3[] = [];
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1]) {
        const l = [sx * b.half[0], sy * b.half[1], sz * b.half[2]];
        const m = b.rotation;
        out.push(
          [0, 1, 2].map(
            (r) =>
              (b.center[r] as number) +
              (m[r * 3] as number) * (l[0] as number) +
              (m[r * 3 + 1] as number) * (l[1] as number) +
              (m[r * 3 + 2] as number) * (l[2] as number),
          ) as unknown as Vec3,
        );
      }
  return out;
};

/** A box prepared for rays along the view direction. */
export interface Slab {
  readonly center: Vec3;
  /** Unit local axes in world space. */
  readonly axes: readonly [Vec3, Vec3, Vec3];
  readonly half: Vec3;
  /** dot(axis, C) per axis. */
  readonly v: Vec3;
}

export const slabOf = (
  center: Vec3,
  axes: readonly [Vec3, Vec3, Vec3],
  half: Vec3,
  basis: CameraBasis,
): Slab => ({
  center,
  axes,
  half,
  v: [dot(axes[0], basis.C), dot(axes[1], basis.C), dot(axes[2], basis.C)],
});

const columns = (m: Mat3): [Vec3, Vec3, Vec3] => [
  [m[0], m[3], m[6]],
  [m[1], m[4], m[7]],
  [m[2], m[5], m[8]],
];

/** Direction components below this are a ray parallel to the slab. */
const PARALLEL = 1e-12;

/**
 * The nearest depth of the ray through world point `p` (d = 0) and the box, with the axis of the
 * face it enters; null when it misses. `grow` widens every half extent (coverage tolerance).
 */
export function hit(
  s: Slab,
  p: Vec3,
  grow = 0,
): { d: number; axis: 0 | 1 | 2 } | null {
  const q: Vec3 = [p[0] - s.center[0], p[1] - s.center[1], p[2] - s.center[2]];
  let lo = -Infinity;
  let hi = Infinity;
  let axis: 0 | 1 | 2 = 0;
  for (let k = 0 as 0 | 1 | 2; k < 3; k++) {
    const h = s.half[k] + grow;
    const at = dot(q, s.axes[k]);
    const v = s.v[k];
    if (Math.abs(v) < PARALLEL) {
      if (Math.abs(at) > h) return null;
      continue;
    }
    const a = (-h - at) / v;
    const b = (h - at) / v;
    const near = Math.max(a, b);
    lo = Math.max(lo, Math.min(a, b));
    if (near < hi) {
      hi = near;
      axis = k;
    }
  }
  return lo <= hi && Number.isFinite(hi) ? { d: hi, axis } : null;
}

/** World point of a pixel center on the plane d = 0. */
export const pixelPoint = (
  basis: CameraBasis,
  ppu: number,
  x: number,
  y: number,
): Vec3 => {
  const u = (x + 0.5) / ppu;
  const v = (y + 0.5) / ppu;
  return [
    u * basis.R[0] - v * basis.U[0],
    u * basis.R[1] - v * basis.U[1],
    u * basis.R[2] - v * basis.U[2],
  ];
};

/** Lattice pixel rectangle [x0, x1) x [y0, y1) that can sample a box, clipped to the crop. */
export function pixelRect(
  corners: readonly Vec3[],
  basis: CameraBasis,
  ppu: number,
  crop: Crop,
): [number, number, number, number] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of corners) {
    const q = project(c, [0, 0, 0], basis, ppu);
    minX = Math.min(minX, q.x);
    maxX = Math.max(maxX, q.x);
    minY = Math.min(minY, q.y);
    maxY = Math.max(maxY, q.y);
  }
  return [
    Math.max(0, Math.floor(minX - 0.5) - crop.x),
    Math.max(0, Math.floor(minY - 0.5) - crop.y),
    Math.min(crop.width, Math.ceil(maxX + 0.5) - crop.x),
    Math.min(crop.height, Math.ceil(maxY + 0.5) - crop.y),
  ];
}

export const particleVisible = (p: ParticleBox): boolean =>
  p.alpha > 0 && p.half[0] > 0 && p.half[1] > 0 && p.half[2] > 0;

/**
 * Linear color of the face a ray enters on each local axis: the outward face toward the camera,
 * lit with the illumination factor clamped to [0, 1] (particles never brighten past their color).
 */
function faceColors(p: ParticleBox, s: Slab, ambient: number): Vec3[] {
  return s.axes.map((axis, k) => {
    const sign = (s.v[k] as number) < 0 ? -1 : 1;
    const normal: Vec3 = [axis[0] * sign, axis[1] * sign, axis[2] * sign];
    const f = Math.min(1, Math.max(0, illumination(normal, p.lights, ambient)));
    return [p.color[0] * f, p.color[1] * f, p.color[2] * f];
  });
}

const BAND = 128;

/**
 * Composite particles over an optional opaque layer into straight RGBA8 of `crop`. Pixels no
 * particle reaches keep the opaque bytes exactly (transparent zero without a layer or with
 * `particlesOnly`).
 */
export function composite(input: {
  readonly particles: readonly ParticleBox[];
  readonly basis: CameraBasis;
  readonly pixelsPerUnit: number;
  readonly crop: Crop;
  readonly ambient: number;
  readonly opaque?: OpaqueLayer;
  /**
   * The opaque layer only hides particles; its color stays out of the image, which then holds the
   * visible particles alone (transparent zero elsewhere).
   */
  readonly particlesOnly?: boolean;
  readonly maxBytes?: number;
}): Uint8ClampedArray {
  const { basis, pixelsPerUnit: ppu, crop, opaque, ambient } = input;
  const bytes = crop.width * crop.height * 4;
  if (
    !Number.isSafeInteger(bytes) ||
    bytes > (input.maxBytes ?? MAX_BUFFER_BYTES)
  )
    throw new ParticleError(
      "particle.image-too-large",
      `${crop.width}x${crop.height} pixels exceed one image buffer; use a smaller pixelsPerUnit`,
    );
  const out = new Uint8ClampedArray(bytes);
  /** Index of the opaque pixel under a crop pixel, or -1. */
  const under = (x: number, y: number): number => {
    if (!opaque) return -1;
    const ox = crop.x + x - opaque.offset[0];
    const oy = crop.y + y - opaque.offset[1];
    if (ox < 0 || oy < 0 || ox >= opaque.width || oy >= opaque.height)
      return -1;
    const i = oy * opaque.width + ox;
    return opaque.rgba[i * 4 + 3] ? i : -1;
  };
  if (opaque && !input.particlesOnly)
    for (let y = 0; y < crop.height; y++)
      for (let x = 0; x < crop.width; x++) {
        const i = under(x, y);
        if (i >= 0)
          out.set(
            opaque.rgba.subarray(i * 4, i * 4 + 4),
            (y * crop.width + x) * 4,
          );
      }

  const prepared = input.particles
    .filter(particleVisible)
    .map((p) => {
      const slab = slabOf(p.center, columns(p.rotation), p.half, basis);
      return {
        id: p.id,
        alpha: Math.min(1, p.alpha),
        slab,
        shade: faceColors(p, slab, ambient),
        rect: pixelRect(boxCorners(p), basis, ppu, crop),
      };
    })
    // ascending identity: a stable order for equal depths (later identity drawn last)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  interface Hit {
    d: number;
    color: Vec3;
    alpha: number;
    order: number;
  }
  for (let top = 0; top < crop.height; top += BAND) {
    const bottom = Math.min(crop.height, top + BAND);
    const hits: (Hit[] | undefined)[] = new Array(crop.width * (bottom - top));
    prepared.forEach((p, order) => {
      const [x0, y0, x1, y1] = p.rect;
      for (let y = Math.max(y0, top); y < Math.min(y1, bottom); y++)
        for (let x = x0; x < x1; x++) {
          const h = hit(p.slab, pixelPoint(basis, ppu, crop.x + x, crop.y + y));
          if (!h) continue;
          const i = under(x, y);
          // the opaque surface wins an exact tie and hides everything behind it
          if (i >= 0 && h.d <= ((opaque as OpaqueLayer).depth[i] as number))
            continue;
          const at = (y - top) * crop.width + x;
          const list = hits[at] ?? [];
          hits[at] = list;
          list.push({
            d: h.d,
            color: p.shade[h.axis] as Vec3,
            alpha: p.alpha,
            order,
          });
        }
    });
    hits.forEach((list, at) => {
      if (!list) return;
      list.sort((a, b) => a.d - b.d || a.order - b.order);
      const o = (top * crop.width + at) * 4;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      if (out[o + 3]) {
        r = srgbToLinear((out[o] as number) / 255);
        g = srgbToLinear((out[o + 1] as number) / 255);
        b = srgbToLinear((out[o + 2] as number) / 255);
        a = 1;
      }
      for (const h of list) {
        const keep = 1 - h.alpha;
        r = h.color[0] * h.alpha + r * keep;
        g = h.color[1] * h.alpha + g * keep;
        b = h.color[2] * h.alpha + b * keep;
        a = h.alpha + a * keep;
      }
      const alpha = Math.round(a * 255);
      out[o + 3] = alpha;
      out[o] = alpha ? Math.round(linearToSrgb(Math.min(1, r / a)) * 255) : 0;
      out[o + 1] = alpha
        ? Math.round(linearToSrgb(Math.min(1, g / a)) * 255)
        : 0;
      out[o + 2] = alpha
        ? Math.round(linearToSrgb(Math.min(1, b / a)) * 255)
        : 0;
    });
  }
  return out;
}
