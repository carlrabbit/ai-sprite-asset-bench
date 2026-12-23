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
};
