// The bridge operations the CLI runs, with their result shapes and written files. Used by the
// explicitly bridged commands (--key) and by managed one-shot and batch runs alike.

import { resolve } from "node:path";
import { type BridgeClient, BridgeUnavailable } from "../bridge-client/client";
import { has, one, type Parsed, UsageError } from "./args";
import { writeOutputs } from "./outputs";
import { number, numbers } from "./select";

/** A failed operation or step, with the structured facts to report. */
export class OperationError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "OperationError";
  }
}

export type Caller = Pick<BridgeClient, "call">;

type Reply = { ok: boolean; failure?: { message?: string; code?: string } };

const failureMessage = (r: Reply, fallback: string): string =>
  String(r.failure?.message ?? fallback);

export async function realizeOperation(
  client: Caller,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const r = (await client.call("realize", args, { signal })) as Reply;
  if (!r.ok)
    throw new OperationError(
      "realize.failed",
      JSON.stringify(r.failure?.message ?? r),
      { result: r },
    );
  return r as unknown as Record<string, unknown>;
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

interface PreviewReply extends Reply {
  preview?: {
    sheet?: { png: string; width: number; height: number };
    views: {
      name: string;
      timeIndex: number;
      time: number | null;
      width: number;
      height: number;
      png?: string;
      coveredPixels: number;
      offset: readonly number[];
    }[];
    animations?: {
      name: string;
      width: number;
      height: number;
      offset: readonly number[];
      timing: object;
      apng: string;
    }[];
  };
}

/**
 * Render and write a preview. Animated results are never replaced without `overwrite`; still
 * images are replaced only when `replaceStills` (the bridged command's established behavior).
 */
export async function previewOperation(
  client: Caller,
  key: string,
  request: PreviewRequest,
  output: {
    readonly cwd: string;
    readonly out: string;
    readonly overwrite: boolean;
    readonly replaceStills: boolean;
  },
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const r = (await client.call(
    "preview",
    { key, ...request.args },
    { signal },
  )) as PreviewReply;
  if (!r.ok || !r.preview)
    throw new OperationError(
      "preview.failed",
      failureMessage(r, "preview failed"),
      { result: r },
    );
  signal?.throwIfAborted();
  const abs = resolve(output.cwd, output.out);
  const pv = r.preview;
  const write = async (
    targets: { path: string; data: string }[],
    overwrite: boolean,
  ): Promise<void> => {
    const w = await writeOutputs(targets, overwrite);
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
      files.map((f) => ({ path: f.file, data: f.a.apng })),
      output.overwrite,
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
  if (pv.sheet) targets.set(abs, pv.sheet.png);
  const base = abs.replace(/\.png$/i, "");
  const timed = new Set(pv.views.map((v) => v.timeIndex)).size > 1;
  for (const v of pv.views)
    if (v.png) {
      const stamp = timed ? `.t${v.timeIndex}` : "";
      const f =
        pv.sheet || pv.views.length > 1 ? `${base}${stamp}.${v.name}.png` : abs;
      targets.set(f, v.png);
    }
  await write(
    [...targets].map(([path, data]) => ({ path, data })),
    output.overwrite || output.replaceStills,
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

export async function produceOperation(
  client: Caller,
  key: string,
  profile: string,
  outputDir: string,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const r = (await client.call(
    "produce",
    { key, profile, outputDir },
    { signal },
  )) as Reply & { production?: object; warnings?: unknown[] };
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
}

export async function releaseOperation(
  client: Caller,
  key: string,
  signal?: AbortSignal,
): Promise<void> {
  const r = (await client.call("release", { key }, { signal })) as Reply & {
    message?: string;
  };
  if (!r.ok)
    throw new OperationError(
      "release.failed",
      String(r.message ?? r.failure?.message ?? "release failed"),
      { result: r },
    );
}

export { BridgeUnavailable };
