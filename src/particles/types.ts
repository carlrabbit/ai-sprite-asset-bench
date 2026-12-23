// The data-only boundary of visual-only voxel particles: the resolved closure of one particle visual
// or effect plus its particle profile. Everything is explicit (defaults filled), concrete and
// finite: meters, seconds, degrees, sRGB "#RRGGBB". No functions, paths to evaluate, native keys or
// physical fields. The schema is the single authority for runtime validation and static types.

import { z } from "zod";

export const PARTICLE_BUNDLE_VERSION = 1;

/** Any finite number; a calculation that leaves the double range is refused where it happens. */
const num = z.number();
const nonNegative = num.min(0);
const positive = num.gt(0);
const unit = num.min(0).max(1);
const count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const name = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "must be an identifier");
const id = z.string().min(1);
const vec3 = z.tuple([num, num, num]);
const quat = z.tuple([num, num, num, num]);
const color = z
  .string()
  .regex(/^#[0-9A-F]{6}$/, "must be #RRGGBB (upper case)");
const interpolation = z.enum(["linear", "step"]);

const scalarRange = z.strictObject({ min: num, max: num });
const vectorRange = z.strictObject({ min: vec3, max: vec3 });
const numberTrack = z.strictObject({
  interpolation,
  keys: z.array(z.tuple([num, num])).min(1),
});

/** Source provenance and configured variant of a definition. */
const identity = {
  definitionId: id,
  variantId: id,
  config: z.record(z.string(), z.json()),
};

const visual = z.strictObject({
  ...identity,
  size: z.tuple([positive, positive, positive]),
  color,
  opacity: unit,
});

const spawn = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("point"), position: vec3 }),
  z.strictObject({ kind: z.literal("line"), from: vec3, to: vec3 }),
  z.strictObject({
    kind: z.literal("rect"),
    origin: vec3,
    edgeU: vec3,
    edgeV: vec3,
  }),
  z.strictObject({ kind: z.literal("box"), min: vec3, max: vec3 }),
]);

const emitter = z.strictObject({
  ...identity,
  visuals: z.array(z.strictObject({ variantId: id, weight: positive })).min(1),
  duration: nonNegative,
  rate: numberTrack,
  activation: z.array(z.tuple([num, z.boolean()])).min(1),
  direction: z.strictObject({
    interpolation,
    keys: z.array(z.tuple([num, quat])).min(1),
  }),
  bursts: z.array(z.strictObject({ t: nonNegative, count })),
  repeat: z.strictObject({
    count: z.union([count.min(1), z.literal("infinite")]),
    period: positive.nullable(),
  }),
  spawn,
  lifetime: z.strictObject({ min: positive, max: positive }),
  velocity: vectorRange,
  acceleration: vec3,
  rotation: vectorRange,
  angularVelocity: vectorRange,
  scale: scalarRange,
  opacity: scalarRange,
  colorOverride: color.nullable(),
  curves: z.strictObject({
    scale: numberTrack,
    opacity: numberTrack,
    color: z
      .strictObject({
        interpolation,
        keys: z.array(z.tuple([unit, color])).min(1),
      })
      .nullable(),
  }),
  space: z.enum(["independent", "attached"]),
});

const attachment = z.union([
  z.strictObject({ instance: name, anchor: name }),
  z.strictObject({ instance: name, root: z.literal(true) }),
]);

const effect = z.strictObject({
  ...identity,
  seed: z.number().int().min(Number.MIN_SAFE_INTEGER),
  /** Logical preview/attachment context; never a native project key. */
  context: z
    .strictObject({
      kind: z.enum(["asset", "composition"]),
      id,
      animation: id.optional(),
      pose: id.optional(),
    })
    .nullable(),
  emitters: z.array(
    z.strictObject({
      name,
      variantId: id,
      start: nonNegative,
      position: vec3,
      rotation: vec3,
      attachment: attachment.nullable(),
    }),
  ),
});

const profile = z.strictObject({
  id,
  projection: z.literal("orthographic"),
  elevation: num.min(-90).max(90),
  pixelsPerUnit: positive,
  fps: positive,
  ambient: nonNegative,
  lightingSpace: z.enum(["world", "asset", "camera"]),
  lights: z.array(z.strictObject({ direction: vec3, intensity: nonNegative })),
  views: z.array(z.strictObject({ name, azimuth: num })).min(1),
  orientations: z.array(z.strictObject({ name, rotation: vec3 })).min(1),
});

