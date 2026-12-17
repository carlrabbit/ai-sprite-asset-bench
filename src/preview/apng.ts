// Animated color preview: frame timing, registration and APNG bytes. Pure and host independent.
// An APNG here is inspection output only; it never changes a production package.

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

/** Delay denominator used when a frame interval is not a whole 1/fps (0.1 ms resolution). */
const FINE = 10000;
const MAX_U16 = 65535;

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
  if (!(Number.isFinite(from) && Number.isFinite(to) && from >= 0 && to > from))
    throw new Error(`animation interval [${from}, ${to}] must be non-empty`);
  if (!(Number.isFinite(fps) && fps > 0 && fps <= MAX_U16))
    throw new Error(`animation fps must be in (0, ${MAX_U16}]; got ${fps}`);
  const length = to - from;
  if (timedFrameCount(fps, length) + 1 > 10000)
    throw new Error("an animation is limited to 10000 frames");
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
  const den = exact ? fps : FINE;
  let elapsed = 0;
  let written = 0;
  let error = 0;
  const frames = samples.map((s): AnimationFrameTime => {
    elapsed += s.duration;
    const next = Math.round(elapsed * den);
    const num = next - written;
    if (num < 1 || num > MAX_U16)
      throw new Error(
        `a frame interval of ${s.duration} s cannot be written as an APNG delay`,
      );
    written = next;
    error = Math.max(error, Math.abs(written / den - elapsed));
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
    playSeconds: written / den,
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

/**
 * All frames of one view on one canvas: the union of their crop rectangles on the common
 * origin-relative lattice. A frame is copied to its offset and padded with transparency; nothing is
 * scaled or re-centered.
 */
export function registerFrames(images: readonly OffsetImage[]): {
  width: number;
  height: number;
  offset: [number, number];
  frames: Uint8Array[];
} {
  if (images.length === 0) throw new Error("an animation needs a frame");
  const minX = Math.min(...images.map((i) => i.offset[0]));
  const minY = Math.min(...images.map((i) => i.offset[1]));
  const width = Math.max(...images.map((i) => i.offset[0] + i.width)) - minX;
  const height = Math.max(...images.map((i) => i.offset[1] + i.height)) - minY;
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
