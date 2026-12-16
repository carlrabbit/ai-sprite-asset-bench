// Bridge client used by the MCP server process: one lazily opened, authenticated loopback
// connection to the editor plugin, request/reply correlation by id, per-request deadlines and
// clean failure when the editor goes away. Reconnects on the next call (no reinstall needed).

import { connect, type Socket } from "node:net";
import {
  BRIDGE_PROTOCOL,
  DEFAULT_PORT,
  encodeFrame,
  FrameDecoder,
  type HelloResult,
  LOOPBACK_HOSTS,
  ProtocolError,
  parseReply,
} from "../bridge/protocol";
import { EDITOR_MAX_STRING_LENGTH } from "../domain/representation";

export class BridgeUnavailable extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "BridgeUnavailable";
  }
}

export interface BridgeEndpoint {
  readonly host: string;
  readonly port: number;
  /** Shared secret; never logged or returned in results. */
  readonly token: string;
}

/** Endpoint from environment variables (AI_SPRITE_BRIDGE_PORT / _TOKEN / _HOST). */
export function endpointFromEnv(
  env: Record<string, string | undefined> = process.env,
):
  | { ok: true; endpoint: BridgeEndpoint }
  | { ok: false; code: string; message: string } {
  const host = env.AI_SPRITE_BRIDGE_HOST?.trim() || "127.0.0.1";
  if (!LOOPBACK_HOSTS.has(host))
    return {
      ok: false,
      code: "bridge.not-loopback",
      message: `AI_SPRITE_BRIDGE_HOST must be a loopback address (127.0.0.1, ::1 or localhost); got '${host}'`,
    };
  const rawPort = env.AI_SPRITE_BRIDGE_PORT?.trim();
  const port = rawPort ? Number(rawPort) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    return {
      ok: false,
      code: "bridge.bad-port",
      message: `AI_SPRITE_BRIDGE_PORT must be an integer in 1..65535; got '${rawPort}'`,
    };
  const token = env.AI_SPRITE_BRIDGE_TOKEN?.trim();
  if (!token)
    return {
      ok: false,
      code: "bridge.no-token",
      message:
        "AI_SPRITE_BRIDGE_TOKEN is not set. Set it (in the MCP server's environment) to the token shown by the editor's 'Start local MCP bridge...' action",
    };
  return { ok: true, endpoint: { host, port, token } };
}

interface Pending {
  resolve(v: unknown): void;
  reject(e: unknown): void;
  timer?: ReturnType<typeof setTimeout>;
}

export interface ClientOptions {
  readonly connectTimeoutMs?: number;
  /**
   * Caller-chosen deadline for one request. None by default: realization, rendering and
   * publication take as long as the asset needs, and a lost connection ends the wait.
   */
  readonly requestTimeoutMs?: number;
  /** Longest request the receiving editor can hold as one string (tests narrow it). */
  readonly maxRequestChars?: number;
  readonly clientName?: string;
}

export interface CallOptions {
  /** Ends the caller's wait. It cannot stop an operation the editor has already received. */
  readonly signal?: AbortSignal | undefined;
  readonly timeoutMs?: number;
}

const notSent = (op: string): BridgeUnavailable =>
  new BridgeUnavailable(
    "bridge.cancelled",
    `'${op}' was cancelled before it was sent; the editor did not receive it`,
  );

/** `work`, unless `signal` aborts first. The shared work itself carries on. */
function orAbort<T>(
  work: Promise<T>,
  signal: AbortSignal | undefined,
  op: string,
): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    const abort = (): void => reject(notSent(op));
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    work
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

export class BridgeClient {
  private socket: Socket | null = null;
  private ready: Promise<HelloResult> | null = null;
  private hello: HelloResult | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();

  constructor(
    private readonly endpoint: BridgeEndpoint,
    private readonly options: ClientOptions = {},
  ) {}

  get connected(): boolean {
    return (
      this.hello !== null && this.socket !== null && !this.socket.destroyed
    );
  }
  /** Requests still waiting for a reply. */
  get pendingRequests(): number {
    return this.pending.size;
  }
  get info(): HelloResult | null {
    return this.connected ? this.hello : null;
  }

  /** Connect and authenticate (idempotent while connected). */
  async open(): Promise<HelloResult> {
    if (this.connected && this.hello) return this.hello;
    if (!this.ready) {
      this.ready = this.dial().finally(() => {
        this.ready = null;
      });
    }
    return this.ready;
  }

