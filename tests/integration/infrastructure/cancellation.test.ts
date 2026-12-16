// Cancellation and lifecycle: a cancelled wait releases everything it held and never claims that
// the editor stopped; an evaluation process ends with its request or with the server.
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { getEventListeners } from "node:events";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import * as net from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import {
  BRIDGE_PROTOCOL,
  encodeFrame,
  FrameDecoder,
  HELLO_FRAME_BYTES,
} from "../../../src/bridge/protocol";
import { BridgeClient } from "../../../src/mcp/client";
import { createMcpServer } from "../../../src/mcp/server";
import { Bridge, type Handlers } from "../../../src/plugin/bridge";
import { fakeBridge } from "./fake-bridge";

const SERVER = resolve(import.meta.dir, "../../../src/mcp/main.ts");
const servers: net.Server[] = [];
const made: string[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});
afterAll(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
});

const until = async (what: string, done: () => boolean): Promise<void> => {
  const end = Date.now() + 20_000;
  while (!done()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await Bun.sleep(25);
  }
};
const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const failure = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error("expected a failure");
    },
    (e: { code?: string; message: string }) => e,
  );

async function clientOn(options: { maxRequestChars?: number } = {}) {
  const fake = fakeBridge();
  servers.push(fake.server);
  const port = await fake.listen();
  const bridge = new BridgeClient(
    { host: "127.0.0.1", port, token: "t".repeat(16) },
    options,
  );
  return { fake, bridge };
}

describe("bridge client cancellation", () => {
  test("a cancelled wait releases its entry and listener; the connection and other requests go on", async () => {
    const { fake, bridge } = await clientOn();
    try {
      const cancel = new AbortController();
      const cancelled = failure(
        bridge.call("slow", {}, { signal: cancel.signal }),
      );
      const other = bridge.call("slow");
      await until("both requests", () => fake.held.length === 2);
      cancel.abort();
      const e = await cancelled;
      expect(e.code).toBe("bridge.cancelled");
      // it was sent: nothing may claim that the editor stopped
      expect(e.message).toMatch(/may still be running it/);
      expect(bridge.pendingRequests).toBe(1);
      expect(getEventListeners(cancel.signal, "abort")).toHaveLength(0);
      for (const release of fake.held) release(); // the late reply is dropped
      expect(await other).toMatchObject({ slow: true });
      expect(await bridge.call("status")).toEqual({ socket: 0 });
      expect(bridge.pendingRequests).toBe(0);
    } finally {
      bridge.close();
    }
  });

  test("a request cancelled before it is sent never reaches the editor", async () => {
    const { fake, bridge } = await clientOn();
    try {
      const cancel = new AbortController();
      cancel.abort();
      const e = await failure(
        bridge.call("slow", {}, { signal: cancel.signal }),
      );
      expect(e.message).toMatch(/did not receive it/);
      await bridge.call("status");
      expect(fake.held).toHaveLength(0);
    } finally {
      bridge.close();
    }
  });

  test("cancelling while the connection is still being opened ends the wait at once", async () => {
    const silent = net.createServer((s) => s.on("error", () => {}));
    servers.push(silent);
    await new Promise<void>((r) => silent.listen(0, "127.0.0.1", () => r()));
    const bridge = new BridgeClient(
      {
        host: "127.0.0.1",
        port: (silent.address() as net.AddressInfo).port,
        token: "t".repeat(16),
      },
      { connectTimeoutMs: 1_000 },
    );
    const cancel = new AbortController();
    const call = failure(bridge.call("slow", {}, { signal: cancel.signal }));
    cancel.abort();
    expect((await call).code).toBe("bridge.cancelled");
    await Bun.sleep(1_200); // the shared connection attempt ends on its own, unobserved
    expect(bridge.connected).toBe(false);
    expect(bridge.pendingRequests).toBeLessThanOrEqual(1);
    bridge.close();
    expect(bridge.pendingRequests).toBe(0);
  });

  test("a request longer than the editor can hold is refused before it is sent", async () => {
    const { bridge } = await clientOn({ maxRequestChars: 1_000 });
    try {
      // 200 characters, 600 bytes: the limit counts characters
      await bridge.call("status", { text: "\u65e5".repeat(200) });
      const e = await failure(
        bridge.call("status", { text: "x".repeat(1_000) }),
      );
      expect(e.code).toBe("bridge.frame-too-large");
      expect(bridge.pendingRequests).toBe(0);
      expect(await bridge.call("status")).toEqual({ socket: 0 });
    } finally {
      bridge.close();
    }
  });
});

