import { describe, expect, test } from "bun:test";
import {
  ByteBudget,
  fitCount,
  imageFits,
  RESPONSE_BUDGET,
  rgbaBytes,
  utf8Bytes,
} from "../../src/bridge/budget";
import { MAX_FRAME_BYTES } from "../../src/bridge/protocol";
import type { ResolvedAnimation } from "../../src/domain/model";
import {
  MAX_BUFFER_BYTES,
  MAX_STRING_LENGTH,
} from "../../src/domain/representation";
import { eventOccurrences, MotionRangeError } from "../../src/realize/motion";
import { jsonBytes } from "../../src/realize/utf8";

describe("response and image bounds", () => {
  test("utf8Bytes counts real UTF-8 bytes, not UTF-16 units", () => {
    for (const s of [
      "",
      "abc",
      "é",
      "日本語",
      "😀",
      "a😀é日",
      "\ud800",
      "x\udc00y",
    ])
      expect(utf8Bytes(s)).toBe(
        s.includes("\ud800") || s.includes("\udc00")
          ? new TextEncoder().encode(s).length // lone surrogates encode as U+FFFD
          : Buffer.byteLength(s, "utf8"),
      );
    expect(utf8Bytes("😀")).toBe(4);
    expect("😀".length).toBe(2);
    expect(utf8Bytes("日本語")).toBe(9);
  });

  test("the frame is one string; the response leaves an envelope allowance inside it", () => {
    expect(MAX_FRAME_BYTES).toBe(MAX_STRING_LENGTH);
    expect(RESPONSE_BUDGET).toBeLessThan(MAX_FRAME_BYTES);
  });

  test("a running JSON total refuses at the first contribution that passes the limit", () => {
    const sample = { name: "é日😀", v: [1, 2, 3] };
    const one = utf8Bytes(JSON.stringify(sample)) + 1;
    const b = new ByteBudget(one * 3);
    expect(b.addJson(sample)).toBe(true);
    expect(b.addJson(sample)).toBe(true);
    expect(b.addJson(sample)).toBe(true);
    expect(b.addJson(sample)).toBe(false);
    expect(b.used).toBe(one * 4);
    // the advice names a count that fits
    expect(fitCount(b.used, 4, b.limit)).toBe(3);
  });

  test("image preflight uses dimensions only (nothing is allocated)", () => {
    expect(rgbaBytes(100_000, 100_000)).toBe(4e10);
    expect(imageFits(100_000, 100_000, MAX_BUFFER_BYTES)).toBe(false);
    expect(imageFits(16_384, 16_384, MAX_BUFFER_BYTES)).toBe(true);
    expect(imageFits(2, 2, 16)).toBe(true);
    expect(imageFits(2, 2, 15)).toBe(false);
    expect(imageFits(Number.POSITIVE_INFINITY, 4, 100)).toBe(false);
  });

  test("event bytes are estimated before occurrences are allocated", () => {
    const a = {
      id: "d#a",
      duration: 1,
      loop: true,
      events: [
        { time: 0.5, name: "é".repeat(1000), payload: "日".repeat(1000) },
      ],
    } as unknown as ResolvedAnimation;
    // 1000 periods of ~5 KB each: refused by a 100 KB byte budget, accepted by a 10 MB one
    expect(() => eventOccurrences("i", a, 0, 0, 1000, 100_000)).toThrow(
      MotionRangeError,
    );
    expect(eventOccurrences("i", a, 0, 0, 1000, 10_000_000).length).toBe(1000);
  });
});

describe("A3 F12: resource accounting completeness", () => {
  test("JSON escaping is counted in the event estimate", () => {
    const heavy = '\u0001"\\'.repeat(1000); // 3 chars -> 6+2+2 bytes escaped each
    const mk = (payload: string) =>
      ({
        id: "d#a",
        duration: 1,
        loop: true,
        events: [{ time: 0.5, name: "n", payload }],
      }) as unknown as ResolvedAnimation;
    const plain = "x".repeat(3000); // same raw length, no escaping
    // a budget that fits 100 plain periods but not 100 escaped ones
    const estimatePlain = (n: number) =>
      eventOccurrences("i", mk(plain), 0, 0, n, 1e12).length;
    expect(estimatePlain(100)).toBe(100);
    const limit = 100 * (128 + 4 + 5 + 3 + 3000 + 100);
    expect(() =>
      eventOccurrences("i", mk(plain), 0, 0, 100, limit),
    ).not.toThrow();
    expect(() => eventOccurrences("i", mk(heavy), 0, 0, 100, limit)).toThrow(
      MotionRangeError,
    );
    expect(jsonBytes(heavy)).toBeGreaterThan(utf8Bytes(heavy));
  });
});