  private dial(): Promise<HelloResult> {
    const { host, port, token } = this.endpoint;
    const connectTimeout = this.options.connectTimeoutMs ?? 3000;
    return new Promise<HelloResult>((resolve, reject) => {
      const socket = connect({ host, port });
      const decoder = new FrameDecoder();
      let settled = false;
      const fail = (e: BridgeUnavailable): void => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          try {
            socket.destroy();
          } catch {}
          reject(e);
        }
      };
      const timer = setTimeout(
        () =>
          fail(
            new BridgeUnavailable(
              "bridge.connect-timeout",
              `no answer from the editor bridge at ${host}:${port} within ${connectTimeout} ms`,
            ),
          ),
        connectTimeout,
      );
      socket.on("error", (e: NodeJS.ErrnoException) => {
        if (!settled)
          fail(
            new BridgeUnavailable(
              e.code === "ECONNREFUSED"
                ? "bridge.unreachable"
                : "bridge.connect-failed",
              e.code === "ECONNREFUSED"
                ? `no editor bridge is listening on ${host}:${port}. Start Blockbench with the AI Sprite Asset Bench plugin and run 'Start local MCP bridge...' (or enable autostart), and check AI_SPRITE_BRIDGE_PORT`
                : `could not connect to ${host}:${port}: ${e.message}`,
            ),
          );
        else this.teardownIf(socket, `connection error: ${e.message}`);
      });
      socket.on("close", () => {
        if (!settled)
          fail(
            new BridgeUnavailable(
              "bridge.closed",
              `the editor bridge at ${host}:${port} closed the connection during the handshake (wrong token or protocol?)`,
            ),
          );
        this.teardownIf(socket, "the editor bridge connection closed");
      });
      socket.on("data", (chunk: Uint8Array) => {
        // Late data from an obsolete connection must not touch the current one.
        if (settled && this.socket !== socket) return;
        let messages: unknown[];
        try {
          messages = decoder.push(chunk);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          if (!settled) fail(new BridgeUnavailable("bridge.bad-frame", msg));
          else
            this.teardownIf(
              socket,
              `invalid data from the editor bridge: ${msg}`,
            );
          return;
        }
        for (const raw of messages) {
          const reply = parseReply(raw);
          if (!settled && reply.id === 0 && !reply.ok) {
            fail(new BridgeUnavailable(reply.error.code, reply.error.message));
            return;
          }
          // Id 0 after the handshake: the editor rejected the stream itself and will close it.
          if (settled && reply.id === 0 && !reply.ok) {
            this.teardown(reply.error.message, reply.error.code);
            return;
          }
          // No entry: the caller stopped waiting (cancelled or timed out); the reply is dropped.
          const p = this.pending.get(reply.id);
          if (!p) continue;
          this.pending.delete(reply.id);
          clearTimeout(p.timer);
          if (reply.ok) p.resolve(reply.result);
          else
            p.reject(
              new BridgeUnavailable(reply.error.code, reply.error.message),
            );
        }
      });
      socket.on("connect", () => {
        // Settle whatever the previous connection still owed before this one becomes current.
        if (this.socket && this.socket !== socket)
          this.teardown("the previous editor bridge connection was replaced");
        this.socket = socket;
        const id = this.allocate();
        this.pending.set(id, {
          timer: setTimeout(
            () =>
              fail(
                new BridgeUnavailable(
                  "bridge.connect-timeout",
                  "the editor bridge did not answer the handshake",
                ),
              ),
            connectTimeout,
          ),
          resolve: (v) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            this.hello = v as HelloResult;
            resolve(this.hello);
          },
          reject: (e) =>
            fail(
              e instanceof BridgeUnavailable
                ? e
                : new BridgeUnavailable("bridge.handshake-failed", String(e)),
            ),
        });
        socket.write(
          encodeFrame({
            id,
            op: "hello",
            args: {
              token,
              protocol: BRIDGE_PROTOCOL,
              client: this.options.clientName ?? "ai-sprite-asset-bench-mcp",
            },
          }),
        );
      });
    });
  }

  private allocate(): number {
    return this.nextId++;
  }

  /** Tear down only when `socket` is still the current connection (callbacks of obsolete sockets are ignored). */
  private teardownIf(socket: Socket, reason: string): void {
    if (this.socket === socket) this.teardown(reason);
  }

  private teardown(reason: string, code = "bridge.disconnected"): void {
    const s = this.socket;
    this.socket = null;
    this.hello = null;
    try {
      s?.destroy();
    } catch {}
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new BridgeUnavailable(code, reason));
      this.pending.delete(id);
    }
  }

  /** Call an allowlisted product operation; resolves with the operation's result (domain failures included). */
  async call(
    op: string,
    args?: unknown,
    options: CallOptions = {},
  ): Promise<unknown> {
    const { signal } = options;
    if (signal?.aborted) throw notSent(op);
    await orAbort(this.open(), signal, op);
    if (signal?.aborted) throw notSent(op);
    const socket = this.socket;
    if (!socket || socket.destroyed)
      throw new BridgeUnavailable(
        "bridge.disconnected",
        "the editor bridge connection was lost",
      );
    const id = this.allocate();
    const deadline = options.timeoutMs ?? this.options.requestTimeoutMs;
    return new Promise<unknown>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      // Every way out releases the entry, its timer and the abort listener.
      const release = (): void => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        this.pending.delete(id);
      };
      const fail = (e: unknown): void => {
        release();
        reject(e);
      };
      const onAbort = (): void =>
        fail(
          new BridgeUnavailable(
            "bridge.cancelled",
            `the wait for '${op}' was cancelled after the request had been sent. The editor may still be running it and can complete it; check the editor before repeating a mutating operation`,
          ),
        );
      if (deadline !== undefined)
        timer = setTimeout(
          () =>
            fail(
              new BridgeUnavailable(
                "bridge.timeout",
                `'${op}' did not complete within ${deadline} ms. The editor may still be working on it; check the editor before repeating a mutating operation`,
              ),
            ),
          deadline,
        );
      signal?.addEventListener("abort", onAbort, { once: true });
      this.pending.set(id, {
        resolve: (v) => {
          release();
          resolve(v);
        },
        reject: fail,
        timer,
      });
      try {
        socket.write(
          encodeFrame(
            { id, op, args },
            this.options.maxRequestChars ?? EDITOR_MAX_STRING_LENGTH,
          ),
        );
      } catch (e) {
        fail(
          new BridgeUnavailable(
            e instanceof ProtocolError ? e.code : "bridge.write-failed",
            e instanceof Error ? e.message : String(e),
          ),
        );
      }
    });
  }

  close(): void {
    this.teardown("client closed");
  }
}
