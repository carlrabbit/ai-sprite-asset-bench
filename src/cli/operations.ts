// The operations of a command-line job against its owned editor, with their result shapes and
// published files.

import { resolve } from "node:path";
import { has, one, type Parsed, UsageError } from "./args";
import { type Caller, OperationError, type Reply } from "./channel";
import { writeOutputs } from "./outputs";
import { number, numbers } from "./select";

type Outcome = { ok: boolean; failure?: { message?: string; code?: string } };

const failureMessage = (r: Outcome, fallback: string): string =>
  String(r.failure?.message ?? fallback);

/** Call, hand the parsed outcome to `use`, then drop the call's files. */
async function operate<T extends Outcome, R>(
  client: Caller,
  operation: Parameters<Caller["call"]>[0],
  args: unknown,
  signal: AbortSignal | undefined,
  use: (value: T, reply: Reply) => R | Promise<R>,
): Promise<R> {
  const reply = await client.call(operation, args, { signal });
  const result = await use(reply.value as T, reply);
  await reply.dispose();
  return result;
}

export function realizeOperation(
  client: Caller,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<void> {
  return operate(client, "realize", args, signal, (r) => {
    if (!r.ok)
      throw new OperationError(
        "realize.failed",
        JSON.stringify(r.failure?.message ?? r),
        { result: r },
      );
  });
}

export function evaluateOperation(
  client: Caller,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  return operate(client, "evaluate", args, signal, (r) => {
    if (!r.ok)
      throw new OperationError(
        "evaluate.failed",
        failureMessage(r, "evaluation failed"),
        { result: r },
      );
    // the project identity is internal to this invocation
    const { key: _, ...evaluation } = r as Outcome & Record<string, unknown>;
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

interface PreviewReply extends Outcome {
  preview?: {
    sheet?: { pngFile: string; width: number; height: number };
    views: {
      name: string;
      timeIndex: number;
      time: number | null;
      width: number;
      height: number;
      pngFile?: string;
      coveredPixels: number;
      offset: readonly number[];
    }[];
    animations?: {
      name: string;
      width: number;
      height: number;
      offset: readonly number[];
      timing: object;
      apngFile: string;
    }[];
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
  return operate(
    client,
    "preview",
    args,
    signal,
    async (r: PreviewReply, reply) => {
      if (!r.ok || !r.preview)
        throw new OperationError(
          "preview.failed",
          failureMessage(r, "preview failed"),
          { result: r },
        );
      signal?.throwIfAborted();
      return publishPreview(r.preview, reply, output);
    },
  );
}

async function publishPreview(
  pv: NonNullable<PreviewReply["preview"]>,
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
  if (pv.animations) {
    const ext = /\.a?png$/i.exec(abs)?.[0] ?? ".apng";
    const stem = abs.replace(/\.a?png$/i, "");
    const files = pv.animations.map((a) => ({
      file: `${stem}.${a.name}${ext}`,
      a,
    }));
    await write(
      files.map((f) => ({ path: f.file, source: reply.file(f.a.apngFile) })),
    );
    return {
      animations: files.map(({ file, a }) => ({
        file,
        view: a.name,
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
        pv.sheet || pv.views.length > 1 ? `${base}${stamp}.${v.name}.png` : abs;
      targets.set(f, v.pngFile);
    }
  await write(
    [...targets].map(([path, name]) => ({ path, source: reply.file(name) })),
  );
  return {
    files: [...targets.keys()],
    views: pv.views.map((v) => ({
      name: v.name,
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
    (r: Outcome & { production?: object; warnings?: unknown[] }) => {
      if (!r.ok)
        throw new OperationError(
          "produce.failed",
          failureMessage(r, "production failed"),
          { result: r },
        );
      return {
        production: r.production,
        ...(r.warnings?.length ? { warnings: r.warnings } : {}),
      };
    },
  );
}

export function releaseOperation(
  client: Caller,
  key: string,
  signal?: AbortSignal,
): Promise<void> {
  return operate(
    client,
    "release",
    { key },
    signal,
    (r: Outcome & { message?: string }) => {
      if (!r.ok)
        throw new OperationError(
          "release.failed",
          String(r.message ?? r.failure?.message ?? "release failed"),
          { result: r },
        );
    },
  );
}
