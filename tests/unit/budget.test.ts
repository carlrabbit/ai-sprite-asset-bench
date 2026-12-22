import { describe, expect, test } from "bun:test";
import {
  fitCount,
  imageFits,
  LengthBudget,
  RESPONSE_BUDGET,
  rgbaBytes,
} from "../../src/domain/budget";
import type { ResolvedAnimation } from "../../src/domain/model";
import {
  EDITOR_MAX_STRING_LENGTH,
  MAX_BUFFER_BYTES,
} from "../../src/domain/representation";
import { eventOccurrences, MotionRangeError } from "../../src/realize/motion";

describe("response and image bounds", () => {
  test("the response budget stays inside the editor's string limit", () => {
    expect(RESPONSE_BUDGET).toBeLessThan(EDITOR_MAX_STRING_LENGTH);
  });

  test("a running JSON total refuses at the first contribution that passes the limit", () => {
    const sample = { name: "é日😀", v: [1, 2, 3] };
    // characters, not UTF-8 bytes: the astral pair counts 2, the accented letters 1 each
    const one = JSON.stringify(sample).length + 1;
    const b = new LengthBudget(one * 3);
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

  test("event lengths are estimated before occurrences are allocated", () => {
    const a = {
      id: "d#a",
      duration: 1,
      loop: true,
      events: [
        { time: 0.5, name: "é".repeat(1000), payload: "日".repeat(1000) },
      ],
    } as unknown as ResolvedAnimation;
    // 1000 periods of ~5 KB each: refused by a 100k-character budget, accepted by a 10 MB one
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
    expect(JSON.stringify(heavy).length).toBeGreaterThan(heavy.length);
  });
});
