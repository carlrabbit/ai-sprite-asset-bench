// Resolved, host-neutral domain model. Declarations refer to each other by qualified id
// (`<document>#<name>`), never by object pointer, so the model contains no hidden aliasing.

import type { Span } from "./diagnostics";
import type { Quat, Vec3 } from "./math";
import type { VoxelVolume } from "./volume";

export type { Quat, Vec3 } from "./math";
export type { VoxelCell, VoxelVolume } from "./volume";

/** `<normalized document path>#<declaration name>`. */
export type DeclId = string;

export type SpaceName = "local" | "asset" | "composition";
export type Interpolation = "linear" | "step";
export type LightingSpace = "world" | "asset" | "camera";

/**
 * Material identity. A named material is identified by its declaration; inline RGB values
 * are identified by color (`rgb:#RRGGBB`).
 */
export interface MaterialIdentity {
  readonly id: string;
  /** `#RRGGBB` (sRGB, upper case). */
  readonly color: string;
  readonly named: boolean;
  readonly name: string | null;
  readonly document: string | null;
}

interface Declared {
  readonly id: DeclId;
  readonly name: string;
  readonly document: string;
  /** Header line of the declaration. */
  readonly span: Span;
}

export interface ResolvedMaterial extends Declared {
  readonly kind: "material";
  readonly color: string;
  readonly identity: MaterialIdentity;
}

export interface ResolvedPalette extends Declared {
  readonly kind: "palette";
  readonly entries: readonly {
    readonly symbol: string;
    readonly material: MaterialIdentity;
  }[];
}

export interface GeometryParameter {
  readonly name: string;
  readonly type: "integer" | "number" | "material";
}
export type ParamValue = number | MaterialIdentity;

export interface ResolvedGeometry extends Declared {
  readonly kind: "geometry";
  /** concrete: direct definition; template: has parameters; instance: `use` of a template. */
  readonly form: "concrete" | "template" | "instance";
  readonly parameters: readonly GeometryParameter[];
  /** Template an instance expands (instance form only). */
  readonly template: DeclId | null;
  readonly bindings: readonly {
    readonly name: string;
    readonly value: ParamValue;
  }[];
  /** Voxel cell counts per axis; null for an unbound template. */
  readonly size: Vec3 | null;
  /** Voxels per world unit; null for an unbound template. */
  readonly density: number | null;
  /** Physical origin offset subtracted from cell coordinates; null for a template. */
  readonly origin: Vec3 | null;
  /** size / density; null for a template. */
  readonly physicalSize: Vec3 | null;
  /** Evaluated concrete volume; null for a template. */
  readonly volume: VoxelVolume | null;
}

// ---- rigs ----------------------------------------------------------------------------------

export interface ContractBone {
  readonly name: string;
  readonly parent: string | null;
}
export interface ContractAnchor {
  readonly name: string;
  readonly bone: string;
}
export interface ContractChain {
  readonly name: string;
  readonly root: string;
  readonly end: string;
  /** Unique root-to-end bone path, inclusive. */
  readonly bones: readonly string[];
}
export interface ResolvedContract extends Declared {
  readonly kind: "rig_contract";
  readonly root: string;
  readonly bones: readonly ContractBone[];
  readonly anchors: readonly ContractAnchor[];
  readonly chains: readonly ContractChain[];
}

export interface RestTransform {
  /** Position relative to the parent joint (bone) or owning bone (anchor). */
  readonly position: Vec3;
  /** Euler degrees (fixed X, Y, Z order). */
  readonly rotation: Vec3;
  /** Rest transform in asset space. */
  readonly world: { readonly position: Vec3; readonly quaternion: Quat };
}
export interface RigBone extends RestTransform {
  readonly name: string;
  readonly parent: string | null;
}
export interface RigAnchor extends RestTransform {
  readonly name: string;
  readonly bone: string;
}
export interface RigChain extends ContractChain {
  /** Distances between consecutive joints along the chain at rest. */
  readonly segmentLengths: readonly number[];
  /** Pole position in asset space. */
  readonly pole: Vec3;
}
export interface ResolvedRig extends Declared {
  readonly kind: "rig";
  readonly contract: DeclId;
  readonly bones: readonly RigBone[];
  readonly anchors: readonly RigAnchor[];
  readonly chains: readonly RigChain[];
}

