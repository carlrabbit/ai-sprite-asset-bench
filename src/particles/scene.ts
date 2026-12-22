// Particle boxes as the renderer draws them: lights of the particle profile, the whole-target
// orientation sample applied after evaluation, static resource images and review frame crops.

import {
  eulerMatrix,
  exactAxes,
  type Mat3,
  mulMat,
  mulVec,
} from "../domain/math";
import {
  type CameraBasis,
  type Crop,
  cameraBasis,
  cropBounds,
  project,
  type Vec3,
} from "../preview/camera";
import { lightInWorld, type WorldLight } from "../preview/lighting";
import {
  boxCorners,
  composite,
  type ParticleBox,
  particleVisible,
} from "./composite";
import { linearColor, type Particle } from "./evaluate";
import {
  ParticleError,
  type ResolvedParticleProfile,
  type ResolvedVisual,
} from "./types";

export const orientationMatrix = (rotation: Vec3): Mat3 =>
  exactAxes(eulerMatrix(rotation));

/** Profile lights in scene axes; `asset` space follows the particle's own orientation. */
export function particleLights(
  profile: ResolvedParticleProfile,
  basis: CameraBasis,
  rotation: Mat3,
): WorldLight[] {
  return profile.lights.map((l) =>
    lightInWorld(profile.lightingSpace, l, basis, rotation),
  );
}

export function particleBox(
  p: Particle,
  profile: ResolvedParticleProfile,
  basis: CameraBasis,
  s: Mat3,
): ParticleBox {
  const rotation = mulMat(s, p.rotation);
  return {
    id: p.id,
    center: mulVec(s, p.center),
    rotation,
    half: [p.size[0] / 2, p.size[1] / 2, p.size[2] / 2],
    color: p.color,
    alpha: p.opacity,
    lights: particleLights(profile, basis, rotation),
  };
}

export interface LatticeImage {
  readonly width: number;
  readonly height: number;
  readonly offset: readonly [number, number];
  readonly data: Uint8ClampedArray;
}

/** The crop of the visible particles, or null when nothing can be seen. */
export function particleCrop(
  boxes: readonly ParticleBox[],
  basis: CameraBasis,
  ppu: number,
): Crop | null {
  const corners = boxes.filter(particleVisible).flatMap(boxCorners);
  if (corners.length === 0) return null;
  assertProjectable(corners, basis, ppu);
  return cropBounds(corners, [0, 0, 0], basis, ppu);
}

/** `cropBounds` answers null for points it cannot place; that must not read as invisible. */
function assertProjectable(
  corners: readonly Vec3[],
  basis: CameraBasis,
  ppu: number,
): void {
  for (const c of corners) {
    const q = project(c, [0, 0, 0], basis, ppu);
    if (!Number.isFinite(q.x) || !Number.isFinite(q.y))
      throw new ParticleError(
        "particle.unrepresentable",
        "the particles cannot be projected to finite pixel positions",
      );
  }
}

export const unionCrop = (a: Crop | null, b: Crop | null): Crop | null => {
  if (!a || !b) return a ?? b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
};

/** The registered transparent canvas of a frame in which nothing is visible. */
export const EMPTY_CROP: Crop = { x: 0, y: 0, width: 1, height: 1 };

export function assertLattice(crop: Crop): void {
  if (![crop.x, crop.y, crop.width, crop.height].every(Number.isSafeInteger))
    throw new ParticleError(
      "particle.unrepresentable",
      "the particles span more pixels than can be addressed exactly",
    );
}

/** The box of one static visual at the origin under an orientation sample. */
export function visualBox(
  visual: ResolvedVisual,
  profile: ResolvedParticleProfile,
  basis: CameraBasis,
  rotation: Mat3,
  tint: "neutral" | "base",
): ParticleBox {
  return {
    id: visual.variantId,
    center: [0, 0, 0],
    rotation,
    half: [visual.size[0] / 2, visual.size[1] / 2, visual.size[2] / 2],
    color: tint === "neutral" ? [1, 1, 1] : linearColor(visual.color),
    alpha: visual.opacity,
    lights: particleLights(profile, basis, rotation),
  };
}

/**
 * One static image of a visual in one orientation and view. The canvas is the voxel's geometric
 * footprint even when it is fully transparent. `neutral` is the runtime resource (white shaded,
 * base opacity encoded once); `base` shows the authored color.
 */
export function renderVisual(
  visual: ResolvedVisual,
  profile: ResolvedParticleProfile,
  orientationIndex: number,
  viewIndex: number,
  tint: "neutral" | "base",
  maxBytes?: number,
): LatticeImage {
  const view = profile.views[viewIndex];
  const orientation = profile.orientations[orientationIndex];
  if (!view || !orientation)
    throw new ParticleError(
      "particle.bad-sample",
      `no view ${viewIndex} / orientation ${orientationIndex} in the profile`,
    );
  const basis = cameraBasis(view.azimuth, profile.elevation);
  const box = visualBox(
    visual,
    profile,
    basis,
    orientationMatrix(orientation.rotation),
    tint,
  );
  const corners = boxCorners(box);
  assertProjectable(corners, basis, profile.pixelsPerUnit);
  const crop =
    cropBounds(corners, [0, 0, 0], basis, profile.pixelsPerUnit) ?? EMPTY_CROP;
  assertLattice(crop);
  return {
    width: crop.width,
    height: crop.height,
    offset: [crop.x, crop.y],
    data: composite({
      particles: [box],
      basis,
      pixelsPerUnit: profile.pixelsPerUnit,
      crop,
      ambient: profile.ambient,
      ...(maxBytes === undefined ? {} : { maxBytes }),
    }),
  };
}
