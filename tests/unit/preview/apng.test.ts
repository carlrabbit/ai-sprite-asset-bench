import { describe, expect, test } from "bun:test";
import {
  animationFrameCount,
  animationTiming,
  CanvasRangeError,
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

const seconds = (f: { delayNum: number; delayDen: number }): number =>
  f.delayNum / f.delayDen;
const representable = (f: { delayNum: number; delayDen: number }): boolean =>
  [f.delayNum, f.delayDen].every(
    (n) => Number.isInteger(n) && n >= 1 && n <= 65535,
  );

describe("APNG format bounds", () => {
  test("delays of many seconds are written exactly", () => {
    const t = animationTiming(0, 10, 0.1, false);
    expect(t.frames.map(seconds)).toEqual([10, 10]);
    expect(t.frames.every(representable)).toBe(true);
    const file = decodeApng(
      encodeApngBytes(
        1,
        1,
        t.frames.map((f) => ({ ...f, data: new Uint8Array(4) })),
        false,
      ),
    );
    expect(file.frames.map((f) => f.delay)).toEqual([10, 10]);
    expect(animationTiming(0, 65535, 1 / 65535, true).playSeconds).toBe(65535);
    expect(() => animationTiming(0, 70000, 1 / 70000, true)).toThrow(/longer/);
  });

  test("an interval below the delay resolution stays positive", () => {
    const t = animationTiming(0, 1 / 16 + 1e-7, 16, true);
    expect(t.frames.length).toBe(2);
    expect(t.frames.every(representable)).toBe(true);
    expect(t.maxErrorSeconds).toBeLessThanOrEqual(1 / 65535);
  });

  test("quantization does not accumulate", () => {
    const t = animationTiming(0, 100, 30.5, true);
    const total = t.frames.reduce((n, f) => n + seconds(f), 0);
    expect(Math.abs(total - 100)).toBeLessThan(1e-4);
    expect(t.maxErrorSeconds).toBeLessThan(1e-4);
  });

  test("there is no frame quota below what APNG can number", () => {
    expect(animationTiming(0, 2000, 10, true).frames.length).toBe(20000);
    expect(animationFrameCount(0, 2 ** 30, 1, true)).toBe(2 ** 30);
    expect(() => animationFrameCount(0, 2 ** 30, 1, false)).toThrow(/number/);
    expect(() => animationFrameCount(0, 1, 65536, true)).toThrow(/fps/);
  });

  test("a delay outside the format is not written", () => {
    for (const [delayNum, delayDen] of [
      [0, 1],
      [65536, 1],
      [1, 0],
      [1.5, 1],
    ] as const)
      expect(() =>
        encodeApngBytes(
          1,
          1,
          [{ data: new Uint8Array(4), delayNum, delayDen }],
          true,
        ),
      ).toThrow(/delay/);
  });
});

describe("registered canvas limits", () => {
  /** A 1x1 image whose pixels must not be read when the canvas is refused. */
  const at = (x: number, y: number) => ({
    width: 1,
    height: 1,
    offset: [x, y] as [number, number],
    get data(): Uint8Array {
      throw new Error("padding started");
    },
  });

  test("an unrepresentable union is refused before any padding", () => {
    for (const images of [
      [at(0, 0), at(3e9, 0)],
      [at(0, 0), at(1e8, 1e8)],
    ])
      expect(() => registerFrames(images)).toThrow(CanvasRangeError);
    expect(() => registerFrames([at(0, 0), at(9, 9)], 409)).toThrow(
      /10x10 pixels/,
    );
  });

  test("the number of frames is not limited by function arguments", () => {
    // one shared image a million times over: more than a spread argument list can carry. The
    // canvas is then refused, so nothing is padded; its size proves every offset was seen.
    const many = new Array(1_000_000).fill(at(0, 0));
    many[many.length - 1] = at(9, 9);
    expect(() => registerFrames(many, 1)).toThrow(/10x10 pixels/);
  });

  test("a canvas at the limit is registered", () => {
    // 10 rows of one filter byte and 10 RGBA pixels
    const pixel = block(1, 1, [0, 0], [1, 2, 3, 4]);
    const out = registerFrames([pixel, block(1, 1, [9, 9], [5, 6, 7, 8])], 410);
    expect([out.width, out.height]).toEqual([10, 10]);
  });
});
