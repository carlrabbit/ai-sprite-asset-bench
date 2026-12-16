import { describe, expect, test } from "bun:test";
import { endpointFromEnv } from "../../src/mcp/client";
import {
  BUILD,
  REFERENCE_VERSION,
  referenceIndex,
  SERVER_VERSION,
  SOURCES,
  TOPICS,
  topicByName,
} from "../../src/mcp/reference";
import { createMcpServer, TOOL_NAMES } from "../../src/mcp/server";

describe("reference", () => {
  test("every topic has text and the index lists all of them", () => {
    expect(TOPICS.length).toBeGreaterThanOrEqual(10);
    for (const t of TOPICS) {
      expect(t.text.length).toBeGreaterThan(100);
      expect(topicByName(t.name)).toBe(t);
      expect(referenceIndex()).toContain(t.name);
    }
    expect(topicByName("nope")).toBeUndefined();
  });
  test("provenance hashes every embedded document", () => {
    expect(SOURCES.length).toBeGreaterThanOrEqual(6);
    for (const s of SOURCES) expect(s.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(REFERENCE_VERSION.documentsSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(SERVER_VERSION).toMatch(/^\d+\.\d+\.\d+/);
    expect(BUILD.commit.length).toBeGreaterThan(0);
  });
});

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

describe("server definition", () => {
  test("constructs without an editor and names the tool set", () => {
    expect(TOOL_NAMES).toHaveLength(14);
    const s = createMcpServer({
      bridge: { code: "bridge.no-token", message: "x" },
    });
    expect(s).toBeDefined();
  });
});
