// The one data-only boundary between trusted authoring code (evaluated by Bun) and every consumer,
// including the editor plugin: a versioned, JSON-safe bundle of typed declarations.
// The schemas are the single authority for both the runtime validation and the static types.
// Nothing here can carry executable code; unknown fields are rejected.

import { z } from "zod";

export const BUNDLE_VERSION = 1;

const name = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "must be an identifier");
/** Qualified declaration id: `<source>#<name>`. */
const ref = z
  .string()
  .regex(/^[^#\p{Cc}]+#[A-Za-z_][A-Za-z0-9_]*$/u, "must be <source>#<name>");
const num = z.number();
const int = z.number().int();
const vec3 = z.tuple([num, num, num]);
const int3 = z.tuple([int, int, int]);
const list = <T extends z.ZodType>(item: T) => z.array(item);
const color = z
  .string()
  .regex(/^#[0-9A-F]{6}$/, "must be #RRGGBB (upper case)");
/** A material declaration id, or an inline `#RRGGBB` literal. */
const materialRef = z.union([color, ref]);
const cellCm = z.union([z.literal(1), z.literal(10), z.literal(100)]);

const box = z.strictObject({ from: int3, to: int3 });
const axis = z.enum(["x", "y", "z"]);

const geometryOp = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("fill"),
    material: materialRef,
    box: box.optional(),
  }),
  z.strictObject({ op: z.literal("point"), material: materialRef, at: int3 }),
  z.strictObject({ op: z.literal("remove"), box: box.optional() }),
  z.strictObject({
    op: z.literal("replace"),
    from: materialRef,
    to: materialRef,
    box: box.optional(),
  }),
  z.strictObject({ op: z.literal("include"), geometry: ref, at: int3 }),
  z.strictObject({
    op: z.literal("repeat"),
    box,
    offset: int3,
    count: int,
  }),
  z.strictObject({ op: z.literal("mirror"), box, axis, at: num }),
  z.strictObject({
    op: z.literal("slices"),
    axis,
    slices: list(
      z.strictObject({
        from: int,
        to: int,
        rows: list(z.string()),
      }),
    ),
  }),
]);

const material = z.strictObject({
  kind: z.literal("material"),
  id: ref,
  color,
  recolorable: z.boolean().optional(),
});

const geometry = z.strictObject({
  kind: z.literal("geometry"),
  id: ref,
  size: int3,
  cellCm,
  originCm: int3.optional(),
  palette: z.record(z.string().length(1), materialRef).optional(),
  operations: list(geometryOp),
});

const rigContract = z.strictObject({
  kind: z.literal("rig_contract"),
  id: ref,
  bones: list(z.strictObject({ name, parent: name.nullable().optional() })),
  anchors: list(z.strictObject({ name, bone: name })).optional(),
  chains: list(z.strictObject({ name, root: name, end: name })).optional(),
});

const rest = z.strictObject({
  name,
  position: vec3,
  rotation: vec3.optional(),
});

const rig = z.strictObject({
  kind: z.literal("rig"),
  id: ref,
  contract: ref,
  bones: list(rest),
  anchors: list(rest).optional(),
  chains: list(z.strictObject({ name, pole: vec3 })).optional(),
});

const part = z.strictObject({
  name,
  geometry: ref,
  attach: name,
  position: vec3.optional(),
  rotation: vec3.optional(),
  /** Owning physical component path ("" is the asset root); absent: the part is its own component. */
  component: z.string().optional(),
});
const layer = z.strictObject({
  name,
  priority: int,
  parts: list(part).optional(),
  sublayers: list(z.strictObject({ name, parts: list(part) })).optional(),
});
const appearance = z.strictObject({
  kind: z.literal("appearance"),
  id: ref,
  rig: ref,
  layers: list(layer),
});

const bounds = z.strictObject({ min: vec3, max: vec3 });
/** An authored region, carried by one bone: descriptive geometry, never occupancy. */
const region = z.strictObject({
  component: z.string(),
  id: name,
  kind: z.enum(["box", "planar_region", "face", "frame"]),
  role: name,
  bone: name,
  /** Region frame in the carrier bone's frame (meters, Euler degrees). */
  position: vec3,
  rotation: vec3,
  /** Meters in region axes: box [W,H,D], planar [width,height,0], frame [0,0,0]. */
  size: vec3,
  support: z.boolean().optional(),
});
const asset = z.strictObject({
  kind: z.literal("asset"),
  id: ref,
  appearance: ref,
  bounds: bounds.optional(),
  footprint: bounds.optional(),
  /** Component paths in authored preorder ("" is the root); absent: the root and every part. */
  components: list(z.string()).optional(),
  regions: list(region).optional(),
  /** Author-asserted compatibility set ids; opaque, never resolved. */
  compatibility: list(z.string()).optional(),
});

const space = z.enum(["local", "asset", "composition"]);

const pose = z.strictObject({
  kind: z.literal("pose"),
  id: ref,
  contract: ref,
  rotations: list(z.strictObject({ bone: name, value: vec3 })).optional(),
  translations: list(z.strictObject({ bone: name, value: vec3 })).optional(),
  targets: list(
    z.strictObject({
      chain: name,
      space,
      position: vec3,
      /** Desired rotation of the terminal frame, Euler degrees in `space`. */
      orientation: vec3.optional(),
      /** Source anchor on the chain's end bone that receives the full transform (with orientation). */
      anchor: name.optional(),
    }),
  ).optional(),
});

