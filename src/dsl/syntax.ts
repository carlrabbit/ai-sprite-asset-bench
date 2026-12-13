// Typed, source-located syntax nodes (what the text says). Contains no resolved meaning.

import type { Span } from "./diagnostics";

export interface Id {
  readonly name: string;
  readonly span: Span;
}

/** `name` or `alias.name`. */
export interface RefNode {
  readonly alias: string | null;
  readonly name: string;
  readonly span: Span;
}

/** `instance.member` (anchor or IK chain reference). */
export interface QualifiedNode {
  readonly instance: Id;
  readonly member: Id;
  readonly span: Span;
}

export interface NumLit {
  readonly kind: "num";
  readonly value: number;
  /** True when the literal was written without a decimal point. */
  readonly integer: boolean;
  readonly span: Span;
}

export type ParamType = "integer" | "number" | "material";

export interface ParamUse {
  readonly kind: "param";
  readonly name: string;
  /** Type the slot requires; the resolver checks it against the declared parameter. */
  readonly expects: ParamType;
  readonly span: Span;
}

export type NumSlot = NumLit | ParamUse;
export type MatSlot =
  { readonly kind: "ref"; readonly ref: RefNode } | ParamUse;
export type Vec3Lit = readonly [NumLit, NumLit, NumLit];
export type Vec3Slot = readonly [NumSlot, NumSlot, NumSlot];

export interface ColorLit {
  /** Normalized `#RRGGBB` (upper case). */
  readonly value: string;
  readonly span: Span;
}

export type Axis = "x" | "y" | "z";
export type SpaceName = "local" | "asset" | "composition";
export type Interp = "linear" | "step";

export interface BoxNode {
  readonly from: Vec3Slot;
  readonly to: Vec3Slot;
  readonly span: Span;
}
export type RegionSel =
  | { readonly kind: "all"; readonly span: Span }
  | ({ readonly kind: "box" } & BoxNode);

export interface TransformNode {
  readonly kind: "position" | "rotation";
  readonly value: Vec3Lit;
  readonly span: Span;
}

export interface ImportNode {
  readonly kind: "import";
  readonly path: string;
  readonly pathSpan: Span;
  readonly alias: Id;
  readonly span: Span;
}

// ---- materials, palettes, geometry ---------------------------------------------------------

export interface MaterialNode {
  readonly kind: "material";
  readonly name: Id;
  readonly color: ColorLit;
  readonly span: Span;
}

export interface PaletteEntryNode {
  readonly symbol: string;
  readonly symbolSpan: Span;
  readonly value:
    | MatSlot
    | { readonly kind: "color"; readonly color: ColorLit };
}

export interface PaletteNode {
  readonly kind: "palette";
  readonly name: Id;
  readonly entries: readonly PaletteEntryNode[];
  readonly span: Span;
}

export interface ParameterNode {
  readonly name: Id;
  readonly type: ParamType;
}

export interface RowNode {
  readonly text: string;
  readonly span: Span;
}
export interface SliceNode {
  readonly from: NumLit;
  readonly to: NumLit;
  readonly span: Span;
  readonly rows: readonly RowNode[];
}

export interface BindingNode {
  readonly name: Id;
  readonly value: NumLit | { readonly kind: "ref"; readonly ref: RefNode };
}

export type OperationNode =
  | {
      readonly kind: "fill";
      readonly material: MatSlot;
      readonly region: RegionSel;
      readonly span: Span;
    }
  | {
      readonly kind: "point";
      readonly material: MatSlot;
      readonly at: Vec3Slot;
      readonly span: Span;
    }
  | { readonly kind: "remove"; readonly region: RegionSel; readonly span: Span }
  | {
      readonly kind: "replace";
      readonly from: MatSlot;
      readonly to: MatSlot;
      readonly region: RegionSel;
      readonly span: Span;
    }
  | {
      readonly kind: "include";
      readonly geometry: RefNode;
      readonly at: Vec3Slot;
      readonly span: Span;
    }
  | {
      readonly kind: "repeat";
      readonly region: BoxNode;
      readonly offset: Vec3Slot;
      readonly count: NumSlot;
      readonly span: Span;
    }
  | {
      readonly kind: "mirror";
      readonly region: BoxNode;
      readonly axis: Axis;
      readonly at: NumSlot;
      readonly span: Span;
    }
  | {
      readonly kind: "slices";
      readonly axis: Axis;
      readonly slices: readonly SliceNode[];
      readonly span: Span;
    };

