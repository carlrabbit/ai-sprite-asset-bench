// Local bridge protocol between the external MCP server and the editor plugin: a small typed,
// allowlisted product-operation RPC. Not MCP (the SDK owns that in the server process).
//
// Framing: a 4-byte big-endian unsigned length followed by that many bytes of UTF-8 JSON.
// Request: { id, op, args? }. Reply: { id, ok: true, result } or { id, ok: false, error }.
// The first request of every connection must be `hello` carrying the shared token and protocol
// version; anything else is refused and the connection closed.

// 2: motion (time-based) targets, `evaluate`/`set_time`, temporal `preview`. An older plugin would
// ignore the new request fields and answer with a static state, so the versions must match.
// 3: `produce` (sprite package production written directly by the plugin). An older plugin does not
// know the operation and must never be mistaken for one that can produce packages.
// 4: authoring appearance extension on `realize`.
// 5: `evaluate` rig inspection and animated (APNG) `preview`.
// 6: orientation sampling (preview selection, manifest 2) and the part-local appearance wire. An
// older plugin would silently drop a profile's orientations or misread the appearance.
export const BRIDGE_PROTOCOL = 6;
export const DEFAULT_PORT = 48731;
/**
 * Largest frame body in UTF-8 bytes: what the 4-byte unsigned length prefix can express. Whether
 * a body also fits one string is the receiver's limit, which counts UTF-16 code units, not bytes.
 */
export const MAX_FRAME_BYTES = 0xffff_ffff;
/**
 * Bound on an unauthenticated frame, so that a local process without the token cannot make the
 * editor buffer gigabytes. A `hello` (token, version, client name) is far smaller. A client must
 * wait for the hello reply before it sends anything else.
 */
export const HELLO_FRAME_BYTES = 64 * 1024;

/** Product operations the plugin exposes through the bridge (allowlist; no code execution). */
export const OPERATIONS = [
  "hello",
  "status",
  "validate",
  "realize",
  "describe",
  "list_projects",
  "set_pose",
  "evaluate",
  "set_time",
  "save",
  "open",
  "release",
  "preview",
  "produce",
] as const;
export type Operation = (typeof OPERATIONS)[number];
export const isOperation = (s: unknown): s is Operation =>
  typeof s === "string" && (OPERATIONS as readonly string[]).includes(s);

export interface BridgeRequest {
  readonly id: number;
  readonly op: string;
  readonly args?: unknown;
}
export interface BridgeError {
  readonly code: string;
  readonly message: string;
}
export type BridgeReply =
  | { readonly id: number; readonly ok: true; readonly result: unknown }
  | { readonly id: number; readonly ok: false; readonly error: BridgeError };

export interface HelloArgs {
  readonly token: string;
  readonly protocol: number;
  readonly client?: string;
}
export interface HelloResult {
  readonly protocol: number;
  readonly plugin: {
    readonly id: string;
    readonly version: string;
    readonly commit: string;
  };
  readonly host: { readonly name: string; readonly version: string };
  readonly operations: readonly string[];
}

export class ProtocolError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ProtocolError";
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

const tooLarge = (message: string): ProtocolError =>
  new ProtocolError("bridge.frame-too-large", message);

/**
 * One frame. `receiverMaxChars` is the longest string the receiver can hold, when the sender knows
 * it is shorter than its own (the MCP server sending to the editor).
 */
export function encodeFrame(
  message: unknown,
  receiverMaxChars = Number.POSITIVE_INFINITY,
): Uint8Array {
  try {
    const text = JSON.stringify(message);
    if (text.length > receiverMaxChars)
      throw tooLarge(
        `the message is ${text.length} characters long; the receiver can hold at most ${receiverMaxChars} in one string`,
      );
    const body = encoder.encode(text);
    if (body.length > MAX_FRAME_BYTES)
      throw tooLarge(
        `message of ${body.length} bytes exceeds the ${MAX_FRAME_BYTES} bytes a frame length can express`,
      );
    const out = new Uint8Array(4 + body.length);
    new DataView(out.buffer).setUint32(0, body.length, false);
    out.set(body, 4);
    return out;
  } catch (e) {
    // the runtime could not build the string or the buffer
    if (e instanceof RangeError)
      throw tooLarge(
        `the message cannot be serialized into one frame: ${e.message}`,
      );
    throw e;
  }
}

/**
 * Incremental frame decoder: accepts arbitrary fragmentation and coalescing of the byte stream
 * and returns every complete message. Throws ProtocolError for an oversized length or content
 * that is not UTF-8 JSON (the caller then drops the connection).
 */
