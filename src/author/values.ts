// Typed source declarations for geometry, materials, rigs, appearance, motion, composition and
// production. Plain immutable data: references are the referenced definition objects themselves.

import type { InputOf } from "../domain/declarations";
import { tagOrigin } from "./origin";
import type { ModelRef } from "./physical";

type V3 = readonly [number, number, number];
export type Vec3 = V3;

export interface Def<K extends string> {
  readonly $def: K;
  /** Local logical name; unique inside one selected source. */
  readonly key: string;
}

const def = <K extends string, F extends object>(
  kind: K,
  fields: F,
): F & { readonly $def: K } => {
  const value = { $def: kind, ...fields };
  tagOrigin(value);
  return Object.freeze(value);
};

export const isDef = (v: unknown): v is Def<string> =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as { $def?: unknown }).$def === "string";

// ---- materials -------------------------------------------------------------------------------

export interface MaterialDef extends Def<"material"> {
  readonly color: string;
  /**
   * The consumer may tint this material at runtime (multiplied in linear color space). Only a
   * white (#FFFFFF) material may declare it, and its surface detail must stay neutral gray.
   */
  readonly recolorable?: boolean;
}
export const material = (
  key: string,
  color: string,
  options?: { readonly recolorable?: boolean },
): MaterialDef =>
  def("material", {
    key,
    color: color.toUpperCase(),
    ...(options?.recolorable ? { recolorable: true } : {}),
  });

/** A named material slot, assigned by the model that uses the geometry. */
export interface SlotRef {
  readonly $slot: string;
}
export const slot = (name: string): SlotRef => Object.freeze({ $slot: name });
export const isSlot = (v: unknown): v is SlotRef =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as { $slot?: unknown }).$slot === "string";

/**
 * A material: a typed material, a `#RRGGBB` literal, a slot, or (inside library-backed physical
 * models) a library reference such as `material.oak` or `palette.shop:floor`.
 */
export type MaterialInput = MaterialDef | SlotRef | string;

// ---- geometry --------------------------------------------------------------------------------

/** Inclusive cell box. */
export interface CellBox {
  readonly from: V3;
  readonly to: V3;
}
export type Axis = "x" | "y" | "z";

export type Operation =
  | {
      readonly op: "fill";
      readonly material: MaterialInput;
      readonly box?: CellBox;
    }
  | {
      readonly op: "point";
      readonly material: MaterialInput;
      readonly at: V3;
    }
  | { readonly op: "remove"; readonly box?: CellBox }
  | {
      readonly op: "replace";
      readonly from: MaterialInput;
      readonly to: MaterialInput;
      readonly box?: CellBox;
    }
  | { readonly op: "include"; readonly geometry: GeometryDef; readonly at: V3 }
  | {
      readonly op: "repeat";
      readonly box: CellBox;
      readonly offset: V3;
      readonly count: number;
    }
  | {
      readonly op: "mirror";
      readonly box: CellBox;
      readonly axis: Axis;
      readonly at: number;
    }
  | {
      readonly op: "slices";
      readonly axis: Axis;
      readonly slices: readonly {
        readonly from: number;
        readonly to: number;
        readonly rows: readonly string[];
      }[];
    };

export const fill = (material: MaterialInput, box?: CellBox): Operation => ({
  op: "fill",
  material,
  ...(box ? { box } : {}),
});
export const point = (material: MaterialInput, at: V3): Operation => ({
  op: "point",
  material,
  at,
});
export const remove = (box?: CellBox): Operation => ({
  op: "remove",
  ...(box ? { box } : {}),
});
export const replace = (
  from: MaterialInput,
  to: MaterialInput,
  box?: CellBox,
): Operation => ({ op: "replace", from, to, ...(box ? { box } : {}) });
export const include = (
  geometry: GeometryDef,
  at: V3 = [0, 0, 0],
): Operation => ({ op: "include", geometry, at });
export const repeat = (box: CellBox, offset: V3, count: number): Operation => ({
  op: "repeat",
  box,
  offset,
  count,
});
export const mirror = (box: CellBox, axis: Axis, at: number): Operation => ({
  op: "mirror",
  box,
  axis,
  at,
});

/**
 * A text voxel map. Leading and trailing blank lines are dropped and the common indentation is
 * removed; every remaining character (including `.`, empty) is a cell.
 */
export function mapRows(map: string | readonly string[]): string[] {
  if (typeof map !== "string") return [...map];
  const lines = map.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length && lines[0]?.trim() === "") lines.shift();
  while (lines.length && lines[lines.length - 1]?.trim() === "") lines.pop();
  const indent = Math.min(
    ...lines
      .filter((l) => l.trim() !== "")
      .map((l) => l.length - l.trimStart().length),
  );
  return lines.map((l) => l.slice(indent).trimEnd());
}

