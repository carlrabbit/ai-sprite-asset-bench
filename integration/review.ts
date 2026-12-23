import { join, resolve } from "node:path";

/**
 * Where the reference productions of a host run are written: a fresh, ignored directory of the
 * repository, outside the disposable editor profile, so that the artifacts survive the run.
 */
export const MOTION_REVIEW_DIR = join(
  resolve(import.meta.dir, ".."),
  ".tmp",
  "m0017-review",
);

/** Oriented targets and retargeting (M0019) review artifacts. */
export const ORIENTED_REVIEW_DIR = join(
  resolve(import.meta.dir, ".."),
  ".tmp",
  "m0019-review",
);

/** Tracked reference contact sheet, APNG and numerical evidence of general rotation (M0021). */
export const ROTATION_REVIEW_DIR = join(
  resolve(import.meta.dir, ".."),
  "docs",
  "research",
  "references",
  "M0021-rotation-review",
);

/** Tracked modular continuity references (M0025): sheets, independent sprites and numbers. */
export const CONTINUITY_REVIEW_DIR = join(
  resolve(import.meta.dir, ".."),
  "docs",
  "research",
  "references",
  "M0025-continuity-review",
);

/** Tracked reference particle APNGs, contact sheet and numerical evidence (M0020). */
export const PARTICLE_REVIEW_DIR = join(
  resolve(import.meta.dir, ".."),
  "docs",
  "research",
  "references",
  "M0020-particle-review",
);
