// The operations a CLI invocation may call on its owned editor: thin argument checking in front of
// the product operations. Domain outcomes (including failures) are returned as results; only
// malformed requests throw.

import { BadArguments, type Handlers } from "./local-operations";
import {
  type EvaluateRequest,
  evaluate,
  type PreviewRequest,
  preview,
  produce,
  type RealizeRequest,
  realize,
  release,
} from "./operations";

import {
  evaluateParticles,
  type ParticleInterval,
  type ParticleRequest,
  previewParticles,
  produceParticles,
} from "./particles";

type Obj = Record<string, unknown>;

function obj(args: unknown, what: string): Obj {
  if (typeof args !== "object" || args === null || Array.isArray(args))
    throw new BadArguments(`${what}: arguments must be an object`);
  return args as Obj;
}
function str(o: Obj, k: string, what: string): string {
  const v = o[k];
  if (typeof v !== "string" || v.length === 0)
    throw new BadArguments(`${what}: '${k}' must be a non-empty string`);
  return v;
}

/** The common particle request: a data-only closure, its target and the optional context. */
function particleRequest(o: Obj, what: string): ParticleRequest {
  const bundle = obj(o.bundle, `${what} bundle`);
  const t = obj(o.target, `${what} target`);
  if (t.kind !== "particle_visual" && t.kind !== "particle_effect")
    throw new BadArguments(
      `${what}: target.kind must be 'particle_visual' or 'particle_effect'`,
    );
  const variantId = str(t, "variantId", `${what} target`);
  const optional = (k: "contextKey" | "occurrenceId") =>
    o[k] === undefined ? {} : { [k]: str(o, k, what) };
  return {
    bundle,
    target: { kind: t.kind, variantId },
    ...optional("contextKey"),
    ...optional("occurrenceId"),
  };
}
/** The optional `animate` argument of the particle operations. */
function interval(o: Obj, what: string): void {
  if (o.animate === undefined) return;
  const a = obj(o.animate, `${what} animate`);
  if (typeof a.from !== "number" || typeof a.to !== "number")
    throw new BadArguments(`${what}: 'animate' needs numeric 'from' and 'to'`);
}
function names(
  o: Obj,
  k: "views" | "orientations",
): { [key: string]: string[] } {
  const v = o[k];
  if (v === undefined) return {};
  if (!Array.isArray(v) || !v.every((n) => typeof n === "string"))
    throw new BadArguments(`previewParticles: '${k}' must be a list of names`);
  return { [k]: v as string[] };
}

export const handlers: Handlers = {
  realize: (args) => {
    const o = obj(args, "realize");
    obj(o.bundle, "realize bundle");
    const t = obj(o.target, "realize target");
    if (t.kind !== "asset" && t.kind !== "composition")
      throw new BadArguments(
        "realize: target.kind must be 'asset' or 'composition'",
      );
    str(t, "id", "realize target");
    return realize(o as unknown as RealizeRequest);
  },
  evaluate: (args) => {
    const o = obj(args, "evaluate");
    str(o, "key", "evaluate");
    if (!Array.isArray(o.times))
      throw new BadArguments("evaluate: 'times' must be an array of seconds");
    if (o.events !== undefined) {
      const e = obj(o.events, "evaluate events");
      if (typeof e.from !== "number" || typeof e.to !== "number")
        throw new BadArguments(
          "evaluate: 'events' needs numeric 'from' and 'to'",
        );
    }
    return evaluate(o as unknown as EvaluateRequest);
  },
  preview: (args, emit) => {
    const o = obj(args, "preview");
    str(o, "key", "preview");
    return preview(o as unknown as PreviewRequest, emit);
  },
  produce: (args) => {
    const o = obj(args, "produce");
    // No permission prompt on this route: `interactive` is not accepted from callers.
    return produce({
      key: str(o, "key", "produce"),
      profile: str(o, "profile", "produce"),
      outputDir: str(o, "outputDir", "produce"),
    });
  },
  release: (args) => release(str(obj(args, "release"), "key", "release")),
  evaluateParticles: (args) => {
    const o = obj(args, "evaluateParticles");
    if (!Array.isArray(o.times))
      throw new BadArguments(
        "evaluateParticles: 'times' must be an array of seconds",
      );
    return evaluateParticles({
      ...particleRequest(o, "evaluateParticles"),
      times: o.times as number[],
    });
  },
  previewParticles: (args, emit) => {
    const o = obj(args, "previewParticles");
    if (o.time !== undefined && typeof o.time !== "number")
      throw new BadArguments("previewParticles: 'time' must be seconds");
    interval(o, "previewParticles");
    return previewParticles(
      {
        ...particleRequest(o, "previewParticles"),
        ...(o.time === undefined ? {} : { time: o.time as number }),
        ...(o.animate === undefined
          ? {}
          : { animate: o.animate as ParticleInterval }),
        ...names(o, "views"),
        ...names(o, "orientations"),
      },
      emit,
    );
  },
  produceParticles: (args) => {
    const o = obj(args, "produceParticles");
    interval(o, "produceParticles");
    // as for `produce`: no permission prompt on this route
    return produceParticles({
      ...particleRequest(o, "produceParticles"),
      outputDir: str(o, "outputDir", "produceParticles"),
      ...(o.animate === undefined
        ? {}
        : { animate: o.animate as ParticleInterval }),
    });
  },
};
