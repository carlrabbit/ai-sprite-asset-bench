// Physical models and reusable operations. A model is a recursive composition of geometry, pieces,
// regions and children; a configurable model or operation owns one configuration schema.

import type { Grid } from "../authoring/effects";
import type { PlaceCommon, PlaceResult } from "../authoring/ops/placement";
import type {
  CellCm,
  ComponentGeometry,
  Json,
  RegionKind,
  Scalar,
} from "../authoring/types";
import type { ConfigInput, ConfigOf, Schema } from "./config";
import type { Def, GeometryDef, MaterialInput, Vec3 } from "./values";

export interface PieceInput {
  readonly key: string;
  readonly minCm?: Vec3;
  readonly sizeCm: Vec3;
  readonly material: MaterialInput;
  readonly cellCm?: CellCm;
}

export interface GeometryUse {
  readonly key: string;
  readonly geometry: GeometryDef;
  /** Slot assignments for this use (over the model's own). */
  readonly materials?: Materials;
}

export type Direction = "+x" | "-x" | "+y" | "-y" | "+z" | "-z";
export type RegionDirection = "+u" | "-u" | "+v" | "-v" | "+w" | "-w";
/** Where a thing's top and front point. */
export interface Facing {
  readonly up: Direction;
  readonly front: Direction;
}

export interface RegionInput {
  readonly id: string;
  readonly kind: RegionKind;
  /** Vocabulary role label. */
  readonly role: string;
  readonly positionCm?: Vec3;
  readonly minCm?: Vec3;
  /** Euler degrees: fixed-axis X, then Y, then Z (R = Rz Ry Rx). Omitted: identity. */
  readonly rotation?: Vec3;
  /**
   * Named alternative to `rotation`, in parent directions: +W = `up`, +V = opposite of `front`,
   * +U = up x front. A floor is `{ up: "+y", front: "+z" }`.
   */
  readonly frame?: Facing;
  /** Box `[W,H,D]`; planar region and face `[width,height]`; frames have none. */
  readonly sizeCm?: Vec3 | readonly [number, number];
  readonly support?: boolean;
  readonly stepCm?: CellCm;
  readonly targets?: readonly string[];
}

export type Materials = Readonly<Record<string, MaterialInput>>;

export interface ModelUse {
  readonly $def: "use";
  readonly model: string | ModelDef | ConfigurableModel;
  readonly parameters?: Readonly<Record<string, unknown>>;
  readonly variant?: string;
  readonly materials?: Materials;
}

/** What a child or placement candidate instantiates: a library id, a model or a configured use. */
export type ModelRef = string | ModelDef | ConfigurableModel | ModelUse;

export interface CandidateInput {
  readonly use: ModelRef;
  readonly parameters?: Readonly<Record<string, unknown>>;
  readonly variant?: string;
  readonly materials?: Materials;
}

export interface PlaceInput {
  /** Canonical id of a placement operation. */
  readonly use: string;
  /** `region` or `childKey:region`. */
  readonly region: string;
  readonly candidates: readonly CandidateInput[];
  readonly options?: Readonly<Record<string, unknown>>;
  readonly count?: number;
  readonly select?: {
    readonly use: string;
    readonly options?: Readonly<Record<string, unknown>>;
  };
  /**
   * Permitted candidate orientations in preference order, in region directions (or Euler degrees
   * in region axes). Omitted on a support region: standing, `{ up: "+w", front: "-v" }`; elsewhere
   * unrotated.
   */
  readonly orientations?: readonly (
    | { readonly up: RegionDirection; readonly front: RegionDirection }
    | Vec3
  )[];
  readonly reserved?: readonly {
    readonly minCm: Vec3;
    readonly sizeCm: Vec3;
  }[];
  readonly stepCm?: Vec3 | number;
  readonly fixedKind?: boolean;
  readonly requireAll?: boolean;
}

export interface ChildInput {
  readonly key: string;
  readonly use?: ModelRef;
  readonly parameters?: Readonly<Record<string, unknown>>;
  readonly variant?: string;
  readonly materials?: Materials;
  readonly inline?: ModelSpec;
  readonly place?: PlaceInput;
  readonly positionCm?: Vec3;
  /** Euler degrees: fixed-axis X, then Y, then Z (R = Rz Ry Rx). Omitted: identity. */
  readonly rotation?: Vec3;
  /** Named alternative to `rotation`: where the child's +Y (up) and +Z (front) point. */
  readonly orientation?: Facing;
  readonly attach?: {
    readonly frame: string;
    readonly to: string;
    readonly offsetCm?: Vec3;
  };
  /** Collapse the whole child (or placed population) into one of this model's partitions. */
  readonly partition?: string;
  /**
   * Map some of the child's partitions into this model's; unlisted ones stay distinct as
   * `childKey/name`. Placed children use `candidate_N/name` keys.
   */
  readonly partitionMap?: Readonly<Record<string, string>>;
  readonly expose?: readonly { readonly region: string; readonly as: string }[];
  readonly intent?: Readonly<Record<string, Json>>;
}

