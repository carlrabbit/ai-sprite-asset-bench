// The operations of a command-line job against its owned editor, with their result shapes and
// published files.

import { resolve } from "node:path";
import { has, one, type Parsed, UsageError } from "./args";
import { type Caller, OperationError, type Reply } from "./channel";
import { writeOutputs } from "./outputs";
import {
  checkEvaluate,
  checkPreview,
  checkProduce,
  checkRealize,
  checkRelease,
  type PreviewImages,
} from "./results";
import { number, numbers } from "./select";

/** Call, hand the parsed outcome to `use`, then drop the call's files. */
async function operate<R>(
  client: Caller,
  operation: Parameters<Caller["call"]>[0],
  args: unknown,
  signal: AbortSignal | undefined,
  use: (value: unknown, reply: Reply) => R | Promise<R>,
): Promise<R> {
  const reply = await client.call(operation, args, { signal });
  const result = await use(reply.value, reply);
  await reply.dispose();
  return result;
}

export function realizeOperation(
  client: Caller,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<void> {
  return operate(client, "realize", args, signal, (value) => {
    const r = checkRealize(value);
    if (!r.ok)
      throw new OperationError(
        "realize.failed",
        JSON.stringify(r.failure.message),
        { result: r },
      );
  });
}

export function evaluateOperation(
  client: Caller,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  return operate(client, "evaluate", args, signal, (value) => {
    const r = checkEvaluate(value, args);
    if (!r.ok)
      throw new OperationError("evaluate.failed", r.failure.message, {
        result: r,
      });
    // the project identity is internal to this invocation
    const { key: _, ...evaluation } = r;
    return evaluation;
  });
}

export interface PreviewRequest {
  readonly args: Record<string, unknown>;
  readonly animated: boolean;
}

/** The `preview` operation's arguments of the command line (everything but the key). */
export function previewRequest(p: Parsed): PreviewRequest {
  const time = number(p, "time");
  const times = one(p, "times");
  const animated = has(p, "animate");
  const loop = one(p, "loop");
  if (loop !== undefined && loop !== "true" && loop !== "false")
    throw new UsageError("--loop expects true or false");
  const mode =
    one(p, "mode") ??
    (animated || time !== undefined || times !== undefined
      ? "profile"
      : "orientation");
  const range = {
    ...(number(p, "from") !== undefined ? { from: number(p, "from") } : {}),
    ...(number(p, "to") !== undefined ? { to: number(p, "to") } : {}),
    ...(number(p, "fps") !== undefined ? { fps: number(p, "fps") } : {}),
    ...(loop !== undefined ? { loop: loop === "true" } : {}),
  };
  return {
    animated,
    args: {
      mode,
      ...(one(p, "profile") ? { profile: one(p, "profile") } : {}),
      ...(one(p, "views")
        ? { views: (one(p, "views") as string).split(",") }
        : {}),
      ...(one(p, "orientations")
        ? { orientations: (one(p, "orientations") as string).split(",") }
        : {}),
      ...(one(p, "ppu") ? { pixelsPerUnit: Number(one(p, "ppu")) } : {}),
      ...(animated
        ? { animate: range }
        : { includeViews: !has(p, "no-views") }),
      ...(time !== undefined ? { time } : {}),
      ...(times !== undefined ? { times: numbers(times, "times") } : {}),
      ...(has(p, "sheet") ? { sheet: true } : {}),
    },
  };
}

/** Render a preview and publish its files. Existing files are replaced only with `overwrite`. */
export function previewOperation(
  client: Caller,
  key: string,
  request: PreviewRequest,
  output: {
    readonly cwd: string;
    readonly out: string;
    readonly overwrite: boolean;
  },
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const args = { key, ...request.args };
  return operate(client, "preview", args, signal, async (value, reply) => {
    const r = checkPreview(value, args);
    if (!r.ok)
      throw new OperationError("preview.failed", r.failure.message, {
        result: r,
      });
    signal?.throwIfAborted();
    return publishPreview(r.preview, reply, output);
  });
}

async function publishPreview(
  pv: PreviewImages,
  reply: Reply,
  output: {
    readonly cwd: string;
    readonly out: string;
    readonly overwrite: boolean;
  },
): Promise<Record<string, unknown>> {
  const abs = resolve(output.cwd, output.out);
  const write = async (
    targets: { path: string; source: string }[],
  ): Promise<void> => {
    const w = await writeOutputs(targets, output.overwrite);
    if (!w.ok)
      throw new OperationError(w.code, w.message, { written: w.written });
  };
  // file names carry the orientation only when the profile has more than one
  const many = (pv.profile?.orientations.length ?? 1) > 1;
  const named = (x: { name: string; orientation: string }) =>
    many ? `${x.orientation}.${x.name}` : x.name;
  if (pv.animations) {
    const ext = /\.a?png$/i.exec(abs)?.[0] ?? ".apng";
    const stem = abs.replace(/\.a?png$/i, "");
    const files = pv.animations.map((a) => ({
      file: `${stem}.${named(a)}${ext}`,
      a,
    }));
    await write(
      files.map((f) => ({ path: f.file, source: reply.file(f.a.apngFile) })),
    );
    return {
      animations: files.map(({ file, a }) => ({
        file,
        view: a.name,
        orientation: a.orientation,
        width: a.width,
        height: a.height,
        offset: a.offset,
        timing: a.timing,
      })),
    };
  }
  const targets = new Map<string, string>();
  if (pv.sheet) targets.set(abs, pv.sheet.pngFile);
  const base = abs.replace(/\.png$/i, "");
  const timed = new Set(pv.views.map((v) => v.timeIndex)).size > 1;
  for (const v of pv.views)
    if (v.pngFile) {
      const stamp = timed ? `.t${v.timeIndex}` : "";
      const f =
        pv.sheet || pv.views.length > 1
          ? `${base}${stamp}.${named(v)}.png`
          : abs;
      targets.set(f, v.pngFile);
    }
  await write(
    [...targets].map(([path, name]) => ({ path, source: reply.file(name) })),
  );
  return {
    files: [...targets.keys()],
    views: pv.views.map((v) => ({
      name: v.name,
      orientation: v.orientation,
      time: v.time,
      width: v.width,
      height: v.height,
      covered_pixels: v.coveredPixels,
      offset: v.offset,
    })),
  };
}

export function produceOperation(
  client: Caller,
  key: string,
  profile: string,
  outputDir: string,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  return operate(
    client,
    "produce",
    { key, profile, outputDir },
    signal,
    (value) => {
      const r = checkProduce(value);
      if (!r.ok)
        throw new OperationError("produce.failed", r.failure.message, {
          result: r,
        });
      return {
        production: r.production,
        ...(r.warnings.length ? { warnings: r.warnings } : {}),
      };
    },
  );
}

export function releaseOperation(
  client: Caller,
  key: string,
  signal?: AbortSignal,
): Promise<void> {
  return operate(client, "release", { key }, signal, (value) => {
    const r = checkRelease(value);
    if (!r.ok)
      throw new OperationError("release.failed", r.failure.message, {
        result: r,
      });
  });
}
