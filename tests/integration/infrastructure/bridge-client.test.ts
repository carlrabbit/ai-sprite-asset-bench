import { afterEach, describe, expect, test } from "bun:test";
import type { Server, Socket } from "node:net";
import { BridgeClient } from "../../../src/bridge-client/client";
import { fakeBridge } from "./fake-bridge";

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
