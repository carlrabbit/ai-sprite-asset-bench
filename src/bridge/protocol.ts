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
import { MAX_STRING_LENGTH } from "../domain/representation";

export const BRIDGE_PROTOCOL = 4;
export const DEFAULT_PORT = 48731;
/**
 * Largest frame: its body is decoded into one string by the receiver, and V8 in the editor cannot
 * hold a longer one (see `domain/representation`).
 */
export const MAX_FRAME_BYTES = MAX_STRING_LENGTH;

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

export function encodeFrame(message: unknown): Uint8Array {
  let body: Uint8Array;
  try {
    body = encoder.encode(JSON.stringify(message));
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    throw new ProtocolError(
      "bridge.frame-too-large",
      `the message cannot be serialized into one frame: ${e.message}`,
    );
  }
  if (body.length > MAX_FRAME_BYTES)
    throw new ProtocolError(
      "bridge.frame-too-large",
      `message of ${body.length} bytes exceeds the ${MAX_FRAME_BYTES} byte frame limit`,
    );
  const out = new Uint8Array(4 + body.length);
  new DataView(out.buffer).setUint32(0, body.length, false);
  out.set(body, 4);
  return out;
}

/**
 * Incremental frame decoder: accepts arbitrary fragmentation and coalescing of the byte stream
 * and returns every complete message. Throws ProtocolError for an oversized length or content
 * that is not UTF-8 JSON (the caller then drops the connection).
 */
export class FrameDecoder {
  private chunks: Uint8Array[] = [];
  private size = 0;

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
      if (len > MAX_FRAME_BYTES)
        throw new ProtocolError(
          "bridge.frame-too-large",
          `frame of ${len} bytes exceeds the ${MAX_FRAME_BYTES} byte limit`,
        );
      if (len === 0) throw new ProtocolError("bridge.bad-frame", "empty frame");
      if (this.size < 4 + len) break;
      const buf = this.flatten();
      const body = buf.subarray(4, 4 + len);
      this.chunks = buf.length > 4 + len ? [buf.subarray(4 + len)] : [];
      this.size = buf.length - 4 - len;
      try {
        out.push(JSON.parse(decoder.decode(body)));
      } catch {
        throw new ProtocolError("bridge.bad-frame", "frame is not UTF-8 JSON");
      }
    }
    return out;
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