/** The same map on every slice of an inclusive range along `axis`. */
export const slices = (
  axis: Axis,
  range: number | readonly [number, number],
  map: string | readonly string[],
): Operation => {
  const [from, to] = typeof range === "number" ? [range, range] : range;
  return {
    op: "slices",
    axis,
    slices: [{ from, to, rows: mapRows(map) }],
  };
};

export interface GeometryDef extends Def<"geometry"> {
  readonly size: V3;
  /** Edge length of one cell. */
  readonly cellCm: 1 | 10 | 100;
  readonly originCm?: V3;
  readonly palette?: Readonly<Record<string, MaterialInput>>;
  readonly operations: readonly Operation[];
}
export const geometry = (g: Omit<GeometryDef, "$def">): GeometryDef =>
  def("geometry", g);

// ---- rigs ------------------------------------------------------------------------------------

type Body<K extends Parameters<typeof def>[0], T> = Omit<T, "kind" | "id"> & {
  readonly key: string;
  readonly $def?: K;
};

export interface RigContractDef extends Def<"rig_contract"> {
  readonly bones: InputOf<"rig_contract">["bones"];
  readonly anchors?: InputOf<"rig_contract">["anchors"];
  readonly chains?: InputOf<"rig_contract">["chains"];
}
export const rigContract = (
  c: Body<"rig_contract", InputOf<"rig_contract">>,
): RigContractDef => def("rig_contract", c);

export interface RigDef extends Def<"rig"> {
  readonly contract: RigContractDef;
  readonly bones: InputOf<"rig">["bones"];
  readonly anchors?: InputOf<"rig">["anchors"];
  readonly chains?: InputOf<"rig">["chains"];
}
export const rig = (r: Omit<RigDef, "$def">): RigDef => def("rig", r);

// ---- appearance and assets -------------------------------------------------------------------

export interface Part {
  readonly name: string;
  readonly geometry: GeometryDef;
  readonly attach: string;
  readonly position?: V3;
  readonly rotation?: V3;
  /** Owning physical component path; lowering sets it, hand-declared parts may omit it. */
  readonly component?: string;
}
export const part = (
  name: string,
  geometry: GeometryDef,
  at: {
    attach: string;
    position?: V3;
    rotation?: V3;
    component?: string;
  },
): Part => ({ name, geometry, ...at });

export interface Sublayer {
  readonly name: string;
  readonly parts: readonly Part[];
}
export const sublayer = (name: string, parts: readonly Part[]): Sublayer => ({
  name,
  parts,
});
export interface Layer {
  readonly name: string;
  readonly priority: number;
  readonly parts?: readonly Part[];
  readonly sublayers?: readonly Sublayer[];
}
export const layer = (
  name: string,
  priority: number,
  parts: readonly Part[],
  sublayers?: readonly Sublayer[],
): Layer => ({
  name,
  priority,
  ...(parts.length ? { parts } : {}),
  ...(sublayers ? { sublayers } : {}),
});

export interface AppearanceDef extends Def<"appearance"> {
  readonly rig: RigDef;
  readonly layers: readonly Layer[];
}
export const appearance = (a: Omit<AppearanceDef, "$def">): AppearanceDef =>
  def("appearance", a);

export interface AssetDef extends Def<"asset"> {
  readonly appearance: AppearanceDef;
  readonly bounds?: { readonly min: V3; readonly max: V3 };
  readonly footprint?: { readonly min: V3; readonly max: V3 };
  /** Author-asserted compatibility set ids (see `PhysicalAssetDef.compatibility`). */
  readonly compatibility?: readonly string[];
  /** Component paths and carried regions; lowering sets these for physical assets. */
  readonly components?: InputOf<"asset">["components"];
  readonly regions?: InputOf<"asset">["regions"];
}
export const asset = (a: Omit<AssetDef, "$def">): AssetDef => def("asset", a);

// ---- motion ----------------------------------------------------------------------------------

export interface PoseDef extends Def<"pose"> {
  readonly contract: RigContractDef;
  readonly rotations?: InputOf<"pose">["rotations"];
  readonly translations?: InputOf<"pose">["translations"];
  readonly targets?: InputOf<"pose">["targets"];
}
export const pose = (p: Omit<PoseDef, "$def">): PoseDef => def("pose", p);

export type Track = NonNullable<InputOf<"animation">["tracks"]>[number];
export type KeyInput = readonly [time: number, value: V3];
type Interpolation = "linear" | "step";

