// Selection and authoring of one managed job in a fresh Bun process: edited sources are always
// re-read, jobs share no evaluated state, a module that never finishes can be cancelled, and its
// output cannot corrupt the CLI's result document. Evaluation runs as long as it needs.

import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { Evaluation, EvaluationRequest } from "./worker-entry";

export const MARK = "@@evaluation:";
/** Characters of the child's error output quoted in a diagnostic. */
const STDERR_TAIL = 2000;
const ENTRY = join(import.meta.dir, "worker-entry.ts");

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

export async function evaluateSelection(
  request: EvaluationRequest,
  signal?: AbortSignal,
): Promise<Evaluation> {
  const fail = (code: string, message: string): Evaluation => ({
    ok: false,
    code,
    message,
  });
  const cancelled = (): Evaluation =>
    fail("cancelled", "the invocation was cancelled during source evaluation");
  if (signal?.aborted) return cancelled();
  const nonce = randomUUID();
  const env = { ...process.env };
  delete env.AI_SPRITE_BRIDGE_TOKEN;
  const child = Bun.spawn([process.execPath, ENTRY], {
    cwd: request.cwd,
    env,
    stdin: new TextEncoder().encode(JSON.stringify({ request, nonce })),
    stdout: "pipe",
    stderr: "pipe",
  });
  // SIGKILL: a module that loops or traps signals must still end.
  const stop = (): void => void child.kill("SIGKILL");
  signal?.addEventListener("abort", stop, { once: true });
  try {
    const [stdout, stderr] = await Promise.all([
      collect(child.stdout),
      collect(child.stderr, STDERR_TAIL),
    ]);
    await child.exited;
    if (signal?.aborted) return cancelled();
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
  }
}
