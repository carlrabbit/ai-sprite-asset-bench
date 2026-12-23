// Deterministic absolute-time evaluation of a resolved effect: a pure function of the data, the
// scene time and the exact attachment frames. It is a reference evaluator, not a game runtime.
//
//   p(a) = p0 + v a + g a^2 / 2        R(a) = R0 * axisAngle(omega/|omega|, |omega| a)
//   independent: F(birth) * E          attached: F(now) * E

import {
  eulerMatrix,
  type Mat3,
  mulMat,
  mulVec,
  type Quat,
  type Vec3,
} from "../domain/math";
import { linearToSrgb, srgbToLinear } from "../preview/lighting";
import { apply, type Frame } from "../realize/frames";
import { quatMatrix, slerp } from "../realize/motion";
import { between, draw } from "./random";
import {
  type Birth,
  birthsIn,
  type Cycle,
  cycleOf,
  emitterHorizon,
  sampleTrack,
} from "./schedule";
import {
  type ParticleBundle,
  ParticleError,
  type ResolvedAttachment,
  type ResolvedEffect,
  type ResolvedEmitter,
  type ResolvedEmitterInstance,
  type ResolvedSpawn,
  type ResolvedVisual,
} from "./types";

export type { Frame };

/** The exact scene frame of an attachment point at one time. */
export type FrameProvider = (
  attachment: ResolvedAttachment,
  time: number,
) => Frame;

export const attachmentKey = (a: ResolvedAttachment): string =>
  JSON.stringify([a.instance, "root" in a ? null : a.anchor]);

export interface Particle {
  /** Canonical birth identity: [effect, occurrence, emitter, cycle, stream, ordinal]. */
  readonly id: string;
  readonly emitter: string;
  readonly visual: string;
  readonly birth: number;
  readonly death: number;
  readonly age: number;
  readonly center: Vec3;
  readonly rotation: Mat3;
  /** Side lengths in meters. */
  readonly size: Vec3;
  readonly scale: number;
  /** Linear-light color and its sRGB bytes. */
  readonly color: Vec3;
  readonly colorSrgb: string;
  /** visual base opacity * birth opacity * curve. */
  readonly opacity: number;
  /** Multiplier for a sprite whose alpha already encodes the base opacity: birth * curve. */
  readonly spriteOpacity: number;
}

interface Prepared {
  readonly instance: ResolvedEmitterInstance;
  readonly emitter: ResolvedEmitter;
  readonly cycle: Cycle;
  readonly local: Frame;
  readonly weights: number;
}

export interface Evaluator {
  readonly effect: ResolvedEffect;
  /** Horizon of the finite effect, or null when an emitter repeats without bound. */
  readonly horizon: number | null;
  /** Attachment/time pairs `at(time)` will ask its frame provider for. */
  frameRequests(
    time: number,
    occurrence: string,
  ): { readonly attachment: ResolvedAttachment; readonly time: number }[];
  /** Every particle alive at `time`, in emitter instance order, then cycle and birth order. */
  at(time: number, occurrence: string, frames?: FrameProvider): Particle[];
}

const hex = (c: string): Vec3 => [
  Number.parseInt(c.slice(1, 3), 16),
  Number.parseInt(c.slice(3, 5), 16),
  Number.parseInt(c.slice(5, 7), 16),
];
export const linearColor = (c: string): Vec3 => {
  const [r, g, b] = hex(c);
  return [srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255)];
};
export const srgbHex = (linear: Vec3): string =>
  `#${linear
    .map((v) =>
      Math.round(linearToSrgb(Math.min(1, Math.max(0, v))) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase()}`;

function colorAt(
  curve: NonNullable<ResolvedEmitter["curves"]["color"]>,
  u: number,
): Vec3 {
  const keys = curve.keys;
  let i = keys.length - 1;
  while (i > 0 && (keys[i]?.[0] as number) > u) i--;
  const [t0, c0] = keys[i] as [number, string];
  const next = keys[i + 1];
  const a = linearColor(c0);
  if (!next || curve.interpolation === "step" || u <= t0) return a;
  const b = linearColor(next[1]);
  const w = (u - t0) / (next[0] - t0);
  return [
    a[0] + (b[0] - a[0]) * w,
    a[1] + (b[1] - a[1]) * w,
    a[2] + (b[2] - a[2]) * w,
  ];
}