export type GeomField =
  | { readonly kind: "size"; readonly value: Vec3Slot; readonly span: Span }
  | { readonly kind: "density"; readonly value: NumSlot; readonly span: Span }
  | { readonly kind: "origin"; readonly value: Vec3Slot; readonly span: Span }
  | {
      readonly kind: "parameters";
      readonly params: readonly ParameterNode[];
      readonly span: Span;
    }
  | { readonly kind: "palette_ref"; readonly ref: RefNode; readonly span: Span }
  | {
      readonly kind: "palette_inline";
      readonly entries: readonly PaletteEntryNode[];
      readonly span: Span;
    }
  | {
      readonly kind: "use";
      readonly ref: RefNode;
      readonly bindings: readonly BindingNode[];
      readonly span: Span;
    }
  | OperationNode;

export interface GeometryNode {
  readonly kind: "geometry";
  readonly name: Id;
  readonly fields: readonly GeomField[];
  readonly span: Span;
}

// ---- rigs ----------------------------------------------------------------------------------

export type ContractItemNode =
  | {
      readonly kind: "bone";
      readonly name: Id;
      readonly parent: Id | null;
      readonly span: Span;
    }
  | {
      readonly kind: "anchor";
      readonly name: Id;
      readonly bone: Id;
      readonly span: Span;
    }
  | {
      readonly kind: "ik";
      readonly name: Id;
      readonly root: Id;
      readonly end: Id;
      readonly span: Span;
    };

export interface ContractNode {
  readonly kind: "rig_contract";
  readonly name: Id;
  readonly items: readonly ContractItemNode[];
  readonly span: Span;
}

export type RigItemNode =
  | {
      readonly kind: "bone";
      readonly name: Id;
      readonly transforms: readonly TransformNode[];
      readonly span: Span;
    }
  | {
      readonly kind: "anchor";
      readonly name: Id;
      readonly transforms: readonly TransformNode[];
      readonly span: Span;
    }
  | {
      readonly kind: "ik";
      readonly name: Id;
      readonly poles: readonly {
        readonly value: Vec3Lit;
        readonly span: Span;
      }[];
      readonly span: Span;
    };

export interface RigNode {
  readonly kind: "rig";
  readonly name: Id;
  readonly contract: RefNode;
  readonly items: readonly RigItemNode[];
  readonly span: Span;
}

// ---- appearances and assets ----------------------------------------------------------------

export interface PartNode {
  readonly name: Id;
  readonly geometry: RefNode;
  readonly attach: Id;
  readonly transforms: readonly TransformNode[];
  readonly span: Span;
}
export interface SublayerNode {
  readonly kind: "sublayer";
  readonly name: Id;
  readonly parts: readonly PartNode[];
  readonly span: Span;
}
export interface LayerNode {
  readonly name: Id;
  readonly priority: NumLit | null;
  readonly parts: readonly PartNode[];
  readonly sublayers: readonly SublayerNode[];
  readonly span: Span;
}
export type AppearanceItemNode =
  | { readonly kind: "rig"; readonly ref: RefNode; readonly span: Span }
  | { readonly kind: "based_on"; readonly ref: RefNode; readonly span: Span }
  | { readonly kind: "layer"; readonly layer: LayerNode; readonly span: Span }
  | {
      readonly kind: "replace_layer";
      readonly layer: LayerNode;
      readonly span: Span;
    }
  | { readonly kind: "remove_layer"; readonly name: Id; readonly span: Span };

export interface AppearanceNode {
  readonly kind: "appearance";
  readonly name: Id;
  readonly items: readonly AppearanceItemNode[];
  readonly span: Span;
}

export interface BoundsNode {
  readonly kind: "bounds" | "footprint";
  readonly from: Vec3Lit;
  readonly to: Vec3Lit;
  readonly span: Span;
}
export interface AssetNode {
  readonly kind: "asset";
  readonly name: Id;
  readonly appearance: RefNode;
  readonly bounds: readonly BoundsNode[];
  readonly span: Span;
}

// ---- poses and animations ------------------------------------------------------------------

export type PoseItemNode =
  | {
      readonly kind: "rotate" | "translate";
      readonly bone: Id;
      readonly value: Vec3Lit;
      readonly span: Span;
    }
  | {
      readonly kind: "target";
      readonly chain: Id;
      readonly space: SpaceName;
      readonly position: Vec3Lit;
      readonly span: Span;
    };

export interface PoseNode {
  readonly kind: "pose";
  readonly name: Id;
  readonly contract: RefNode;
  readonly items: readonly PoseItemNode[];
  readonly span: Span;
}

