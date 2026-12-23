// The private, transient data handoff between the CLI and the plugin of the editor it owns. The
// control call over CDP carries only an operation name and a directory; requests, results and
// binary artifacts are files in that directory. Not a public format: both ends are built from the
// same checkout for one invocation.

export const LOCAL_OPERATIONS = [
  "realize",
  "evaluate",
  "preview",
  "produce",
  "release",
  "evaluateParticles",
  "previewParticles",
  "produceParticles",
] as const;
export type LocalOperation = (typeof LOCAL_OPERATIONS)[number];

export const REQUEST_FILE = "request.json";
export const RESULT_FILE = "result.json";
/** A result is written under this name and renamed once complete. */
export const PARTIAL_RESULT_FILE = "result.json.part";

export interface LocalRequest {
  /** Identity of this one dispatch; the result must repeat it. */
  readonly id: string;
  readonly operation: LocalOperation;
  readonly args: unknown;
}

export interface LocalResult {
  readonly id: string;
  readonly operation: LocalOperation;
  /** The operation's own result, domain failures included. */
  readonly outcome?: unknown;
  /** The operation did not return a result. */
  readonly error?: { readonly code: string; readonly message: string };
  /** Binary files written beside the result: name to byte length. */
  readonly files?: Readonly<Record<string, number>>;
}

/** The only value returned through CDP. */
export interface LocalAck {
  readonly completed: boolean;
  readonly id?: string;
  /** Short diagnosis when no result file could be produced. */
  readonly error?: string;
}