function directionAt(e: ResolvedEmitter, u: number): Quat {
  const { keys, interpolation } = e.direction;
  let i = keys.length - 1;
  while (i > 0 && (keys[i]?.[0] as number) > u) i--;
  const [t0, q0] = keys[i] as [number, Quat];
  const next = keys[i + 1];
  if (!next || interpolation === "step" || u <= t0) return q0;
  return slerp(q0, next[1], (u - t0) / (next[0] - t0));
}

function spawnPoint(s: ResolvedSpawn, u: (i: number) => number): Vec3 {
  switch (s.kind) {
    case "point":
      return s.position;
    case "line": {
      const w = u(0);
      return [0, 1, 2].map(
        (i) =>
          (s.from[i] as number) +
          ((s.to[i] as number) - (s.from[i] as number)) * w,
      ) as unknown as Vec3;
    }
    case "rect": {
      const a = u(0);
      const b = u(1);
      return [0, 1, 2].map(
        (i) =>
          (s.origin[i] as number) +
          (s.edgeU[i] as number) * a +
          (s.edgeV[i] as number) * b,
      ) as unknown as Vec3;
    }
    case "box":
      return [0, 1, 2].map((i) =>
        between(s.min[i] as number, s.max[i] as number, () => u(i)),
      ) as unknown as Vec3;
  }
}

/** Rotation by `omega` (degrees per second, local axes) held for `age` seconds. */
export function spin(omega: Vec3, age: number): Mat3 {
  const rate = Math.hypot(...omega);
  if (rate === 0) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const half = (rate * age * Math.PI) / 360;
  const k = Math.sin(half) / rate;
  return quatMatrix([omega[0] * k, omega[1] * k, omega[2] * k, Math.cos(half)]);
}

