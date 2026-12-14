import { afterEach, describe, expect, test } from "bun:test";
import { createServer, type Server, type Socket } from "node:net";
import {
  BRIDGE_PROTOCOL,
  encodeFrame,
  FrameDecoder,
} from "../../../src/bridge/protocol";
import { BridgeClient } from "../../../src/mcp/client";

/** A minimal stand-in bridge: hello, `status`, and `slow` (answered only when released). */
function fakeBridge() {
  const sockets: Socket[] = [];
  const held: (() => void)[] = [];
  const server: Server = createServer((socket) => {
    sockets.push(socket);
    const decoder = new FrameDecoder();
    socket.on("error", () => {});
    socket.on("data", (chunk) => {
      for (const m of decoder.push(chunk) as {
        id: number;
        op: string;
      }[]) {
        const reply = (result: unknown) =>
          socket.write(encodeFrame({ id: m.id, ok: true, result }));
        if (m.op === "hello")
          reply({
            protocol: BRIDGE_PROTOCOL,
            plugin: { id: "p", version: "0.0.0", commit: "development" },
            host: { name: "Blockbench", version: "x" },
            operations: ["status", "slow"],
          });
        else if (m.op === "slow") held.push(() => reply({ slow: true }));
        else reply({ socket: sockets.indexOf(socket) });
      }
    });
  });
  return {
    sockets,
    held,
    server,
    listen: () =>
      new Promise<number>((resolve) =>
        server.listen(0, "127.0.0.1", () =>
          resolve((server.address() as { port: number }).port),
        ),
      ),
  };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const servers: Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

describe("bridge client connection identity", () => {
  test("late callbacks of an obsolete socket do not drop the replacement connection", async () => {
    const fake = fakeBridge();
    servers.push(fake.server);
    const port = await fake.listen();
    const client = new BridgeClient({ host: "127.0.0.1", port, token: "t" });
    try {
      expect(((await client.call("status")) as { socket: number }).socket).toBe(
        0,
      );
      const stale = (client as unknown as { socket: Socket }).socket;
      // The editor side drops the connection; the next call reconnects.
      fake.sockets[0]?.destroy();
      for (let i = 0; i < 50 && client.connected; i++) await wait(10);
      expect(client.connected).toBe(false);
      expect(((await client.call("status")) as { socket: number }).socket).toBe(
        1,
      );

      // A request is in flight on the new connection when the obsolete socket reports late.
      const inFlight = client.call("slow");
      await wait(50);
      stale.emit("error", new Error("late error from the old connection"));
      stale.emit("close");
      expect(client.connected).toBe(true);
      fake.held.shift()?.();
      expect(await inFlight).toEqual({ slow: true });
      expect(((await client.call("status")) as { socket: number }).socket).toBe(
        1,
      );
    } finally {
      client.close();
    }
  });

  test("a closed connection rejects its pending request and the next call reconnects", async () => {
    const fake = fakeBridge();
    servers.push(fake.server);
    const port = await fake.listen();
    const client = new BridgeClient({ host: "127.0.0.1", port, token: "t" });
    try {
      await client.call("status");
      const pending = client.call("slow");
      await wait(50);
      fake.sockets[0]?.destroy();
      await expect(pending).rejects.toMatchObject({
        code: "bridge.disconnected",
      });
      expect(((await client.call("status")) as { socket: number }).socket).toBe(
        1,
      );
    } finally {
      client.close();
    }
  });
});
