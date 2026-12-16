// Bridge operation handlers: thin argument checking in front of the transport-independent product
// operations. Domain outcomes (including failures) are returned as results; only malformed
// requests throw (reported as `bridge.bad-arguments`).

import { BadArguments, type Handlers } from "./bridge";
import {
  describe,
  type EvaluateRequest,
  evaluate,
  listProjects,
  open,
  ownedKeys,
  type PreviewRequest,
  preview,
  produce,
  type RealizeRequest,
  realize,
  release,
  save,
  setPose,
  setTime,
  validate,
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
/** The data-only source of validate/realize. Removed textual source requests are refused. */
function bundle(o: Obj, what: string): Obj {
  if ("snapshot" in o || "entries" in o)
    throw new BadArguments(
      `${what}: textual source requests ('snapshot'/'entries') are no longer supported; send a declaration 'bundle'`,
    );
  return obj(o.bundle, `${what} bundle`);
}

export type StatusProvider = () => unknown;

export function makeHandlers(status: StatusProvider): Handlers {
  return {
    status: () => status(),
    validate: (args) =>
      validate({ bundle: bundle(obj(args, "validate"), "validate") }),
    realize: (args) => {
      const o = obj(args, "realize");
      bundle(o, "realize");
      const t = obj(o.target, "realize target");
      if (t.kind !== "asset" && t.kind !== "composition")
        throw new BadArguments(
          "realize: target.kind must be 'asset' or 'composition'",
        );
      str(t, "id", "realize target");
      return realize(o as unknown as RealizeRequest);
    },
    describe: (args) => describe(str(obj(args, "describe"), "key", "describe")),
    list_projects: () => listProjects(),
    set_pose: (args) => {
      const o = obj(args, "set_pose");
      const key = str(o, "key", "set_pose");
      const pose = o.pose;
      if (pose !== null && pose !== undefined && typeof pose !== "string")
        throw new BadArguments(
          "set_pose: 'pose' must be a pose name or null for rest",
        );
      return setPose(key, (pose as string | null | undefined) ?? null);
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
    set_time: (args) => {
      const o = obj(args, "set_time");
      const key = str(o, "key", "set_time");
      if (typeof o.time !== "number")
        throw new BadArguments("set_time: 'time' must be a number of seconds");
      return setTime({ key, time: o.time });
    },
    save: (args) => {
      const o = obj(args, "save");
      return save({
        key: str(o, "key", "save"),
        path: str(o, "path", "save"),
        overwrite: o.overwrite === true,
      });
    },
    open: (args) => open(str(obj(args, "open"), "path", "open")),
    release: (args) => release(str(obj(args, "release"), "key", "release")),
    preview: (args) => {
      const o = obj(args, "preview");
      str(o, "key", "preview");
      return preview(o as unknown as PreviewRequest);
    },
    produce: (args) => {
      const o = obj(args, "produce");
      // The bridge never shows a permission prompt: `interactive` is not accepted from callers.
      return produce({
        key: str(o, "key", "produce"),
        profile: str(o, "profile", "produce"),
        outputDir: str(o, "outputDir", "produce"),
      });
    },
  };
}

/** Keys currently owned (used by status). */
export const currentOwnedKeys = (): string[] => ownedKeys();