export class FrameDecoder {
  private chunks: Uint8Array[] = [];
  private size = 0;

  /** `limit`: longest body accepted, in bytes; the plugin raises it after authentication. */
  constructor(public limit: number = MAX_FRAME_BYTES) {}

  push(chunk: Uint8Array): unknown[] {
    if (chunk.length > 0) {
      this.chunks.push(chunk);
      this.size += chunk.length;
    }
    const out: unknown[] = [];
    for (;;) {
      if (this.size < 4) break;
      // The length prefix is read without joining the chunks, so a large frame that arrives in
      // many pieces is copied once when it is complete, not on every piece.
      const len = this.length();
      if (len > this.limit)
        throw tooLarge(
          `frame of ${len} bytes exceeds the ${this.limit} byte limit`,
        );
      if (len === 0) throw new ProtocolError("bridge.bad-frame", "empty frame");
      if (this.size < 4 + len) break;
      out.push(this.take(len));
    }
    return out;
  }

  /** Removes one complete frame from the buffer and parses its body. */
  private take(len: number): unknown {
    try {
      const buf = this.flatten();
      const body = buf.subarray(4, 4 + len);
      this.chunks = buf.length > 4 + len ? [buf.subarray(4 + len)] : [];
      this.size = buf.length - 4 - len;
      return JSON.parse(decoder.decode(body));
    } catch (e) {
      // fatal UTF-8 decoding throws TypeError, JSON SyntaxError; anything else is capacity
      if (e instanceof TypeError || e instanceof SyntaxError)
        throw new ProtocolError("bridge.bad-frame", "frame is not UTF-8 JSON");
      throw tooLarge(
        `frame of ${len} bytes cannot be held by this runtime: ${(e as Error).message}`,
      );
    }
  }

  /** The big-endian length prefix, which may span chunks. */
  private length(): number {
    let value = 0;
    let read = 0;
    for (const c of this.chunks)
      for (let i = 0; i < c.length && read < 4; i++, read++)
        value = value * 256 + (c[i] as number);
    return value;
  }

  /** Bytes buffered for an incomplete frame. */
  get pending(): number {
    return this.size;
  }

  private flatten(): Uint8Array {
    if (this.chunks.length === 1) return this.chunks[0] as Uint8Array;
    const out = new Uint8Array(this.size);
    let at = 0;
    for (const c of this.chunks) {
      out.set(c, at);
      at += c.length;
    }
    this.chunks = [out];
    return out;
  }
}

export function parseRequest(value: unknown): BridgeRequest {
  if (typeof value !== "object" || value === null)
    throw new ProtocolError("bridge.bad-request", "request is not an object");
  const v = value as Record<string, unknown>;
  if (typeof v.id !== "number" || !Number.isInteger(v.id))
    throw new ProtocolError(
      "bridge.bad-request",
      "request id must be an integer",
    );
  if (typeof v.op !== "string")
    throw new ProtocolError(
      "bridge.bad-request",
      "request op must be a string",
    );
  return { id: v.id, op: v.op, args: v.args };
}

export function parseReply(value: unknown): BridgeReply {
  if (typeof value !== "object" || value === null)
    throw new ProtocolError("bridge.bad-reply", "reply is not an object");
  const v = value as Record<string, unknown>;
  if (typeof v.id !== "number")
    throw new ProtocolError("bridge.bad-reply", "reply id must be a number");
  if (v.ok === true) return { id: v.id, ok: true, result: v.result };
  const e = v.error as Record<string, unknown> | undefined;
  return {
    id: v.id,
    ok: false,
    error: {
      code: typeof e?.code === "string" ? e.code : "bridge.error",
      message: typeof e?.message === "string" ? e.message : "unspecified error",
    },
  };
}

/** Constant-time-ish comparison; the token is a local shared secret, not a credential for any service. */
export function tokenMatches(expected: string, given: unknown): boolean {
  if (typeof given !== "string" || expected.length === 0) return false;
  let diff = expected.length ^ given.length;
  const n = Math.max(expected.length, given.length);
  for (let i = 0; i < n; i++)
    diff |= (expected.charCodeAt(i) || 0) ^ (given.charCodeAt(i) || 0);
  return diff === 0;
}

export const LOOPBACK_HOSTS: ReadonlySet<string> = new Set([
  "127.0.0.1",
  "::1",
  "localhost",
]);
