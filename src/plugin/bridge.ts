// Plugin side of the local bridge: an owned loopback TCP listener, created through the plugin's
// permission-controlled `requireNativeModule("net")`, that serves the allowlisted product
// operations to external MCP server processes. It is optional (nothing listens until started),
// never closes user projects, and clears every socket and listener on stop/unload.
//
// The protocol (framing, hello/token handshake, correlation ids) lives in ../bridge/protocol.

import {
  BRIDGE_PROTOCOL,
  type BridgeError,
  type BridgeReply,
  encodeFrame,
  FrameDecoder,
  HELLO_FRAME_BYTES,
  type HelloResult,
  isOperation,
  MAX_FRAME_BYTES,
  type Operation,
  ProtocolError,
  parseRequest,
  tokenMatches,
} from "../bridge/protocol";

// Plugin-scoped require (Blockbench 5.2.x passes it into the plugin function; the renderer's
// main-world `require` does not exist). Looked up by plugin id and literal module name.
declare const requireNativeModule:
  | ((
      name: string,
      options?: {
        message?: string;
        optional?: boolean;
        show_permission_dialog?: boolean;
      },
    ) => unknown)
  | undefined;

interface NetSocket {
  on(event: "data", cb: (chunk: Uint8Array) => void): void;
  on(event: "close" | "end", cb: () => void): void;
  on(event: "error", cb: (e: Error) => void): void;
  write(data: Uint8Array, cb?: () => void): boolean;
  end(): void;
  destroy(): void;
  destroyed: boolean;
}
interface NetServer {
  listen(port: number, host: string, cb: () => void): void;
  close(cb?: () => void): void;
  once(event: "error", cb: (e: Error & { code?: string }) => void): void;
  off(event: "error", cb: (e: Error) => void): void;
  on(event: "error", cb: (e: Error) => void): void;
  address(): { port: number; address: string } | string | null;
  listening: boolean;
}
interface NetModule {
  createServer(onConnection: (socket: NetSocket) => void): NetServer;
}

export class BridgeStartError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "BridgeStartError";
  }
}

export interface BridgeOptions {
  /** 0 selects an ephemeral port (tests); the actual port is returned. */
  readonly port: number;
  readonly token: string;
  /** Show the permission prompt when `net` is not yet granted (explicit user action only). */
  readonly interactive?: boolean;
}

export interface BridgeStatus {
  readonly listening: boolean;
  readonly port: number | null;
  readonly connections: number;
  readonly authenticated: number;
  readonly requestsServed: number;
}

export type Handler = (args: unknown) => Promise<unknown> | unknown;
export type Handlers = Readonly<Record<Exclude<Operation, "hello">, Handler>>;

export interface BridgeIdentity {
  readonly pluginId: string;
  readonly pluginVersion: string;
  readonly pluginCommit: string;
  readonly hostName: string;
  readonly hostVersion: () => string;
}

