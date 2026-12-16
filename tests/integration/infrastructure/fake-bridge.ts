import { createServer, type Server, type Socket } from "node:net";
import {
  BRIDGE_PROTOCOL,
  encodeFrame,
  FrameDecoder,
} from "../../../src/bridge/protocol";

/** A minimal stand-in bridge: hello, `status`, and `slow` (answered only when released). */
export function fakeBridge() {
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
        else if (m.op === "slow" || m.op === "list_projects")
          held.push(() =>
            reply(m.op === "slow" ? { slow: true } : { projects: [] }),
          );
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