const track = (
  property: Track["property"],
  target: string,
  keys: readonly KeyInput[],
  extra: { space?: Track["space"]; interpolation?: Interpolation } = {},
): Track => ({
  property,
  target,
  ...extra,
  keys: keys.map(([time, value]) => ({ time, value: [...value] })),
});
export const rotate = (
  bone: string,
  keys: readonly KeyInput[],
  o?: { interpolation?: Interpolation },
): Track => track("rotate", bone, keys, o);
export const translate = (
  bone: string,
  keys: readonly KeyInput[],
  o?: { interpolation?: Interpolation },
): Track => track("translate", bone, keys, o);
export const reach = (
  chain: string,
  space: "local" | "asset" | "composition",
  keys: readonly KeyInput[],
  o?: { interpolation?: Interpolation },
): Track => track("target", chain, keys, { space, ...o });

/** A full-transform key: position and terminal rotation (Euler degrees), both in the target space. */
export type PoseKeyInput = readonly [
  time: number,
  position: V3,
  orientation: V3,
];
/**
 * Like `reach`, but every key also gives the desired rotation. With `anchor` (an anchor on the
 * chain's end bone) the full transform applies to that anchor, otherwise to the end pivot.
 */
export const orientedReach = (
  chain: string,
  space: "local" | "asset" | "composition",
  keys: readonly PoseKeyInput[],
  o?: { anchor?: string; interpolation?: Interpolation },
): Track => ({
  property: "target",
  target: chain,
  space,
  ...(o?.anchor ? { anchor: o.anchor } : {}),
  ...(o?.interpolation ? { interpolation: o.interpolation } : {}),
  keys: keys.map(([time, value, orientation]) => ({
    time,
    value: [...value],
    orientation: [...orientation],
  })),
});

/**
 * One participation of a motion in an authored interaction. Participants sharing `set` are meant
 * to be played on one interaction timeline: the clip's local time 0 is shared time
 * `startSeconds`, and `position` / `rotationDegrees` place the participant's asset origin in the
 * shared interaction frame. An author assertion: contact and visual agreement are not verified.
 */
export interface SyncMembership {
  /** Stable opaque interaction id. */
  readonly set: string;
  /** Stable opaque participant role inside the set. */
  readonly role: string;
  /** Shared time of the clip's local time 0; default 0. */
  readonly startSeconds?: number;
  /** Meters; default the shared origin. */
  readonly position?: V3;
  /** Euler degrees; default no turn. */
  readonly rotationDegrees?: V3;
}

export interface AnimationDef extends Def<"animation"> {
  readonly contract: RigContractDef;
  readonly duration: number;
  readonly loop: boolean;
  readonly basePose?: PoseDef;
  readonly tracks?: readonly Track[];
  readonly events?: InputOf<"animation">["events"];
  readonly sync?: readonly SyncMembership[];
}
export const animation = (a: Omit<AnimationDef, "$def">): AnimationDef =>
  def("animation", a);

// ---- composition -----------------------------------------------------------------------------

/**
 * A physical model published as its own asset, optionally articulated: selected component subtrees
 * are bound to joints of a concrete rig and authored frame regions become rig anchors. It is not a
 * declaration itself; the selection step lowers it to `authoring#<key>`.
 */
export interface PhysicalAssetDef extends Def<"physical"> {
  /** A library model id, typed model or configured use (see `ModelRef`). */
  readonly model: ModelRef;
  readonly parameters?: Readonly<Record<string, unknown>>;
  readonly variant?: string;
  /** Concrete rig of the articulated asset. Absent: a static asset on a single root bone. */
  readonly rig?: RigDef;
  /**
   * Component path below the asset root (`""` is the root, `door/leaf` a grandchild, `bolts.0` a
   * placed child) to bone name. A component and its descendants follow the closest bound
   * ancestor; unbound components follow the contract root.
   */
  readonly bindings?: Readonly<Record<string, string>>;
  /**
   * Rig anchor name (declared by the contract) to an authored frame region: `id` of the root or
   * `component/path:id`. The region's component must follow the anchor's bone.
   */
  readonly anchors?: Readonly<Record<string, string>>;
  /**
   * Author-asserted compatibility set ids (stable opaque strings), published per instance. Sharing
   * an id declares that the assets are meant to be combined; nothing is verified or inferred, and
   * sharing none means only that no compatibility was declared.
   */
  readonly compatibility?: readonly string[];
}
export const physicalAsset = (
  a: Omit<PhysicalAssetDef, "$def">,
): PhysicalAssetDef => def("physical", a);