export const targetSchema = z.strictObject({
  kind: z.enum(["particle_visual", "particle_effect"]),
  variantId: id,
});

export const particleBundleSchema = z.strictObject({
  version: z.literal(PARTICLE_BUNDLE_VERSION),
  target: targetSchema,
  profile,
  visuals: z.array(visual),
  emitters: z.array(emitter),
  effects: z.array(effect),
});

export type ParticleBundle = z.infer<typeof particleBundleSchema>;
export type ParticleTarget = z.infer<typeof targetSchema>;
export type ResolvedVisual = z.infer<typeof visual>;
export type ResolvedEmitter = z.infer<typeof emitter>;
export type ResolvedEffect = z.infer<typeof effect>;
export type ResolvedEmitterInstance = ResolvedEffect["emitters"][number];
export type ResolvedAttachment = z.infer<typeof attachment>;
export type ResolvedParticleProfile = z.infer<typeof profile>;
export type ResolvedSpawn = z.infer<typeof spawn>;
export type NumberTrack = z.infer<typeof numberTrack>;

export class ParticleError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ParticleError";
  }
}

/** Ordered unique keys from 0 to `end`; a single key at 0 is a constant. */
export function keyProblem(
  keys: readonly (readonly [number, unknown])[],
  end: number,
): string | null {
  const first = keys[0]?.[0];
  if (first !== 0) return "the first key must be at 0 (no extrapolation)";
  for (let i = 1; i < keys.length; i++)
    if (!((keys[i]?.[0] as number) > (keys[i - 1]?.[0] as number)))
      return `keys must be strictly increasing (key ${i} at ${keys[i]?.[0]})`;
  const last = keys[keys.length - 1]?.[0] as number;
  if (last > end) return `key at ${last} is outside [0, ${end}]`;
  if (keys.length > 1 && last !== end)
    return `a nonconstant track needs a key at ${end} (no extrapolation)`;
  return null;
}

