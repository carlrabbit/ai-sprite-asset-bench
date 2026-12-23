// CLI side of the file handoff to the owned editor's plugin. Each call gets a fresh directory:
// the request is written there, one CDP call names the operation and the directory, and the
// complete result and its binary files are read back from it. A call is dispatched once; whatever
// goes wrong afterwards is reported, never retried.

import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { EDITOR_MAX_STRING_LENGTH } from "../domain/representation";
import {
  type LocalAck,
  type LocalOperation,
  type LocalResult,
  REQUEST_FILE,
  RESULT_FILE,
} from "../handoff";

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

/**
 * A call that yielded no result. `dispatched`: the editor may have received and run the
 * operation, so its effects are unknown.
 */
export class HandoffError extends OperationError {
  constructor(
    code: string,
    message: string,
    readonly dispatched: boolean,
  ) {
    super(code, message);
    this.name = "HandoffError";
  }
}

export interface Reply {
  /** The operation's own result, domain failures included. */
  readonly value: unknown;
  /** Absolute path of a binary file the result names. */
  file(name: string): string;
  /** Remove the call's directory; only after its result has been consumed. */
  dispose(): Promise<void>;
}

export interface Caller {
  call(
    operation: LocalOperation,
    args: unknown,
    options?: { readonly signal?: AbortSignal },
  ): Promise<Reply>;
}

/** The part of the editor page the channel uses. */
export interface ControlPage {
  evaluate<R, A>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>;
}

/** Runs in the editor: nothing but the operation name and the directory goes in. */
const invoke = ({
  operation,
  directory,
}: {
  operation: string;
  directory: string;
}): Promise<LocalAck> =>
  (
    globalThis as unknown as {
      AiSpriteAssetBench: {
        runLocalOperation(o: string, d: string): Promise<LocalAck>;
      };
    }
  ).AiSpriteAssetBench.runLocalOperation(operation, directory);

/**
 * @param root an existing directory the plugin may read and write
 * @param lost settles with a reason if the editor goes away
 */
export function localChannel(
  page: ControlPage,
  root: string,
  lost?: Promise<string>,
): Caller {
  return {
    async call(operation, args, options = {}) {
      const { signal } = options;
      const unsent = (code: string, why: string): HandoffError =>
        new HandoffError(
          code,
          `${why}; the editor did not receive '${operation}'`,
          false,
        );
      const sent = (code: string, why: string): HandoffError =>
        new HandoffError(
          code,
          `${why}; the editor may have run, or still be running, '${operation}'`,
          true,
        );
      const checkAbort = (): void => {
        if (signal?.aborted)
          throw unsent("cancelled", "the invocation was cancelled");
      };
      checkAbort();

      const id = randomUUID();
      let request: string;
      try {
        request = JSON.stringify({ id, operation, args });
      } catch (e) {
        throw unsent(
          "operation.request-too-large",
          `the request cannot be serialized: ${(e as Error).message}`,
        );
      }
      if (request.length > EDITOR_MAX_STRING_LENGTH)
        throw unsent(
          "operation.request-too-large",
          `the request is ${request.length} characters, more than the editor can hold (${EDITOR_MAX_STRING_LENGTH})`,
        );
      let directory: string;
      try {
        directory = await mkdtemp(join(root, "op-"));
        await writeFile(join(directory, REQUEST_FILE), request, { flag: "wx" });
      } catch (e) {
        throw unsent(
          "operation.request-failed",
          `the request could not be written: ${(e as Error).message}`,
        );
      }
      checkAbort();

      let ack: LocalAck;
      let abort: (() => void) | undefined;
      const interrupted = new Promise<never>((_, reject) => {
        abort = () => reject(sent("cancelled", "the invocation was cancelled"));
        signal?.addEventListener("abort", abort, { once: true });
        void lost?.then((why) => reject(sent("operation.host-lost", why)));
      });
      try {
        const work = page.evaluate(invoke, { operation, directory });
        // an abandoned call ends with its editor; its late rejection is of no interest
        work.catch(() => {});
        ack = await Promise.race([work, interrupted]);
      } catch (e) {
        if (e instanceof HandoffError) throw e;
        throw sent("operation.control-failed", (e as Error).message);
      } finally {
        if (abort) signal?.removeEventListener("abort", abort);
      }
      if (!ack?.completed || ack.id !== id)
        throw sent(
          "operation.incomplete",
          ack?.error ?? "the editor did not confirm this request",
        );

      let result: LocalResult;
      try {
        result = JSON.parse(
          await readFile(join(directory, RESULT_FILE), "utf8"),
        ) as LocalResult;
      } catch (e) {
        throw sent(
          "operation.result-invalid",
          `the result file is missing or unreadable: ${(e as Error).message}`,
        );
      }
      if (result?.id !== id || result.operation !== operation)
        throw sent(
          "operation.result-invalid",
          "the result file does not belong to this request",
        );
      if (result.error !== undefined) {
        if (
          typeof result.error?.code !== "string" ||
          typeof result.error.message !== "string"
        )
          throw sent(
            "operation.result-invalid",
            "the result file reports an error it does not describe",
          );
        // malformed arguments are refused before the operation starts
        throw result.error.code === "operation.bad-arguments"
          ? new HandoffError(result.error.code, result.error.message, false)
          : sent(result.error.code, result.error.message);
      }
      if (result.outcome === undefined || result.outcome === null)
        throw sent("operation.result-invalid", "the result file is empty");
      const files = new Map<string, string>();
      for (const [name, bytes] of Object.entries(result.files ?? {})) {
        const path = join(directory, name);
        const size = /^file-\d+\.[a-z]+$/.test(name)
          ? await stat(path).then(
              (s) => s.size,
              () => -1,
            )
          : -1;
        if (size <= 0 || size !== bytes)
          throw sent(
            "operation.result-invalid",
            `the result file '${name}' is missing or incomplete (${size} of ${bytes} bytes)`,
          );
        files.set(name, path);
      }
      return {
        value: result.outcome,
        file(name) {
          const path = files.get(name);
          if (!path)
            throw sent(
              "operation.result-invalid",
              `the result names a file it did not write ('${name}')`,
            );
          return path;
        },
        // what cannot be removed now goes with the owned profile, whose removal is verified
        dispose: () =>
          rm(directory, { recursive: true, force: true }).catch(() => {}),
      };
    },
  };
}