export interface Instance {
  readonly name: string;
  readonly asset: AssetDef | PhysicalAssetDef;
  readonly position?: V3;
  readonly rotation?: V3;
  readonly pose?: PoseDef;
  readonly play?: {
    readonly animation: AnimationDef;
    readonly start: number;
  };
  readonly align?: {
    readonly anchor: string;
    readonly target: { readonly instance: string; readonly anchor: string };
  };
}
export const instance = (
  name: string,
  asset: AssetDef | PhysicalAssetDef,
  o: Omit<Instance, "name" | "asset"> = {},
): Instance => ({ name, asset, ...o });

export type Constraint = NonNullable<
  InputOf<"composition">["constraints"]
>[number];
export const follow = (
  instance: string,
  chain: string,
  target: { instance: string; anchor: string },
  start: number,
  end: number,
  /** Oriented follow: the chain end's `anchor` mates with the target anchor frame. */
  orient?: {
    readonly anchor: string;
    readonly offset?: { readonly position?: V3; readonly rotation?: V3 };
  },
): Constraint => ({
  kind: "follow",
  instance,
  chain,
  target,
  start,
  end,
  ...(orient ? { orient: orient as never } : {}),
});
export const plant = (
  instance: string,
  chain: string,
  start: number,
  end: number,
): Constraint => ({ kind: "plant", instance, chain, start, end });

export interface CompositionDef extends Def<"composition"> {
  readonly duration?: number;
  readonly instances: readonly Instance[];
  readonly constraints?: readonly Constraint[];
}
export const composition = (c: Omit<CompositionDef, "$def">): CompositionDef =>
  def("composition", c);

// ---- production ------------------------------------------------------------------------------

export type ProductionDef = Def<"production"> &
  Omit<InputOf<"production">, "kind" | "id" | "projection"> & {
    readonly projection?: "orthographic";
  };
export const production = (p: Omit<ProductionDef, "$def">): ProductionDef =>
  def("production", p) as ProductionDef;

export type DomainDef =
  | MaterialDef
  | GeometryDef
  | RigContractDef
  | RigDef
  | AppearanceDef
  | AssetDef
  | PoseDef
  | AnimationDef
  | CompositionDef
  | ProductionDef;

export const DOMAIN_KINDS: ReadonlySet<string> = new Set([
  "material",
  "geometry",
  "rig_contract",
  "rig",
  "appearance",
  "asset",
  "pose",
  "animation",
  "composition",
  "production",
]);

/** One joint of a rig authored in rest coordinates: name, parent (null: root), position in cm. */
export type JointRow = readonly [name: string, parent: string | null, cm: V3];

/**
 * A contract and a concrete rig from joint positions given once, in the rest coordinates of the
 * assembly (cm). Bone positions are the parent offsets in meters, rest orientations are identity.
 * Anchor positions are bone-local meters; an anchor without a position is declared by the contract
 * only, to be filled by the physical asset from an authored frame region. Poles are asset-space m.
 */
export function jointRig(spec: {
  readonly key: string;
  readonly joints: readonly JointRow[];
  readonly anchors?: readonly {
    readonly name: string;
    readonly bone: string;
    readonly position?: V3;
  }[];
  readonly chains?: readonly {
    readonly name: string;
    readonly root: string;
    readonly end: string;
    readonly pole: V3;
  }[];
}): RigDef {
  const at = new Map(spec.joints.map(([name, , cm]) => [name, cm]));
  const offset = (name: string, parent: string | null): V3 => {
    const own = at.get(name) as V3;
    const base = parent === null ? ([0, 0, 0] as const) : at.get(parent);
    if (!base)
      throw new Error(`joint '${name}' has unknown parent '${parent}'`);
    return [
      (own[0] - base[0]) / 100,
      (own[1] - base[1]) / 100,
      (own[2] - base[2]) / 100,
    ];
  };
  const contract = rigContract({
    key: `${spec.key}_contract`,
    bones: spec.joints.map(([name, parent]) =>
      parent === null ? { name } : { name, parent },
    ),
    anchors: (spec.anchors ?? []).map((a) => ({ name: a.name, bone: a.bone })),
    chains: (spec.chains ?? []).map((c) => ({
      name: c.name,
      root: c.root,
      end: c.end,
    })),
  });
  return rig({
    key: `${spec.key}_rig`,
    contract,
    bones: spec.joints.map(([name, parent]) => ({
      name,
      position: [...offset(name, parent)] as [number, number, number],
    })),
    anchors: (spec.anchors ?? []).flatMap((a) =>
      a.position
        ? [
            {
              name: a.name,
              position: [...a.position] as [number, number, number],
            },
          ]
        : [],
    ),
    chains: (spec.chains ?? []).map((c) => ({
      name: c.name,
      pole: [...c.pole] as [number, number, number],
    })),
  });
}