/** Cross-reference and range rules the structural schema cannot express. */
function consistency(b: ParticleBundle): string[] {
  const problems: string[] = [];
  const unique = <T extends { variantId: string }>(
    list: readonly T[],
    what: string,
  ): Map<string, T> => {
    const out = new Map<string, T>();
    for (const x of list) {
      if (out.has(x.variantId))
        problems.push(`duplicate ${what} variant '${x.variantId}'`);
      out.set(x.variantId, x);
    }
    return out;
  };
  const visuals = unique(b.visuals, "visual");
  const emitters = unique(b.emitters, "emitter");
  const effects = unique(b.effects, "effect");
  if (b.target.kind === "particle_visual") {
    if (!visuals.has(b.target.variantId))
      problems.push(`target visual '${b.target.variantId}' is not declared`);
  } else if (!effects.has(b.target.variantId))
    problems.push(`target effect '${b.target.variantId}' is not declared`);
  for (const e of b.emitters) {
    const at = `emitter '${e.variantId}'`;
    for (const v of e.visuals)
      if (!visuals.has(v.variantId))
        problems.push(`${at}: unknown visual '${v.variantId}'`);
    const d = e.duration;
    for (const [field, keys] of [
      ["rate", e.rate.keys],
      ["activation", e.activation],
      ["direction", e.direction.keys],
    ] as const) {
      const p = keyProblem(keys, d);
      if (p) problems.push(`${at}.${field}: ${p}`);
    }
    if (e.rate.keys.some(([, v]) => v < 0))
      problems.push(`${at}.rate: rates must not be negative`);
    if (
      d === 0 &&
      (e.rate.keys.length > 1 ||
        e.rate.keys[0]?.[1] !== 0 ||
        e.activation.length > 1 ||
        e.direction.keys.length > 1)
    )
      problems.push(
        `${at}: a duration-zero emitter takes only bursts (rate 0, static activation and direction)`,
      );
    for (const x of e.bursts)
      if (d === 0 ? x.t !== 0 : !(x.t < d))
        problems.push(
          `${at}.bursts: a burst at ${x.t} is outside ${d === 0 ? "t=0" : `[0, ${d})`}`,
        );
    for (const [field, r] of [
      ["lifetime", e.lifetime],
      ["scale", e.scale],
      ["opacity", e.opacity],
    ] as const)
      if (!(r.min <= r.max)) problems.push(`${at}.${field}: min exceeds max`);
    for (const [field, r] of [
      ["velocity", e.velocity],
      ["rotation", e.rotation],
      ["angularVelocity", e.angularVelocity],
    ] as const)
      if (r.min.some((v, i) => v > (r.max[i] as number)))
        problems.push(`${at}.${field}: min exceeds max`);
    if (!(e.scale.min > 0)) problems.push(`${at}.scale: must be positive`);
    if (e.opacity.min < 0 || e.opacity.max > 1)
      problems.push(`${at}.opacity: must be within [0, 1]`);
    for (const [field, keys] of [
      ["curves.scale", e.curves.scale.keys],
      ["curves.opacity", e.curves.opacity.keys],
      ["curves.color", e.curves.color?.keys],
    ] as const) {
      if (!keys) continue;
      const p = keyProblem(keys, 1);
      if (p) problems.push(`${at}.${field}: ${p}`);
    }
    if (e.curves.scale.keys.some(([, v]) => v < 0))
      problems.push(`${at}.curves.scale: scale must not be negative`);
    if (e.curves.opacity.keys.some(([, v]) => v < 0 || v > 1))
      problems.push(`${at}.curves.opacity: opacity must be within [0, 1]`);
    const s = e.spawn;
    if (s.kind === "box" && s.min.some((v, i) => v > (s.max[i] as number)))
      problems.push(`${at}.spawn: box min exceeds max`);
    if (s.kind === "line" && s.from.every((v, i) => v === s.to[i]))
      problems.push(`${at}.spawn: a line needs distinct ends (use a point)`);
    if (s.kind === "rect") {
      const [a, c] = [s.edgeU, s.edgeV];
      // of unit edges, so that very long or short edges neither overflow nor vanish
      const unitOf = (v: readonly [number, number, number]) => {
        const largest = Math.max(...v.map(Math.abs));
        const w = v.map((x) => x / (largest || 1));
        const length = Math.hypot(...w) || 1;
        return w.map((x) => x / length) as [number, number, number];
      };
      const [p, q] = [unitOf(a), unitOf(c)];
      const cross = Math.hypot(
        p[1] * q[2] - p[2] * q[1],
        p[2] * q[0] - p[0] * q[2],
        p[0] * q[1] - p[1] * q[0],
      );
      if (!(cross > 1e-12))
        problems.push(
          `${at}.spawn: rectangle edges must be independent (not zero or parallel)`,
        );
    }
    const r = e.repeat;
    if (r.count !== 1 && r.period === null)
      problems.push(`${at}.repeat: more than one cycle needs a period`);
    if (r.period !== null && r.period < d)
      problems.push(`${at}.repeat: the period must be at least the duration`);
  }
  for (const f of b.effects) {
    const at = `effect '${f.variantId}'`;
    const names = new Set<string>();
    for (const i of f.emitters) {
      if (names.has(i.name))
        problems.push(`${at}: emitter instance '${i.name}' is used twice`);
      names.add(i.name);
      const e = emitters.get(i.variantId);
      if (!e) problems.push(`${at}: unknown emitter '${i.variantId}'`);
      if (i.attachment && !f.context)
        problems.push(
          `${at}.${i.name}: an attachment needs the effect to name a context`,
        );
    }
  }
  const p = b.profile;
  for (const [what, list] of [
    ["view", p.views],
    ["orientation", p.orientations],
  ] as const)
    if (new Set(list.map((x) => x.name)).size !== list.length)
      problems.push(`profile: ${what} names must be distinct`);
  return problems;
}

/** Validate untrusted resolved data; throws `ParticleError` naming the first problems. */
export function parseParticleBundle(input: unknown): ParticleBundle {
  const r = particleBundleSchema.safeParse(input);
  if (!r.success)
    throw new ParticleError(
      "particle.invalid-bundle",
      r.error.issues
        .slice(0, 5)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; "),
    );
  const problems = consistency(r.data);
  if (problems.length)
    throw new ParticleError(
      "particle.invalid-bundle",
      problems.slice(0, 5).join("; "),
    );
  return r.data;
}