describe("plugin bridge frames over real sockets", () => {
  const start = async () => {
    (globalThis as { requireNativeModule?: unknown }).requireNativeModule =
      () => net;
    const handlers = {
      // stands for a reply longer than the runtime can build (nothing is allocated)
      status: () => ({
        toJSON() {
          throw new RangeError("Invalid string length");
        },
      }),
    } as unknown as Handlers;
    const plugin = new Bridge(
      {
        pluginId: "p",
        pluginVersion: "0.0.0",
        pluginCommit: "development",
        hostName: "Blockbench",
        hostVersion: () => "x",
      },
      handlers,
    );
    const token = "t".repeat(16);
    const { port } = await plugin.start({ port: 0, token });
    return { plugin, port, token };
  };

  test("a reply that cannot be encoded is answered with an error, not left waiting", async () => {
    const { plugin, port, token } = await start();
    const bridge = new BridgeClient({ host: "127.0.0.1", port, token });
    try {
      const e = await failure(bridge.call("status"));
      expect(e.code).toBe("bridge.frame-too-large");
      expect(e.message).toMatch(/operation ran, but its reply/);
      expect(bridge.connected).toBe(true);
    } finally {
      bridge.close();
      await plugin.stop();
    }
  });

  test("before authentication only a hello-sized frame is buffered", async () => {
    const { plugin, port, token } = await start();
    const socket = net.connect({ host: "127.0.0.1", port });
    try {
      const replies: unknown[] = [];
      const decoder = new FrameDecoder();
      socket.on("data", (c) => replies.push(...decoder.push(c)));
      const header = new Uint8Array(4);
      new DataView(header.buffer).setUint32(0, HELLO_FRAME_BYTES + 1, false);
      socket.write(header);
      await until("the refusal", () => replies.length === 1);
      expect(replies[0]).toMatchObject({
        ok: false,
        error: { code: "bridge.frame-too-large" },
      });
      // a proper hello is far below the bound
      expect(
        encodeFrame({
          id: 1,
          op: "hello",
          args: { token, protocol: BRIDGE_PROTOCOL },
        }).length,
      ).toBeLessThan(1_000);
    } finally {
      socket.destroy();
      await plugin.stop();
    }
  });
});

describe("MCP request cancellation", () => {
  test("cancelling a tool call releases the bridge request it was waiting on", async () => {
    const { fake, bridge } = await clientOn();
    const server = createMcpServer({ bridge });
    const client = new Client({ name: "cancel-test", version: "1.0.0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    try {
      await server.connect(b);
      await client.connect(a as never);
      const cancel = new AbortController();
      const call = failure(
        client.callTool(
          { name: "list_projects", arguments: {} },
          { signal: cancel.signal },
        ),
      );
      await until("the bridge request", () => fake.held.length === 1);
      expect(bridge.pendingRequests).toBe(1);
      cancel.abort();
      await call;
      await until("the release", () => bridge.pendingRequests === 0);
      expect(bridge.connected).toBe(true);
      expect(fake.sockets).toHaveLength(1);
    } finally {
      await client.close();
      await server.close();
      bridge.close();
    }
  });

  /** A workspace whose module reports its process id and never finishes. */
  const endless = () => {
    const dir = mkdtempSync(join(tmpdir(), "cancel-"));
    made.push(dir);
    const pidFile = join(dir, "pid.txt");
    writeFileSync(
      join(dir, "spin.ts"),
      `import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(pidFile)}, String(process.pid));\nfor (;;) {}\n`,
    );
    const pid = async () => {
      await until("the evaluation process", () =>
        Boolean(existsSync(pidFile) && readFileSync(pidFile, "utf8")),
      );
      const value = Number(readFileSync(pidFile, "utf8"));
      rmSync(pidFile);
      return value;
    };
    return {
      call: {
        name: "validate",
        arguments: { workspace: dir, sources: ["spin.ts"] },
      },
      pid,
    };
  };

  test("cancelling during source evaluation ends the process; the server stays usable", async () => {
    const work = endless();
    const client = new Client({ name: "cancel-test", version: "1.0.0" });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [SERVER],
        stderr: "pipe",
      }),
    );
    try {
      const cancel = new AbortController();
      const call = failure(
        client.callTool(work.call, { signal: cancel.signal }),
      );
      const pid = await work.pid();
      expect(alive(pid)).toBe(true);
      cancel.abort();
      await call;
      await until("the process to end", () => !alive(pid));
      expect((await client.listTools()).tools.length).toBeGreaterThan(0);
    } finally {
      await client.close();
    }
  }, 60_000);

  test("server shutdown during an evaluation ends and reaps the process, then exits", async () => {
    const work = endless();
    const server = Bun.spawn([process.execPath, SERVER], {
      stdin: "pipe",
      stdout: "ignore",
      stderr: "ignore",
    });
    try {
      for (const message of [
        {
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "t", version: "1" },
          },
        },
        { method: "notifications/initialized" },
        { id: 2, method: "tools/call", params: work.call },
      ])
        server.stdin.write(
          `${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`,
        );
      server.stdin.flush();
      const pid = await work.pid();
      expect(pid).not.toBe(server.pid);
      server.stdin.end(); // the host closing the server
      expect(await server.exited).toBe(0);
      expect(alive(pid)).toBe(false);
    } finally {
      server.kill();
    }
  }, 60_000);
});