export function createEvaluator(
  bundle: ParticleBundle,
  effectVariant: string,
): Evaluator {
  const effect = bundle.effects.find((f) => f.variantId === effectVariant);
  if (!effect)
    throw new ParticleError(
      "particle.unknown-effect",
      `no effect '${effectVariant}' in this bundle`,
    );
  const emitters = new Map(bundle.emitters.map((e) => [e.variantId, e]));
  const visuals = new Map<string, ResolvedVisual>(
    bundle.visuals.map((v) => [v.variantId, v]),
  );
  const prepared: Prepared[] = effect.emitters.map((instance) => {
    const emitter = emitters.get(instance.variantId) as ResolvedEmitter;
    const weights = emitter.visuals.reduce((n, v) => n + v.weight, 0);
    if (!Number.isFinite(weights))
      throw new ParticleError(
        "particle.unrepresentable",
        `the visual weights of emitter '${emitter.variantId}' add up beyond the range of a number`,
      );
    return {
      instance,
      emitter,
      cycle: cycleOf(emitter),
      local: { r: eulerMatrix(instance.rotation), t: instance.position },
      weights,
    };
  });
  let horizon: number | null = 0;
  for (const p of prepared) {
    const h = emitterHorizon(p.emitter, p.instance.start, p.cycle);
    horizon = h === null || horizon === null ? null : Math.max(horizon, h);
  }

  const idOf = (p: Prepared, b: Birth, occurrence: string): string =>
    JSON.stringify([
      effect.definitionId,
      occurrence,
      p.instance.name,
      b.cycle,
      b.stream,
      b.ordinal,
    ]);
  const lifetimeOf = (p: Prepared, id: string): number => {
    const l = p.emitter.lifetime;
    return between(l.min, l.max, () => draw(effect.seed, id, "lifetime"));
  };

  const checkTime = (time: number): void => {
    if (!(Number.isFinite(time) && time >= 0))
      throw new ParticleError(
        "particle.time-invalid",
        `time must be a finite nonnegative number of seconds (got ${time})`,
      );
  };

  const candidates = (time: number): { at: Prepared; birth: Birth }[] => {
    checkTime(time);
    const out: { at: Prepared; birth: Birth }[] = [];
    for (const p of prepared) {
      const max = p.emitter.lifetime.max;
      if (time + p.emitter.lifetime.min === time)
        throw new ParticleError(
          "particle.time-unresolvable",
          `lifetimes of emitter '${p.emitter.variantId}' are below the precision of time ${time}`,
        );
      for (const birth of birthsIn(
        p.emitter,
        p.instance.start,
        // a little wider than the longest lifetime; exact liveness is decided below
        time - max * 1.001,
        time,
        p.cycle,
      ))
        out.push({ at: p, birth });
    }
    return out;
  };

  const living = (time: number, occurrence: string) =>
    candidates(time).flatMap(({ at, birth }) => {
      const id = idOf(at, birth, occurrence);
      const death = birth.time + lifetimeOf(at, id);
      if (!Number.isFinite(death))
        throw new ParticleError(
          "particle.unrepresentable",
          `a particle of emitter '${at.emitter.variantId}' would end beyond the range of a time value`,
        );
      // half open: alive at birth, gone at death
      return birth.time <= time && time < death
        ? [{ at, birth, id, death }]
        : [];
    });

  const particle = (
    time: number,
    x: ReturnType<typeof living>[number],
    frames: FrameProvider | undefined,
  ): Particle => {
    const { at, birth, id, death } = x;
    const e = at.emitter;
    const u =
      (tag: string) =>
      (i = 0) =>
        draw(effect.seed, id, tag, i);
    const range3 = (
      r: { readonly min: Vec3; readonly max: Vec3 },
      tag: string,
    ): Vec3 =>
      [0, 1, 2].map((i) =>
        between(r.min[i] as number, r.max[i] as number, () => u(tag)(i)),
      ) as unknown as Vec3;

    let pick = u("visual")() * at.weights;
    let chosen = e.visuals[e.visuals.length - 1] as { variantId: string };
    for (const v of e.visuals) {
      if (pick < v.weight) {
        chosen = v;
        break;
      }
      pick -= v.weight;
    }
    const visual = visuals.get(chosen.variantId) as ResolvedVisual;

    const lifetime = death - birth.time;
    const age = time - birth.time;
    const life = Math.min(1, Math.max(0, age / lifetime));
    const p0 = spawnPoint(e.spawn, u("spawn"));
    const v = mulVec(
      quatMatrix(directionAt(e, birth.local)),
      range3(e.velocity, "velocity"),
    );
    const g = e.acceleration;
    const local = [0, 1, 2].map(
      (i) =>
        (p0[i] as number) +
        (v[i] as number) * age +
        0.5 * (g[i] as number) * age * age,
    ) as unknown as Vec3;
    const orientation = mulMat(
      eulerMatrix(range3(e.rotation, "rotation")),
      spin(range3(e.angularVelocity, "spin"), age),
    );

    let base: Frame = at.local;
    const attachment = at.instance.attachment;
    if (attachment) {
      if (!frames)
        throw new ParticleError(
          "particle.context-required",
          `emitter '${at.instance.name}' is attached to '${attachment.instance}': its evaluation needs that context`,
        );
      const f = frames(attachment, e.space === "attached" ? time : birth.time);
      base = { r: mulMat(f.r, at.local.r), t: apply(f, at.local.t) };
    }

    const scale =
      between(e.scale.min, e.scale.max, u("scale")) *
      sampleTrack(e.curves.scale, life);
    const size = visual.size.map((s) => s * scale) as unknown as Vec3;
    const center = apply(base, local);
    const rotation = mulMat(base.r, orientation);
    for (const [what, values] of [
      ["size", size],
      ["position", center],
      ["rotation", rotation],
    ] as const)
      if (!values.every(Number.isFinite))
        throw new ParticleError(
          "particle.unrepresentable",
          `emitter '${e.variantId}' produces a particle ${what} that is not finite`,
        );
    const color = e.curves.color
      ? colorAt(e.curves.color, life)
      : linearColor(e.colorOverride ?? visual.color);
    const spriteOpacity =
      between(e.opacity.min, e.opacity.max, u("opacity")) *
      sampleTrack(e.curves.opacity, life);
    return {
      id,
      emitter: at.instance.name,
      visual: visual.variantId,
      birth: birth.time,
      death,
      age,
      center,
      rotation,
      size,
      scale,
      color,
      colorSrgb: srgbHex(color),
      opacity: visual.opacity * spriteOpacity,
      spriteOpacity,
    };
  };

  return {
    effect,
    horizon,
    frameRequests(time, occurrence) {
      const out = new Map<
        string,
        { attachment: ResolvedAttachment; time: number }
      >();
      for (const x of living(time, occurrence)) {
        const a = x.at.instance.attachment;
        if (!a) continue;
        const t = x.at.emitter.space === "attached" ? time : x.birth.time;
        out.set(`${attachmentKey(a)}@${t}`, { attachment: a, time: t });
      }
      return [...out.values()];
    },
    at: (time, occurrence, frames) =>
      living(time, occurrence).map((x) => particle(time, x, frames)),
  };
}
