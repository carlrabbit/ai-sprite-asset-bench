import { describe, expect, test } from "bun:test";
import {
  encodeFrame,
  FrameDecoder,
  HELLO_FRAME_BYTES,
  ProtocolError,
  parseReply,
  parseRequest,
  tokenMatches,
} from "../../src/bridge/protocol";

const cat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

describe("bridge framing", () => {
  const m1 = { id: 1, op: "status" };
  const m2 = { id: 2, op: "realize", args: { text: "héllo ✓ — 𝔘" } };

  test("round trip", () => {
    expect(new FrameDecoder().push(encodeFrame(m2))).toEqual([m2]);
  });
  test("coalesced frames decode in order", () => {
    expect(
      new FrameDecoder().push(cat(encodeFrame(m1), encodeFrame(m2))),
    ).toEqual([m1, m2]);
  });
  test("byte-by-byte fragmentation decodes the same", () => {
    const bytes = cat(encodeFrame(m1), encodeFrame(m2));
    const d = new FrameDecoder();
    const out: unknown[] = [];
    for (const b of bytes) out.push(...d.push(Uint8Array.of(b)));
    expect(out).toEqual([m1, m2]);
    expect(d.pending).toBe(0);
  });
  test("a partial frame stays pending", () => {
    const bytes = encodeFrame(m2);
    const d = new FrameDecoder();
    expect(d.push(bytes.subarray(0, 7))).toEqual([]);
    expect(d.pending).toBe(7);
    expect(d.push(bytes.subarray(7))).toEqual([m2]);
  });
  test("oversized and malformed frames are protocol errors", () => {
    const big = new Uint8Array(4);
    new DataView(big.buffer).setUint32(0, HELLO_FRAME_BYTES + 1, false);
    expect(() => new FrameDecoder(HELLO_FRAME_BYTES).push(big)).toThrow(
      /exceeds/,
    );
    const zero = new Uint8Array(4);
    expect(() => new FrameDecoder().push(zero)).toThrow(ProtocolError);
    const junk = cat(
      Uint8Array.of(0, 0, 0, 3),
      new TextEncoder().encode("{x}"),
    );
    expect(() => new FrameDecoder().push(junk)).toThrow(ProtocolError);
    const bad = cat(Uint8Array.of(0, 0, 0, 2), Uint8Array.of(0xff, 0xfe));
    expect(() => new FrameDecoder().push(bad)).toThrow(ProtocolError);
  });
  test("request and reply validation", () => {
    expect(parseRequest({ id: 3, op: "x", args: 1 })).toEqual({
      id: 3,
      op: "x",
      args: 1,
    });
    expect(() => parseRequest({ id: "3", op: "x" })).toThrow(ProtocolError);
    expect(() => parseRequest(null)).toThrow(ProtocolError);
    expect(parseReply({ id: 1, ok: true, result: 5 })).toEqual({
      id: 1,
      ok: true,
      result: 5,
    });
    expect(
      parseReply({ id: 1, ok: false, error: { code: "c", message: "m" } }),
    ).toEqual({
      id: 1,
      ok: false,
      error: { code: "c", message: "m" },
    });
  });
  test("token comparison", () => {
    expect(tokenMatches("abc", "abc")).toBe(true);
    expect(tokenMatches("abc", "abd")).toBe(false);
    expect(tokenMatches("abc", "abcd")).toBe(false);
    expect(tokenMatches("", "")).toBe(false);
    expect(tokenMatches("abc", 5)).toBe(false);
  });
});