export interface KeyNode {
  readonly time: NumLit;
  readonly value: Vec3Lit;
  readonly span: Span;
}
export interface TrackNode {
  readonly kind: "rotate" | "translate" | "target";
  readonly target: Id;
  readonly space: SpaceName | null;
  readonly interpolation: Interp | null;
  readonly keys: readonly KeyNode[];
  readonly span: Span;
}
export type AnimationItemNode =
  | { readonly kind: "pose"; readonly ref: RefNode; readonly span: Span }
  | { readonly kind: "track"; readonly track: TrackNode; readonly span: Span }
  | {
      readonly kind: "event";
      readonly time: NumLit;
      readonly name: Id;
      readonly payload: string | null;
      readonly span: Span;
    };

export interface AnimationNode {
  readonly kind: "animation";
  readonly name: Id;
  readonly contract: RefNode;
  readonly duration: NumLit;
  readonly loop: { readonly value: boolean; readonly span: Span };
  readonly items: readonly AnimationItemNode[];
  readonly span: Span;
}

// ---- compositions --------------------------------------------------------------------------

export type InstanceItemNode =
  | { readonly kind: "transform"; readonly transform: TransformNode }
  | { readonly kind: "pose"; readonly ref: RefNode; readonly span: Span }
  | {
      readonly kind: "play";
      readonly clip: RefNode;
      readonly start: NumLit;
      readonly span: Span;
    }
  | {
      readonly kind: "align";
      readonly anchor: Id;
      readonly target: QualifiedNode;
      readonly span: Span;
    };

export interface InstanceNode {
  readonly kind: "instance";
  readonly name: Id;
  readonly asset: RefNode;
  readonly items: readonly InstanceItemNode[];
  readonly span: Span;
}

export type ConstraintNode =
  | {
      readonly kind: "follow";
      readonly chain: QualifiedNode;
      readonly target: QualifiedNode;
      readonly start: NumLit;
      readonly end: NumLit;
      readonly span: Span;
    }
  | {
      readonly kind: "plant";
      readonly chain: QualifiedNode;
      readonly start: NumLit;
      readonly end: NumLit;
      readonly span: Span;
    };

export interface CompositionNode {
  readonly kind: "composition";
  readonly name: Id;
  readonly durations: readonly {
    readonly value: NumLit;
    readonly span: Span;
  }[];
  readonly instances: readonly InstanceNode[];
  readonly constraints: readonly ConstraintNode[];
  readonly span: Span;
}

// ---- production profiles -------------------------------------------------------------------

export type LightingSpaceName = "world" | "asset" | "camera";

export type ProductionFieldNode =
  | {
      readonly kind: "projection";
      readonly value: "orthographic";
      readonly span: Span;
    }
  | { readonly kind: "elevation"; readonly value: NumLit; readonly span: Span }
  | { readonly kind: "directions"; readonly value: NumLit; readonly span: Span }
  | {
      readonly kind: "views";
      readonly views: readonly {
        readonly name: Id;
        readonly azimuth: NumLit;
        readonly span: Span;
      }[];
      readonly span: Span;
    }
  | {
      readonly kind: "pixels_per_unit";
      readonly value: NumLit;
      readonly span: Span;
    }
  | { readonly kind: "fps"; readonly value: NumLit; readonly span: Span }
  | {
      readonly kind: "depth_range";
      readonly min: NumLit;
      readonly max: NumLit;
      readonly span: Span;
    }
  | { readonly kind: "ambient"; readonly value: NumLit; readonly span: Span }
  | {
      readonly kind: "lighting_space";
      readonly value: LightingSpaceName;
      readonly span: Span;
    }
  | {
      readonly kind: "light";
      readonly direction: Vec3Lit;
      readonly intensity: NumLit;
      readonly span: Span;
    }
  | {
      readonly kind: "channels";
      readonly channels: readonly {
        readonly name: "color" | "depth";
        readonly span: Span;
      }[];
      readonly span: Span;
    };

export interface ProductionNode {
  readonly kind: "production";
  readonly name: Id;
  readonly fields: readonly ProductionFieldNode[];
  readonly span: Span;
}

export type DeclarationNode =
  | MaterialNode
  | PaletteNode
  | GeometryNode
  | ContractNode
  | RigNode
  | AppearanceNode
  | AssetNode
  | PoseNode
  | AnimationNode
  | CompositionNode
  | ProductionNode;

export type DeclarationKind = DeclarationNode["kind"];

export interface SyntaxDocument {
  readonly path: string;
  readonly imports: readonly ImportNode[];
  readonly declarations: readonly DeclarationNode[];
}