// ---- appearances and assets ----------------------------------------------------------------

export interface ResolvedPart {
  readonly name: string;
  readonly geometry: DeclId;
  readonly attach: string;
  readonly position: Vec3;
  readonly rotation: Vec3;
  readonly span: Span;
}
export interface ResolvedSublayer {
  readonly name: string;
  readonly parts: readonly ResolvedPart[];
  readonly span: Span;
}
export interface ResolvedLayer {
  readonly name: string;
  readonly priority: number;
  /** Direct parts: the layer's default render partition. */
  readonly parts: readonly ResolvedPart[];
  readonly sublayers: readonly ResolvedSublayer[];
  /** Appearance whose source authored this layer (differs from the owner for inherited layers). */
  readonly declaredIn: DeclId;
  readonly span: Span;
}
/** An independent render partition: a layer's default parts or one sublayer. */
export interface ResolvedPartition {
  /** `layer` for the layer's direct parts, `layer/sublayer` for a sublayer; identifiers never contain "/", so a sublayer named `default` stays distinct. */
  readonly id: string;
  readonly layer: string;
  readonly sublayer: string | null;
  /** Layer priority (sublayers inherit it). */
  readonly priority: number;
  readonly parts: readonly string[];
}
export interface ResolvedAppearance extends Declared {
  readonly kind: "appearance";
  readonly rig: DeclId;
  readonly contract: DeclId;
  readonly basedOn: DeclId | null;
  /** Effective layers after variant add/replace/remove, in stable order. */
  readonly layers: readonly ResolvedLayer[];
  readonly partitions: readonly ResolvedPartition[];
}

export interface Box {
  readonly min: Vec3;
  readonly max: Vec3;
}
export interface ResolvedAsset extends Declared {
  readonly kind: "asset";
  readonly appearance: DeclId;
  readonly rig: DeclId;
  readonly contract: DeclId;
  /** Axis-aligned physical bounds, half-open in physical space. */
  readonly bounds: Box | null;
  /** XZ extents at Y = 0. */
  readonly footprint: Box | null;
}

// ---- poses and animations ------------------------------------------------------------------

export interface ResolvedPose extends Declared {
  readonly kind: "pose";
  readonly contract: DeclId;
  readonly rotations: readonly {
    readonly bone: string;
    readonly value: Vec3;
  }[];
  readonly translations: readonly {
    readonly bone: string;
    readonly value: Vec3;
  }[];
  readonly targets: readonly {
    readonly chain: string;
    readonly space: SpaceName;
    readonly position: Vec3;
  }[];
}

export interface ResolvedKey {
  readonly time: number;
  readonly value: Vec3;
}
export interface ResolvedTrack {
  readonly property: "rotate" | "translate" | "target";
  /** Bone name (rotate/translate) or IK chain name (target). */
  readonly target: string;
  /** Target space (target tracks only). */
  readonly space: SpaceName | null;
  readonly interpolation: Interpolation;
  readonly keys: readonly ResolvedKey[];
  readonly span: Span;
}
export interface ResolvedEvent {
  readonly time: number;
  readonly name: string;
  readonly payload: string | null;
}
export interface ResolvedAnimation extends Declared {
  readonly kind: "animation";
  readonly contract: DeclId;
  readonly duration: number;
  readonly loop: boolean;
  readonly basePose: DeclId | null;
  readonly tracks: readonly ResolvedTrack[];
  /** Declaration order is preserved for events at the same time. */
  readonly events: readonly ResolvedEvent[];
  /** Root motion is ordinary explicit motion; this records which root properties are authored. */
  readonly rootMotion: {
    readonly bone: string;
    readonly translate: boolean;
    readonly rotate: boolean;
  };
}

