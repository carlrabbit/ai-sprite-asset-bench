import { describe, expect, test } from "bun:test";
import {
  animationTiming,
  encodeApngBytes,
  registerFrames,
} from "../../../src/preview/apng";
import { decodeApng } from "../../support/apng";
import { pixelAt } from "../../support/png";

describe("animation timing", () => {
  test("a loop omits the endpoint and keeps the whole duration", () => {
    const t = animationTiming(0, 1, 16, true);
    expect(t.frames.length).toBe(16);
    expect(t.frames.at(-1)?.time).toBeCloseTo(15 / 16, 12);
    expect(t.frames.every((f) => f.delayNum === 1 && f.delayDen === 16)).toBe(
      true,
    );
    expect(t.playSeconds).toBeCloseTo(1, 12);
    expect(t.maxErrorSeconds).toBe(0);
  });

  test("a short last interval is written without drift", () => {
    const t = animationTiming(0, 1.1, 16, true);
    expect(t.frames.length).toBe(18);
    expect(t.playSeconds).toBeCloseTo(1.1, 3);
    expect(t.maxErrorSeconds).toBeLessThanOrEqual(0.5e-4 + 1e-12);
    const last = t.frames.at(-1) as { delayNum: number; delayDen: number };
    expect(last.delayNum / last.delayDen).toBeCloseTo(1.1 - 17 / 16, 3);
  });

  test("a non-loop interval ends on the exact final time, held", () => {
    const t = animationTiming(0.1, 0.9, 10, false);
    expect(t.frames.length).toBe(9);
    expect(t.frames.at(-1)?.time).toBe(0.9);
    expect(t.playSeconds).toBeCloseTo(0.9, 9);
  });

  test("empty intervals and bad rates are refused", () => {
    expect(() => animationTiming(1, 1, 16, false)).toThrow();
    expect(() => animationTiming(0, 1, 0, false)).toThrow();
  });
});

/** A solid image of one color, placed at `offset` from the origin. */
const block = (
  width: number,
  height: number,
  offset: [number, number],
  rgba: readonly number[],
) => ({
  width,
  height,
  offset,
  data: new Uint8Array(
    Array.from({ length: width * height }, () => rgba).flat(),
  ),
});

describe("registration and encoding", () => {
  // two crops with different sizes and offsets around the same origin
  const registered = registerFrames([
    block(2, 1, [-1, -3], [255, 0, 0, 255]),
    block(1, 2, [1, -2], [0, 0, 255, 128]),
  ]);

  test("crops are placed by offset on their union, never re-centered", () => {
    expect([registered.width, registered.height]).toEqual([3, 3]);
    expect(registered.offset).toEqual([-1, -3]);
  });

  for (const loop of [true, false])
    test(`an independent reader recovers frames and delays (loop=${loop})`, () => {
      const out = decodeApng(
        encodeApngBytes(
          registered.width,
          registered.height,
          registered.frames.map((data, i) => ({
            data,
            delayNum: i + 1,
            delayDen: 16,
          })),
          loop,
        ),
      );
      expect(out.plays).toBe(loop ? 0 : 1);
      expect(out.frames.map((f) => f.delay)).toEqual([1 / 16, 2 / 16]);
      const [a, b] = out.frames.map((f) => f.image);
      expect(pixelAt(a as never, 0, 0)).toEqual([255, 0, 0, 255]);
      expect(pixelAt(a as never, 2, 1)[3]).toBe(0);
      expect(pixelAt(b as never, 2, 1)).toEqual([0, 0, 255, 128]);
      expect(pixelAt(b as never, 0, 0)[3]).toBe(0);
    });

  test("a frame of the wrong size is not written", () => {
    expect(() =>
      encodeApngBytes(
        2,
        2,
        [{ data: new Uint8Array(4), delayNum: 1, delayDen: 1 }],
        true,
      ),
    ).toThrow();
  });
});
