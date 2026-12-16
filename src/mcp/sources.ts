// Server side of source selection: a fresh evaluation process per request, so edited sources are
// always re-read and a failing module never takes the server down. Evaluation runs as long as it
// needs; it ends with the module, with the request's cancellation, or with the server.

import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { Evaluation, Selection } from "./evaluate";

const MARK = "@@evaluation:";
/** Characters of the child's error output quoted in a diagnostic. */
const STDERR_TAIL = 2000;
export const EVALUATE_FLAG = "--evaluate-sources";

/** The server's own entry: main.ts in a checkout, server.js in a built distribution. */
const entry = (): string =>
  import.meta.path.endsWith(".ts")
    ? join(import.meta.dir, "main.ts")
    : import.meta.path;

async function collect(
  stream: ReadableStream<Uint8Array>,
  keep?: number,
): Promise<string> {
  const decoder = new TextDecoder();
  let text = "";
  for await (const chunk of stream) {
    text += decoder.decode(chunk, { stream: true });
    if (keep !== undefined && text.length > keep) text = text.slice(-keep);
  }
  return text + decoder.decode();
}

/** Evaluation processes that have not exited yet. */
const active = new Set<ReturnType<typeof Bun.spawn>>();
let shuttingDown = false;

/**
 * Server shutdown: refuse new evaluations, kill the running ones and wait until each has exited.
 * Their requests end as cancelled.
 */
export async function stopEvaluations(): Promise<void> {
  shuttingDown = true;
  const running = [...active];
  for (const child of running) child.kill("SIGKILL");
  await Promise.all(running.map((child) => child.exited));
}

export async function evaluateSources(
  selection: Selection,
  cwd: string,
  signal?: AbortSignal,
): Promise<Evaluation> {
  const fail = (code: string, message: string): Evaluation => ({
    ok: false,
    code,
    message,
  });
  const cancelled = (): Evaluation =>
    fail("source.cancelled", "the request was cancelled");
  if (signal?.aborted || shuttingDown) return cancelled();
  const nonce = randomUUID();
  const child = Bun.spawn([process.execPath, entry(), EVALUATE_FLAG], {
    cwd,
    stdin: new TextEncoder().encode(JSON.stringify({ selection, cwd, nonce })),
    stdout: "pipe",
    stderr: "pipe",
  });
  active.add(child);
  // SIGKILL: a module that loops or traps signals must still end.
  const stop = (): void => void child.kill("SIGKILL");
  signal?.addEventListener("abort", stop, { once: true });
  try {
    const [stdout, stderr] = await Promise.all([
      collect(child.stdout),
      collect(child.stderr, STDERR_TAIL),
    ]);
    await child.exited;
    if (signal?.aborted || shuttingDown) return cancelled();
    const mark = `${MARK}${nonce}:`;
    const at = stdout.lastIndexOf(mark);
    if (at < 0)
      return fail(
        "source.evaluation",
        `the evaluation process ended without a result (exit ${child.exitCode}): ${stderr}`,
      );
    return JSON.parse(
      stdout.slice(at + mark.length).split("\n")[0] as string,
    ) as Evaluation;
  } catch (e) {
    // e.g. a result too long to be one string
    stop();
    return fail("source.evaluation", (e as Error).message);
  } finally {
    signal?.removeEventListener("abort", stop);
    await child.exited;
    active.delete(child);
  }
}
