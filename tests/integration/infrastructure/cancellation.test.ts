// Cancellation and lifecycle: a cancelled wait releases everything it held and never claims that
// the editor stopped. Cancellation of source evaluation and of managed runs: managed.test.ts.
import { afterEach, describe, expect, test } from "bun:test";
import { getEventListeners } from "node:events";
import * as net from "node:net";
import {
  BRIDGE_PROTOCOL,
  encodeFrame,
  FrameDecoder,
  HELLO_FRAME_BYTES,
} from "../../../src/bridge/protocol";
import { BridgeClient } from "../../../src/bridge-client/client";
import { Bridge, type Handlers } from "../../../src/plugin/bridge";
import { fakeBridge } from "./fake-bridge";

const servers: net.Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

const until = async (what: string, done: () => boolean): Promise<void> => {
  const end = Date.now() + 20_000;
  while (!done()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await Bun.sleep(25);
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
