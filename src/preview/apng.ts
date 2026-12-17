// Animated color preview: frame timing, registration and APNG bytes. Pure and host independent.
// An APNG here is inspection output only; it never changes a production package.

import { MAX_BUFFER_BYTES } from "../domain/representation";
import {
  be32,
  concatBytes,
  frameSchedule,
  PNG_SIGNATURE,
  pngChunk,
  pngHeader,
  pngScanlines,
  storedZlib,
  timedFrameCount,
} from "./production";

// What the format can hold. A delay is two unsigned 16-bit integers (seconds as num/den); the
// PNG family limits 32-bit fields to 2^31-1, which bounds the image size and, through the two
// sequence numbers each further frame uses, the number of frames.
const MAX_U16 = 65535;
const MAX_PNG_INT = 2 ** 31 - 1;
export const MAX_APNG_FRAMES = 2 ** 30;

/**
 * Denominators of a delay that is not a whole 1/fps, finest resolution of 0.1 ms first; coarser
 * ones reach longer delays.
 */
const DENOMINATORS = [10000, 1000, 100, 10, 1] as const;

/**
 * A positive representable delay near `seconds`. A rounded-away or shorter interval gets the
 * finest step the format has.
 */
function delayFraction(
  seconds: number,
  preferred: number | null,
): { num: number; den: number } {
  for (const den of preferred === null ? DENOMINATORS : [preferred]) {
    const num = Math.round(seconds * den);
    if (num >= 1 && num <= MAX_U16) return { num, den };
  }
  const num = Math.max(1, Math.round(seconds * MAX_U16));
  if (num > MAX_U16)
    throw new Error(
      `a frame interval of ${seconds} s is longer than the ${MAX_U16} s an APNG delay can hold`,
    );
  return { num, den: MAX_U16 };
}

export interface AnimationFrameTime {
  /** Seconds at which the scene is evaluated. */
  readonly time: number;
  /** Frame delay as written to the file: `delayNum / delayDen` seconds. */
  readonly delayNum: number;
  readonly delayDen: number;
}

export interface AnimationTiming {
  readonly from: number;
  readonly to: number;
  readonly fps: number;
  readonly loop: boolean;
  readonly frames: readonly AnimationFrameTime[];
  /** Sum of the written delays, seconds. */
  readonly playSeconds: number;
  /** Largest difference between a written frame boundary and the sampled one, seconds. */
  readonly maxErrorSeconds: number;
}

/**
 * Number of frames of the interval, without building them. Throws for an empty interval, a rate
 * whose frame interval is below the shortest APNG delay, or more frames than APNG can number.
 */
export function animationFrameCount(
  from: number,
  to: number,
  fps: number,
  loop: boolean,
): number {
  if (!(Number.isFinite(from) && Number.isFinite(to) && from >= 0 && to > from))
    throw new Error(`animation interval [${from}, ${to}] must be non-empty`);
  if (!(Number.isFinite(fps) && fps > 0 && fps <= MAX_U16))
    throw new Error(`animation fps must be in (0, ${MAX_U16}]; got ${fps}`);
  const count = timedFrameCount(fps, to - from) + (loop ? 0 : 1);
  if (count > MAX_APNG_FRAMES)
    throw new Error(
      `${count} frames are more than the ${MAX_APNG_FRAMES} an APNG can number`,
    );
  return count;
}

/**
 * Sampling of the interval [from, to] at `fps`. A loop omits the endpoint (it is the first frame of
 * the next iteration) and its last delay is the rest of the interval. A non-looping animation ends
 * on the exact endpoint, shown for one frame interval, and plays once. Delays are rounded on the
 * cumulative boundaries, so the error never accumulates.
 */
export function animationTiming(
  from: number,
  to: number,
  fps: number,
  loop: boolean,
): AnimationTiming {
  animationFrameCount(from, to, fps, loop);
  const length = to - from;
  const schedule = frameSchedule(fps, length, loop);
  const samples: { at: number; duration: number }[] = [];
  for (let i = 0; i < schedule.count; i++) {
    const f = schedule.at(i);
    // the terminal hold of a non-looping schedule is displayed for one frame interval
    samples.push({
      at: f.timeSeconds,
      duration: (f.durationSeconds as number) || 1 / fps,
    });
  }
  const exact =
    Number.isInteger(fps) &&
    samples.every((s) => Math.abs(s.duration - 1 / fps) < 1e-9);
  let elapsed = 0;
  let written = 0;
  let error = 0;
  const frames = samples.map((s): AnimationFrameTime => {
    elapsed += s.duration;
    // the delay makes up for what rounding of the earlier ones left, so no error accumulates
    const { num, den } = delayFraction(elapsed - written, exact ? fps : null);
    written += num / den;
    error = Math.max(error, Math.abs(written - elapsed));
    return {
      time: from + s.at === 0 ? 0 : Math.min(to, from + s.at),
      delayNum: num,
      delayDen: den,
    };
  });
  return {
    from,
    to,
    fps,
    loop,
    frames,
    playSeconds: written,
    maxErrorSeconds: error,
  };
}

