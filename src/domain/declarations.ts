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
const asset = z.strictObject({
  kind: z.literal("asset"),
  id: ref,
  appearance: ref,
  bounds: bounds.optional(),
  footprint: bounds.optional(),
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

const production = z.strictObject({
  kind: z.literal("production"),
  id: ref,
  projection: z.literal("orthographic"),
  elevation: num,
  directions: int.optional(),
  views: list(z.strictObject({ name, azimuth: num })).optional(),
  orientations: list(z.strictObject({ name, rotation: vec3 })).optional(),
  pixelsPerUnit: num,
  fps: num,
  depthRange: z.tuple([num, num]),
  ambient: num.optional(),
  lightingSpace: z.enum(["world", "asset", "camera"]).optional(),
  lights: list(z.strictObject({ direction: vec3, intensity: num })).optional(),
  channels: z.array(z.enum(["color", "depth"])),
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