export interface EffectInput {
  readonly region: string;
  /** Canonical id of a detailing operation. */
  readonly use: string;
  readonly parameters?: Readonly<Record<string, unknown>>;
}

export interface ModelSpec {
  readonly pieces?: readonly PieceInput[];
  readonly geometry?: readonly (GeometryDef | GeometryUse)[];
  readonly regions?: readonly RegionInput[];
  readonly envelope?: { readonly minCm?: Vec3; readonly sizeCm: Vec3 };
  readonly children?: readonly ChildInput[];
  /** Ordered surface appearance; never changes occupancy. */
  readonly effects?: readonly EffectInput[];
  readonly partitions?: readonly {
    readonly name: string;
    readonly priority: number;
  }[];
  readonly partition?: string;
  readonly intent?: Readonly<Record<string, Json>>;
  readonly properties?: Readonly<Record<string, Scalar>>;
  /** Default assignments of the material slots used by this model's geometry and pieces. */
  readonly materials?: Materials;
  /** Geometry produced by a construction, adopted as this component's own (same paths and regions). */
  readonly built?: ComponentGeometry;
}

export interface ModelDef extends Def<"model"> {
  readonly spec: ModelSpec;
}

export const model = (m: ModelSpec & { readonly key: string }): ModelDef => {
  const { key, ...spec } = m;
  return Object.freeze({ $def: "model", key, spec });
};

export interface ConfigurableModel<S extends Schema = Schema> {
  readonly $def: "configurable";
  readonly config: S;
  // biome-ignore lint/suspicious/noExplicitAny: the schema type is erased once a model is stored
  readonly factory: (params: any) => ModelSpec;
  readonly variants: Readonly<
    Record<string, Readonly<Record<string, unknown>>>
  >;
}

export function defineModel<const S extends Schema>(
  config: S,
  factory: (params: ConfigOf<S>) => ModelSpec,
  options: {
    readonly variants?: Readonly<Record<string, Partial<ConfigInput<S>>>>;
  } = {},
): ConfigurableModel<S> {
  return Object.freeze({
    $def: "configurable",
    config,
    factory,
    variants: (options.variants ?? {}) as ConfigurableModel["variants"],
  });
}

/** A configured use of a model: parameters are type-checked here and checked again when resolved. */
export function configure<S extends Schema>(
  target: ConfigurableModel<S>,
  parameters: ConfigInput<S>,
  extra: { readonly variant?: string; readonly materials?: Materials } = {},
): ModelUse {
  return Object.freeze({
    $def: "use",
    model: target as unknown as ConfigurableModel,
    parameters: parameters as Readonly<Record<string, unknown>>,
    ...extra,
  });
}

// ---- reusable operations -------------------------------------------------------------------

interface Operation<K extends string, S extends Schema, F> {
  readonly $def: K;
  readonly config: S;
  readonly run: F;
}

/** Bound configuration -> geometry, regions and derived properties. */
export type ConstructionDef<S extends Schema = Schema> = Operation<
  "construction",
  S,
  // biome-ignore lint/suspicious/noExplicitAny: schema erased in storage
  (params: any) => ComponentGeometry
>;
export type PlacementDef<S extends Schema = Schema> = Operation<
  "placement",
  S,
  // biome-ignore lint/suspicious/noExplicitAny: schema erased in storage
  (context: PlaceCommon, options: any) => PlaceResult
>;
export interface Picker {
  pick(): number;
}
export type SelectionDef<S extends Schema = Schema> = Operation<
  "selection",
  S,
  // biome-ignore lint/suspicious/noExplicitAny: schema erased in storage
  (eligible: number, options: any) => Picker
>;
export type DetailingDef<S extends Schema = Schema> = Operation<
  "detailing",
  S,
  // biome-ignore lint/suspicious/noExplicitAny: schema erased in storage
  (grid: Grid, parameters: any, at: string) => unknown
>;

export type OperationDef =
  ConstructionDef | PlacementDef | SelectionDef | DetailingDef;

const operation = <K extends string, S extends Schema, F>(
  kind: K,
  config: S,
  run: F,
): Operation<K, S, F> => Object.freeze({ $def: kind, config, run });

export const defineConstruction = <const S extends Schema>(
  config: S,
  run: (params: ConfigOf<S>) => ComponentGeometry,
): ConstructionDef<S> => operation("construction", config, run);
export const definePlacement = <const S extends Schema>(
  config: S,
  run: (context: PlaceCommon, options: ConfigOf<S>) => PlaceResult,
): PlacementDef<S> => operation("placement", config, run);
export const defineSelection = <const S extends Schema>(
  config: S,
  run: (eligible: number, options: ConfigOf<S>) => Picker,
): SelectionDef<S> => operation("selection", config, run);
export const defineDetailing = <const S extends Schema>(
  config: S,
  run: DetailingDef["run"],
): DetailingDef<S> => operation("detailing", config, run);
