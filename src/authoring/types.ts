// Shared authoring contracts. Authoritative physical intent is integer centimeters in a
// component-local frame (+Y up, +Z forward). Everything here is plain, serializable data.

import type { Box, Frame, V3 } from "./spatial";

export type Scalar = string | number | boolean;
export type Json =
  Scalar | null | readonly Json[] | { readonly [k: string]: Json };

export type CellCm = 1 | 10 | 100;
export const CELL_SIZES: readonly CellCm[] = [100, 10, 1];

/** One independently resolved rectangular solid: occupancy, material, and its own local grid. */
export interface Piece {
  /** Stable key inside the component. */
  readonly key: string;
  /** Component-local occupied box (half-open, integer cm). */
  readonly box: Box;
  /** `#RRGGBB` or a library material reference id. */
  readonly material: string;
  /** Explicit grid; absent: the coarsest permitted grid dividing the extents. */
  readonly cellCm?: CellCm;
}

/**
 * Where a source reference is read from: the reusable library root or a bounded authoring workspace
 * (the current production's own files), plus the directory of the selected source document.
 */
export interface SourceRef {
  readonly root: "library" | "workspace";
  /** Directory of the selected document, relative to its root ("" = the root). */
  readonly dir: string;
}

/** A reference to a concrete voxel geometry declared in a current `.voxel` source document. */
export interface VoxelRef {
  readonly key: string;
  /** `path.voxel#name`: the path is relative to the directory of the model source document that declares it. */
  readonly ref: string;
}

/**
 * A resolved concrete voxel geometry: real per-cell occupancy and materials evaluated by the
 * existing volume evaluator, on its own 100/10/1 cm grid. Bounds are of occupied cells only.
 */
export interface VoxelGeo {
  readonly key: string;
  /** Qualified declaration id inside the generated workspace: `<doc key>#<name>`. */
  readonly ref: string;
  readonly doc: string;
  readonly name: string;
  /** Source document closure (workspace key -> text), including the geometry's own document. */
  readonly docs: Readonly<Record<string, string>>;
  readonly cellCm: CellCm;
  /** Occupied bounds in the component-local frame (integer cm, half-open). */
  readonly bounds: Box;
  readonly occupiedCells: number;
  /** Allocated (declared) volume in cubic cm: size x cell^3. */
  readonly allocatedCm3: number;
  readonly occupiedCm3: number;
  /** Occupied cells per material id. */
  readonly materials: Readonly<Record<string, number>>;
  /** True when the component-local point (integer cm) lies inside an occupied cell. */
  contains(point: V3): boolean;
}

export type RegionKind = "box" | "planar_region" | "face" | "frame";

/**
 * An authored region. The region frame places its local box [0, size) (box), planar domain
 * [0,w)x[0,h) with outward normal local +Z (planar_region, face) or just an exact frame (frame)
 * inside the owning component's local frame. Regions have no occupancy.
 */
export interface RegionSpec {
  readonly id: string;
  readonly kind: RegionKind;
  /** Vocabulary role label (spatial/role.json). */
  readonly role: string;
  readonly frame: Frame;
  /** Box: [W,H,D] in region axes. Planar/face: [width, height, 0]. Frame: [0,0,0]. */
  readonly size: V3;
  /** Designated support face is local Z = 0 of a box region (placement domain). */
  readonly support?: boolean;
  /** Planar regions: metric cell step. */
  readonly stepCm?: CellCm;
  /** Planar regions: explicit owning components (child paths relative to the declaring component) targeted by appearance. */
  readonly targets?: readonly string[];
}

export type ParamType =
  | "integer"
  | "number"
  | "boolean"
  | "string"
  | "enum"
  | "reference"
  | "seed"
  | "list"
  | "object";

export interface ParamSpec {
  readonly name: string;
  readonly type: ParamType;
  readonly required?: boolean;
  readonly default?: Json;
  readonly min?: number;
  readonly max?: number;
  readonly allowed?: readonly Scalar[];
  /** reference: restrict to these reusable kinds. */
  readonly refKinds?: readonly string[];
  readonly description?: string;
}

/** What a construction / model implementation returns for one resolved configuration. */
export interface ComponentGeometry {
  readonly pieces: readonly Piece[];
  readonly voxels?: readonly VoxelGeo[];
  readonly regions: readonly RegionSpec[];
  /** Derived technical values (never classification). */
  readonly properties?: Readonly<Record<string, Scalar>>;
  /** Modeler-authored envelope (design space), never assumed occupied. */
  readonly envelope?: Box;
}

export class AuthoringError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly path?: string,
  ) {
    super(path ? `${path}: ${message}` : message);
    this.name = "AuthoringError";
  }
}
export interface Diagnostic {
  readonly severity: "error" | "warning";
  readonly code: string;
  readonly message: string;
  readonly path?: string;
}