const key = z.strictObject({
  time: num,
  value: vec3,
  /** Target tracks only: desired rotation (Euler degrees in the track's space). */
  orientation: vec3.optional(),
});
const animation = z.strictObject({
  kind: z.literal("animation"),
  id: ref,
  contract: ref,
  duration: num,
  loop: z.boolean(),
  basePose: ref.optional(),
  sync: list(
    z.strictObject({
      set: z.string(),
      role: z.string(),
      startSeconds: num.optional(),
      position: vec3.optional(),
      rotationDegrees: vec3.optional(),
    }),
  ).optional(),
  tracks: list(
    z.strictObject({
      property: z.enum(["rotate", "translate", "target"]),
      target: name,
      space: space.optional(),
      interpolation: z.enum(["linear", "step"]).optional(),
      /** Oriented target tracks only: source anchor on the chain's end bone. */
      anchor: name.optional(),
      /** Rotate tracks only: the sampled rotation is raised to this quaternion power. */
      fraction: num.optional(),
      keys: list(key),
    }),
  ).optional(),
  events: list(
    z.strictObject({
      time: num,
      name,
      payload: z.string().optional(),
    }),
  ).optional(),
});

const anchorRef = z.strictObject({ instance: name, anchor: name });
const composition = z.strictObject({
  kind: z.literal("composition"),
  id: ref,
  duration: num.optional(),
  instances: list(
    z.strictObject({
      name,
      asset: ref,
      position: vec3.optional(),
      rotation: vec3.optional(),
      pose: ref.optional(),
      play: z.strictObject({ animation: ref, start: num }).optional(),
      align: z.strictObject({ anchor: name, target: anchorRef }).optional(),
    }),
  ),
  constraints: list(
    z.discriminatedUnion("kind", [
      z.strictObject({
        kind: z.literal("follow"),
        instance: name,
        chain: name,
        target: anchorRef,
        start: num,
        end: num,
        /** Oriented follow: the chain end's `anchor` mates with the target anchor frame. */
        orient: z
          .strictObject({
            anchor: name,
            /** Fixed target-anchor-local mating transform; default identity. */
            offset: z
              .strictObject({
                position: vec3.optional(),
                rotation: vec3.optional(),
              })
              .optional(),
          })
          .optional(),
      }),
      z.strictObject({
        kind: z.literal("plant"),
        instance: name,
        chain: name,
        start: num,
        end: num,
      }),
    ]),
  ).optional(),
});

/** One selected source of a binary map: a component subtree or one region, never both. */
const selector = z.strictObject({
  /** Composition instance; absent: every instance that has the named component or region. */
  instance: name.optional(),
  /** Component path relative to the asset root ("" is the whole instance), subtree included. */
  component: z.string().optional(),
  /** Region reference: `id` on the asset root, `component/path:id` below it. */
  region: z.string().optional(),
});
const spatial = z.strictObject({
  /** Explicit spatial sample times in seconds; absent: the visual frame times. */
  times: list(num).optional(),
  maps: list(
    z.strictObject({
      name,
      /** `ground`: metric X/Z grid; `sprite`: the production camera's pixel lattice. */
      space: z.enum(["ground", "sprite"]),
      /** Meters per cell (ground maps only). */
      cellSize: num.optional(),
      select: list(selector),
    }),
  ).optional(),
});

const production = z.strictObject({
  kind: z.literal("production"),
  id: ref,
  projection: z.literal("orthographic"),
  elevation: num.optional(),
  directions: int.optional(),
  views: list(z.strictObject({ name, azimuth: num })).optional(),
  orientations: list(z.strictObject({ name, rotation: vec3 })).optional(),
  pixelsPerUnit: num.optional(),
  fps: num.optional(),
  depthRange: z.tuple([num, num]).optional(),
  ambient: num.optional(),
  lightingSpace: z.enum(["world", "asset", "camera"]).optional(),
  lights: list(z.strictObject({ direction: vec3, intensity: num })).optional(),
  // optional: a spatial-only production has no image channels
  channels: z.array(z.enum(["color", "depth", "identity"])).optional(),
  spatial: spatial.optional(),
});

export const declarationSchema = z.discriminatedUnion("kind", [
  material,
  geometry,
  rigContract,
  rig,
  appearance,
  asset,
  pose,
  animation,
  composition,
  production,
]);

export const bundleSchema = z.strictObject({
  version: z.literal(BUNDLE_VERSION),
  /** Sources the bundle was selected from (informational, in selection order). */
  entries: z.array(z.string()),
  declarations: z.array(declarationSchema),
});

export type Declarations = z.infer<typeof declarationSchema>;
export type DeclarationKind = Declarations["kind"];
export type InputOf<K extends DeclarationKind> = Extract<
  Declarations,
  { kind: K }
>;
export type Bundle = z.infer<typeof bundleSchema>;
export type GeometryOp = z.infer<typeof geometryOp>;
export type PartInput = z.infer<typeof part>;
export type LayerInput = z.infer<typeof layer>;