export interface OffsetImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array | Uint8ClampedArray;
  /** Integer top-left of the image relative to the projected origin. */
  readonly offset: readonly [number, number];
}

/** A registered canvas that cannot be represented; nothing was allocated for it. */
export class CanvasRangeError extends Error {
  override readonly name = "CanvasRangeError";
}

/**
 * All frames of one view on one canvas: the union of their crop rectangles on the common
 * origin-relative lattice. A frame is copied to its offset and padded with transparency; nothing is
 * scaled or re-centered. The canvas is checked before any frame is allocated: its side lengths
 * against PNG's, and one frame with its scanline filter bytes (the encoder's input) against
 * `maxBytes`, the largest buffer.
 */
export function registerFrames(
  images: readonly OffsetImage[],
  maxBytes: number = MAX_BUFFER_BYTES,
): {
  width: number;
  height: number;
  offset: [number, number];
  frames: Uint8Array[];
} {
  if (images.length === 0) throw new Error("an animation needs a frame");
  // one pass: spreading the frames into Math.min/max would cap them at the argument limit
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { offset, width, height } of images) {
    minX = Math.min(minX, offset[0]);
    minY = Math.min(minY, offset[1]);
    maxX = Math.max(maxX, offset[0] + width);
    maxY = Math.max(maxY, offset[1] + height);
  }
  const width = maxX - minX;
  const height = maxY - minY;
  const scanlines = height * (width * 4 + 1);
  if (
    ![minX, minY, width, height, scanlines].every(Number.isSafeInteger) ||
    width < 1 ||
    height < 1 ||
    width > MAX_PNG_INT ||
    height > MAX_PNG_INT ||
    scanlines > maxBytes
  )
    throw new CanvasRangeError(
      `the registered canvas of all frames would be ${width}x${height} pixels (${scanlines} bytes a frame, limit ${maxBytes}); animate a shorter interval or use a profile with a smaller pixelsPerUnit`,
    );
  const frames = images.map((im) => {
    const out = new Uint8Array(width * height * 4);
    const x = im.offset[0] - minX;
    const y = im.offset[1] - minY;
    for (let row = 0; row < im.height; row++)
      out.set(
        im.data.subarray(row * im.width * 4, (row + 1) * im.width * 4),
        ((y + row) * width + x) * 4,
      );
    return out;
  });
  return { width, height, offset: [minX, minY], frames };
}

/**
 * APNG of full-canvas RGBA8 frames: the first frame is also the default image, every frame replaces
 * the canvas (straight alpha is stored, never blended). `loop` plays forever, otherwise once.
 */
export function encodeApngBytes(
  width: number,
  height: number,
  frames: readonly {
    readonly data: Uint8Array | Uint8ClampedArray;
    readonly delayNum: number;
    readonly delayDen: number;
  }[],
  loop: boolean,
  deflate: (raw: Uint8Array) => Uint8Array = storedZlib,
): Uint8Array {
  if (frames.length === 0) throw new Error("an animation needs a frame");
  if (frames.length > MAX_APNG_FRAMES)
    throw new Error(`APNG cannot number ${frames.length} frames`);
  const u16 = (n: number): boolean => Number.isInteger(n) && n >= 1;
  for (const [i, f] of frames.entries())
    if (
      !(u16(f.delayNum) && u16(f.delayDen)) ||
      f.delayNum > MAX_U16 ||
      f.delayDen > MAX_U16
    )
      throw new Error(
        `frame ${i} has no representable positive delay: ${f.delayNum}/${f.delayDen}`,
      );
  const acTL = new Uint8Array(8);
  acTL.set(be32(frames.length), 0);
  acTL.set(be32(loop ? 0 : 1), 4);
  const parts = [
    new Uint8Array(PNG_SIGNATURE),
    pngChunk("IHDR", pngHeader(width, height)),
    pngChunk("acTL", acTL),
  ];
  let sequence = 0;
  frames.forEach((f, i) => {
    if (f.data.length !== width * height * 4)
      throw new Error(`frame ${i} is not ${width}x${height} RGBA8`);
    // fcTL: sequence, width, height, x, y, delay_num, delay_den, dispose NONE, blend SOURCE
    const fcTL = new Uint8Array(26);
    fcTL.set(be32(sequence++), 0);
    fcTL.set(be32(width), 4);
    fcTL.set(be32(height), 8);
    const view = new DataView(fcTL.buffer);
    view.setUint16(20, f.delayNum);
    view.setUint16(22, f.delayDen);
    parts.push(pngChunk("fcTL", fcTL));
    const packed = deflate(pngScanlines(width, height, f.data));
    if (i === 0) parts.push(pngChunk("IDAT", packed));
    else parts.push(pngChunk("fdAT", concatBytes([be32(sequence++), packed])));
  });
  parts.push(pngChunk("IEND", new Uint8Array(0)));
  return concatBytes(parts);
}
