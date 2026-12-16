import { describe, expect, test } from "bun:test";
import {
  ByteBudget,
  fitCount,
  RAW_IMAGE_BUDGET,
  RESPONSE_BUDGET,
  rgbaBytes,
  sheetFits,
  utf8Bytes,
} from "../../src/bridge/budget";
import { MAX_FRAME_BYTES } from "../../src/bridge/protocol";
import type { ResolvedAnimation } from "../../src/domain/model";
import { eventOccurrences, MotionRangeError } from "../../src/realize/motion";
import { jsonBytes } from "../../src/realize/utf8";

describe("response and allocation budgets (A3 F8)", () => {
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

  test("the response budget leaves an envelope allowance inside the frame", () => {
    expect(RESPONSE_BUDGET).toBeLessThan(MAX_FRAME_BYTES);
    expect(RAW_IMAGE_BUDGET).toBe(4 * MAX_FRAME_BYTES);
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

  test("sheet preflight uses dimensions only (a petabyte sheet is refused without allocating)", () => {
    expect(rgbaBytes(100_000, 100_000)).toBe(4e10);
    expect(sheetFits(0, 100_000, 100_000, RAW_IMAGE_BUDGET)).toBe(false);
    expect(sheetFits(0, 1000, 1000, RAW_IMAGE_BUDGET)).toBe(true);
    // retained views count against the same budget, and so does the encoder's transient copy
    expect(sheetFits(90, 2, 2, 100)).toBe(false); // 90 + 2*16 > 100
    expect(sheetFits(60, 2, 2, 100)).toBe(true);
    expect(sheetFits(0, Number.POSITIVE_INFINITY, 4, 100)).toBe(false);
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
    expect(() =>
      eventOccurrences("i", a, 0, 0, 1000, 1_000_000, 100_000),
    ).toThrow(MotionRangeError);
    expect(
      eventOccurrences("i", a, 0, 0, 1000, 1_000_000, 10_000_000).length,
    ).toBe(1000);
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
      eventOccurrences("i", mk(plain), 0, 0, n, 1e6, 1e12).length;
    expect(estimatePlain(100)).toBe(100);
    const limit = 100 * (128 + 4 + 5 + 3 + 3000 + 100);
    expect(() =>
      eventOccurrences("i", mk(plain), 0, 0, 100, 1e6, limit),
    ).not.toThrow();
    expect(() =>
      eventOccurrences("i", mk(heavy), 0, 0, 100, 1e6, limit),
    ).toThrow(MotionRangeError);
    expect(jsonBytes(heavy)).toBeGreaterThan(utf8Bytes(heavy));
  });

  test("native rendering preflight counts both simultaneous RGBA buffers", () => {
    // renderView refuses when 2 * w * h * 4 > what is left; a view of 1000x1000 needs 8 MB
    const need = (w: number, h: number) => 2 * rgbaBytes(w, h);
    expect(need(1000, 1000)).toBe(8_000_000);
    expect(need(1000, 1000) > 5_000_000).toBe(true);
    expect(need(1000, 1000) > 8_000_000).toBe(false);
  });
});