function acquireNet(interactive: boolean): NetModule {
  if (typeof requireNativeModule !== "function")
    throw new BridgeStartError(
      "bridge.no-native-require",
      "this runtime does not provide the plugin-scoped requireNativeModule (needs Blockbench Desktop 5.2.x loading the plugin as a desktop plugin)",
    );
  let net: unknown;
  try {
    net = interactive
      ? requireNativeModule("net", {
          message:
            "AI Sprite Asset Bench opens a local MCP bridge on 127.0.0.1 (loopback only) so a local coding agent can validate, realize and preview assets. No remote access.",
          optional: true,
        })
      : requireNativeModule("net", { show_permission_dialog: false });
  } catch (e) {
    throw new BridgeStartError(
      "bridge.permission-unavailable",
      `the net module is not available to this plugin: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  if (!net)
    throw new BridgeStartError(
      "bridge.permission-denied",
      "the plugin has no permission to use the net module (not granted, or denied). Start the bridge from the editor action to be asked, or grant it in the plugin permission dialog",
    );
  return net as NetModule;
}

export class Bridge {
  private server: NetServer | null = null;
  private port: number | null = null;
  private readonly sockets = new Set<NetSocket>();
  private authenticated = 0;
  private served = 0;
  private token = "";
  /** A listener that was created but is not yet publishable (listen pending). */
  private starting: { server: NetServer; abort: () => void } | null = null;

  constructor(
    private readonly identity: BridgeIdentity,
    private readonly handlers: Handlers,
  ) {}

  status(): BridgeStatus {
    return {
      listening: this.server !== null,
      port: this.port,
      connections: this.sockets.size,
      authenticated: this.authenticated,
      requestsServed: this.served,
    };
  }

  async start(options: BridgeOptions): Promise<{ port: number }> {
    if (this.server || this.starting)
      throw new BridgeStartError(
        "bridge.already-started",
        this.server
          ? `the bridge already listens on 127.0.0.1:${this.port}; stop it first`
          : "the bridge is already starting; wait for it or stop it first",
      );
    if (!options.token || options.token.length < 8)
      throw new BridgeStartError(
        "bridge.bad-token",
        "the bridge needs a token of at least 8 characters",
      );
    if (
      !Number.isInteger(options.port) ||
      options.port < 0 ||
      options.port > 65535
    )
      throw new BridgeStartError(
        "bridge.bad-port",
        `invalid port ${options.port}`,
      );
    const net = acquireNet(options.interactive ?? false);
    // The token is captured per listener: only this listener's identity is ever served by it.
    const token = options.token;
    const server = net.createServer((socket) => this.accept(socket, token));
    // Reserve and track the listener before awaiting readiness, so overlapping starts are refused
    // and stop()/unload during the pending listen can dispose it.
    let abort = (): void => {};
    const ready = new Promise<void>((resolve, reject) => {
      abort = () =>
        reject(
          new BridgeStartError(
            "bridge.stopped-while-starting",
            "the bridge was stopped while it was starting",
          ),
        );
      const onError = (e: Error & { code?: string }) => {
        reject(
          new BridgeStartError(
            e.code === "EADDRINUSE"
              ? "bridge.port-in-use"
              : "bridge.listen-failed",
            e.code === "EADDRINUSE"
              ? `port ${options.port} is already in use on 127.0.0.1 (another editor profile? choose a different port)`
              : `could not listen on 127.0.0.1:${options.port}: ${e.message}`,
          ),
        );
      };
      server.once("error", onError);
      // Loopback only; never a public interface.
      server.listen(options.port, "127.0.0.1", () => {
        server.off("error", onError as (e: Error) => void);
        resolve();
      });
    });
    const pending = { server, abort };
    this.starting = pending;
    try {
      await ready;
    } catch (e) {
      if (this.starting === pending) this.starting = null;
      try {
        server.close();
      } catch {}
      throw e;
    }
    if (this.starting !== pending) {
      // Stopped while the listen callback was already on its way: never publish a stopped instance.
      try {
        server.close();
      } catch {}
      throw new BridgeStartError(
        "bridge.stopped-while-starting",
        "the bridge was stopped while it was starting",
      );
    }
    this.starting = null;
    server.on(
      "error",
      () => {}, // a runtime listener error must not become an unhandled exception in the editor
    );
    const addr = server.address();
    this.port = typeof addr === "object" && addr ? addr.port : options.port;
    this.token = token;
    this.server = server;
    return { port: this.port };
  }

  /** Stop listening and drop every connection. Idempotent; never touches projects. */
  async stop(): Promise<void> {
    const pending = this.starting;
    this.starting = null;
    if (pending) {
      pending.abort();
      try {
        pending.server.close();
      } catch {}
    }
    const server = this.server;
    this.server = null;
    this.port = null;
    for (const s of [...this.sockets]) {
      try {
        s.destroy();
      } catch {}
    }
    this.sockets.clear();
    this.authenticated = 0;
    if (server)
      await new Promise<void>((resolve) => {
        try {
          server.close(() => resolve());
        } catch {
          resolve();
        }
      });
  }

  private accept(socket: NetSocket, token: string): void {
    this.sockets.add(socket);
    const decoder = new FrameDecoder(HELLO_FRAME_BYTES);
    let authed = false;
    const send = (message: BridgeReply): void => {
      if (socket.destroyed) return;
      let frame: Uint8Array;
      try {
        frame = encodeFrame(message);
      } catch (e) {
        // The client waits without a deadline: a reply that cannot be encoded is still answered.
        frame = encodeFrame({
          id: message.id,
          ok: false,
          error: {
            code: e instanceof ProtocolError ? e.code : "bridge.internal-error",
            message: `the operation ran, but its reply could not be sent: ${e instanceof Error ? e.message : String(e)}`,
          },
        });
      }
      try {
        socket.write(frame);
      } catch {}
    };
    const reject = (id: number, error: BridgeError): void => {
      send({ id, ok: false, error });
    };
    const drop = (): void => {
      if (authed) {
        authed = false;
        this.authenticated = Math.max(0, this.authenticated - 1);
      }
      this.sockets.delete(socket);
    };
    const closeAfterWrite = (): void => {
      try {
        socket.end();
      } catch {}
      setTimeout(() => {
        try {
          socket.destroy();
        } catch {}
      }, 200);
    };

    socket.on("data", (chunk) => {
      let messages: unknown[];
      try {
        messages = decoder.push(chunk);
      } catch (e) {
        const pe = e instanceof ProtocolError ? e : null;
        reject(0, {
          code: pe?.code ?? "bridge.bad-frame",
          message: pe?.message ?? "malformed frame",
        });
        closeAfterWrite();
        return;
      }
      for (const raw of messages) {
        let req: ReturnType<typeof parseRequest>;
        try {
          req = parseRequest(raw);
        } catch (e) {
          reject(0, {
            code: e instanceof ProtocolError ? e.code : "bridge.bad-request",
            message: e instanceof Error ? e.message : "bad request",
          });
          closeAfterWrite();
          return;
        }
        if (!authed) {
          if (req.op !== "hello") {
            reject(req.id, {
              code: "bridge.unauthorized",
              message:
                "the first request on a connection must be hello with the bridge token",
            });
            closeAfterWrite();
            return;
          }
          const args = (req.args ?? {}) as {
            token?: unknown;
            protocol?: unknown;
          };
          if (!tokenMatches(token, args.token)) {
            reject(req.id, {
              code: "bridge.unauthorized",
              message: "the bridge token does not match this editor instance",
            });
            closeAfterWrite();
            return;
          }
          if (args.protocol !== BRIDGE_PROTOCOL) {
            reject(req.id, {
              code: "bridge.protocol-mismatch",
              message: `this plugin speaks bridge protocol ${BRIDGE_PROTOCOL}, the client sent ${String(args.protocol)}; install matching plugin and server versions`,
            });
            closeAfterWrite();
            return;
          }
          authed = true;
          decoder.limit = MAX_FRAME_BYTES;
          this.authenticated += 1;
          const result: HelloResult = {
            protocol: BRIDGE_PROTOCOL,
            plugin: {
              id: this.identity.pluginId,
              version: this.identity.pluginVersion,
              commit: this.identity.pluginCommit,
            },
            host: {
              name: this.identity.hostName,
              version: this.identity.hostVersion(),
            },
            operations: Object.keys(this.handlers),
          };
          send({ id: req.id, ok: true, result });
          continue;
        }
        void this.dispatch(req.id, req.op, req.args, send);
      }
    });
    socket.on("close", drop);
    socket.on("end", () => {});
    socket.on("error", () => {
      drop();
      try {
        socket.destroy();
      } catch {}
    });
  }

  private async dispatch(
    id: number,
    op: string,
    args: unknown,
    send: (m: BridgeReply) => void,
  ): Promise<void> {
    if (!isOperation(op) || op === "hello") {
      send({
        id,
        ok: false,
        error: {
          code: "bridge.unknown-operation",
          message: `operation '${op}' is not available through the bridge`,
        },
      });
      return;
    }
    const handler = this.handlers[op];
    try {
      const result = await handler(args);
      this.served += 1;
      send({ id, ok: true, result });
    } catch (e) {
      const code =
        e instanceof BadArguments
          ? "bridge.bad-arguments"
          : "bridge.internal-error";
      send({
        id,
        ok: false,
        error: { code, message: e instanceof Error ? e.message : String(e) },
      });
    }
  }
}

/** Thrown by handlers for argument shapes the operation cannot accept. */
export class BadArguments extends Error {}
