// Plugin side of the file handoff: read one request from an operation directory, run the named
// product operation once and leave its complete result (and binary files) there. Nothing but a
// small acknowledgement goes back through the control call. File access is the plugin-scoped,
// permission-checked `fs`, limited to what the owning invocation granted.

import {
  LOCAL_OPERATIONS,
  type LocalAck,
  type LocalOperation,
  type LocalRequest,
  type LocalResult,
  PARTIAL_RESULT_FILE,
  REQUEST_FILE,
  RESULT_FILE,
} from "../handoff";

declare const requireNativeModule:
  | ((name: string, options?: Record<string, unknown>) => unknown)
  | undefined;

/** Write one binary artifact of the running operation; returns its file name. */
export type EmitFile = (extension: string, bytes: Uint8Array) => string;
export type Handler = (args: unknown, emit: EmitFile) => unknown;
export type Handlers = Readonly<Record<LocalOperation, Handler>>;

/** Thrown by handlers for argument shapes the operation cannot accept. */
export class BadArguments extends Error {}

interface Fs {
  readFileSync(path: string, encoding: "utf8"): string;
  writeFileSync(
    path: string,
    data: string | Uint8Array,
    options: { flag: "wx" },
  ): void;
  renameSync(from: string, to: string): void;
  existsSync(path: string): boolean;
}
interface PathApi {
  join(...parts: string[]): string;
  isAbsolute(path: string): boolean;
}

/** Characters of a diagnosis that may travel in the acknowledgement itself. */
const ACK_DIAGNOSIS = 500;

const why = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

function scopedFs(directory: string): { fs: Fs; path: PathApi } {
  if (typeof requireNativeModule !== "function")
    throw new Error("the plugin-scoped requireNativeModule is not available");
  const path = requireNativeModule("path") as PathApi;
  if (!path.isAbsolute(directory))
    throw new Error("the operation directory must be absolute");
  const fs = requireNativeModule("fs", {
    scope: directory,
    optional: true,
    show_permission_dialog: false,
  }) as Fs | undefined;
  if (!fs) throw new Error(`no permission to use the directory '${directory}'`);
  return { fs, path };
}

export async function runLocalOperation(
  handlers: Handlers,
  operation: string,
  directory: string,
): Promise<LocalAck> {
  const refused = (error: string): LocalAck => ({
    completed: false,
    error: error.slice(0, ACK_DIAGNOSIS),
  });
  try {
    if (!(LOCAL_OPERATIONS as readonly string[]).includes(operation))
      return refused(`unknown operation '${operation}'`);
    const { fs, path } = scopedFs(directory);
    const at = (name: string): string => path.join(directory, name);
    const request = JSON.parse(
      fs.readFileSync(at(REQUEST_FILE), "utf8"),
    ) as LocalRequest;
    if (typeof request.id !== "string" || request.operation !== operation)
      return refused("the request file does not describe this operation");
    // A directory serves one dispatch: never run an operation again over an earlier result.
    if (fs.existsSync(at(RESULT_FILE)))
      return refused("the operation directory already holds a result");

    const files: Record<string, number> = {};
    let count = 0;
    const emit: EmitFile = (extension, bytes) => {
      const name = `file-${count++}.${extension}`;
      fs.writeFileSync(at(name), bytes, { flag: "wx" });
      files[name] = bytes.length;
      return name;
    };
    const head = { id: request.id, operation: request.operation };
    let result: LocalResult;
    try {
      const outcome = await handlers[request.operation](request.args, emit);
      result = { ...head, outcome, files };
    } catch (e) {
      result = {
        ...head,
        error: {
          code:
            e instanceof BadArguments
              ? "operation.bad-arguments"
              : "operation.internal-error",
          message: why(e),
        },
      };
    }
    let text: string;
    try {
      text = JSON.stringify(result);
    } catch (e) {
      text = JSON.stringify({
        ...head,
        error: {
          code: "operation.result-too-large",
          message: `the operation ran, but its result cannot be serialized into one document: ${why(e)}`,
        },
      });
    }
    fs.writeFileSync(at(PARTIAL_RESULT_FILE), text, { flag: "wx" });
    fs.renameSync(at(PARTIAL_RESULT_FILE), at(RESULT_FILE));
    return { completed: true, id: request.id };
  } catch (e) {
    return refused(why(e));
  }
}
