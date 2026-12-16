// Server side of source selection: a bounded, fresh evaluation process per request, so edited
// sources are always re-read and a failing or hanging module never takes the server down.

import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { Evaluation, Selection } from "./evaluate";

const MARK = "@@evaluation:";
const MAX_OUTPUT = 32 * 1024 * 1024;
export const EVALUATE_FLAG = "--evaluate-sources";

/** The server's own entry: main.ts in a checkout, server.js in a built distribution. */
const entry = (): string =>
  import.meta.path.endsWith(".ts")
    ? join(import.meta.dir, "main.ts")
    : import.meta.path;

export async function evaluateSources(
  selection: Selection,
  cwd: string,
  timeoutMs = 30_000,
): Promise<Evaluation> {
  const nonce = randomUUID();
  const child = Bun.spawn([process.execPath, entry(), EVALUATE_FLAG], {
    cwd,
    stdin: new TextEncoder().encode(JSON.stringify({ selection, cwd, nonce })),
    stdout: "pipe",
    stderr: "pipe",
  });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill();
  }, timeoutMs);
  let tooLarge = false;
  const collect = async (
    stream: ReadableStream<Uint8Array>,
  ): Promise<string> => {
    const decoder = new TextDecoder();
    let text = "";
    for await (const chunk of stream) {
      if (text.length + chunk.length > MAX_OUTPUT) {
        tooLarge = true;
        child.kill();
        break;
      }
      text += decoder.decode(chunk, { stream: true });
    }
    return text + decoder.decode();
  };
  try {
    const [stdout, stderr] = await Promise.all([
      collect(child.stdout),
      collect(child.stderr),
    ]);
    await child.exited;
    const fail = (code: string, message: string): Evaluation => ({
      ok: false,
      code,
      message,
    });
    if (timedOut)
      return fail(
        "source.timeout",
        `evaluating the selected sources exceeded ${timeoutMs} ms`,
      );
    if (tooLarge)
      return fail(
        "source.output-limit",
        "evaluating the selected sources produced too much output",
      );
    const mark = `${MARK}${nonce}:`;
    const at = stdout.lastIndexOf(mark);
    if (at < 0)
      return fail(
        "source.evaluation",
        `the evaluation process ended without a result (exit ${child.exitCode}): ${stderr.slice(-2000)}`,
      );
    return JSON.parse(
      stdout.slice(at + mark.length).split("\n")[0] as string,
    ) as Evaluation;
  } finally {
    clearTimeout(timer);
  }
}