// ---- compositions --------------------------------------------------------------------------

export interface ResolvedInstance {
  readonly name: string;
  readonly asset: DeclId;
  readonly appearance: DeclId;
  readonly rig: DeclId;
  readonly contract: DeclId;
  /** Initial placement of the asset root frame in composition space. */
  readonly position: Vec3;
  readonly rotation: Vec3;
  readonly pose: DeclId | null;
  readonly clip: {
    readonly animation: DeclId;
    readonly start: number;
    readonly end: number;
  } | null;
  /** Initial alignment (own anchor to target instance anchor); excludes explicit placement. */
  readonly align: {
    readonly anchor: string;
    readonly targetInstance: string;
    readonly targetAnchor: string;
  } | null;
  readonly partitions: readonly ResolvedPartition[];
  readonly span: Span;
}
export type ResolvedConstraint =
  | {
      readonly kind: "follow";
      readonly instance: string;
      readonly chain: string;
      readonly targetInstance: string;
      readonly targetAnchor: string;
      readonly start: number;
      readonly end: number;
      readonly span: Span;
    }
  | {
      readonly kind: "plant";
      readonly instance: string;
      readonly chain: string;
      readonly start: number;
      readonly end: number;
      readonly span: Span;
    };
export interface ResolvedComposition extends Declared {
  readonly kind: "composition";
  readonly duration: number;
  readonly durationInferred: boolean;
  readonly instances: readonly ResolvedInstance[];
  readonly constraints: readonly ResolvedConstraint[];
}

// ---- production ----------------------------------------------------------------------------

export interface ResolvedView {
  /** Zero-based direction index (declaration or generation order). */
  readonly index: number;
  readonly name: string;
  /** Degrees from +Z toward +X about +Y, in [0, 360). */
  readonly azimuth: number;
  /** Name is one of the eight canonical names. */
  readonly canonical: boolean;
}
export interface ResolvedLight {
  readonly direction: Vec3;
  readonly unitDirection: Vec3;
  readonly intensity: number;
}
export interface ResolvedProduction extends Declared {
  readonly kind: "production";
  readonly projection: "orthographic";
  readonly elevation: number;
  readonly viewSource: "directions" | "views";
  readonly views: readonly ResolvedView[];
  readonly pixelsPerUnit: number;
  readonly fps: number;
  readonly depthRange: { readonly min: number; readonly max: number };
  readonly ambient: number;
  readonly lightingSpace: LightingSpace;
  readonly lights: readonly ResolvedLight[];
  readonly channels: readonly ("color" | "depth")[];
  /** Includes the depth channel, so layered depth-compatible output is possible. */
  readonly depthCompatible: boolean;
  /** Ambient 1 and no lights: flat, unlit output. */
  readonly unlit: boolean;
}

export type Declaration =
  | ResolvedMaterial
  | ResolvedPalette
  | ResolvedGeometry
  | ResolvedContract
  | ResolvedRig
  | ResolvedAppearance
  | ResolvedAsset
  | ResolvedPose
  | ResolvedAnimation
  | ResolvedComposition
  | ResolvedProduction;

export type DeclarationKind = Declaration["kind"];
export type OfKind<K extends DeclarationKind> = Extract<
  Declaration,
  { kind: K }
>;

export interface ResolvedModel {
  /** Normalized entry document paths, as requested. */
  readonly entries: readonly string[];
  /** All documents in the import closure, entries first, in discovery order. */
  readonly documents: readonly string[];
  /** Every declaration in document order, then source order. */
  readonly declarations: readonly Declaration[];
  get(id: DeclId): Declaration | undefined;
  /** Typed lookup; undefined when absent or of another kind. */
  find<K extends DeclarationKind>(kind: K, id: DeclId): OfKind<K> | undefined;
  ofKind<K extends DeclarationKind>(kind: K): readonly OfKind<K>[];
}
