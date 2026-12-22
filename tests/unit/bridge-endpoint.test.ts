import { describe, expect, test } from "bun:test";
import { endpointFromEnv } from "../../src/bridge-client/client";

describe("bridge endpoint configuration", () => {
  test("defaults and validation", () => {
    const ok = endpointFromEnv({ AI_SPRITE_BRIDGE_TOKEN: "t" });
    expect(ok.ok && ok.endpoint.port).toBe(48731);
    const noToken = endpointFromEnv({});
    expect(!noToken.ok && noToken.code).toBe("bridge.no-token");
    const badPort = endpointFromEnv({
      AI_SPRITE_BRIDGE_TOKEN: "t",
      AI_SPRITE_BRIDGE_PORT: "70000",
    });
    expect(!badPort.ok && badPort.code).toBe("bridge.bad-port");
    const remote = endpointFromEnv({
      AI_SPRITE_BRIDGE_TOKEN: "t",
      AI_SPRITE_BRIDGE_HOST: "192.168.1.5",
    });
    expect(!remote.ok && remote.code).toBe("bridge.not-loopback");
  });
});
