// Pure logic of sprite production (docs/specs/sprite-production.md): deterministic frame
// scheduling, depth quantization, lossless PNG bytes, safe file names, event selection and the
// versioned manifest shape. Host independent: no editor, no files, no rendering. The plugin
// (src/plugin/production.ts) renders and writes; everything checkable without a host lives here.

import { type CameraBasis, project, type Vec3 } from "./camera";

export const MANIFEST_SCHEMA_VERSION = 1;
/** Manifest file name inside the package directory (written last). */
export const MANIFEST_FILE = "manifest.json";

// ---- frame schedule ---------------------------------------------------------------------------------

export interface FramePlan {
  readonly index: number;
  readonly timeSeconds: number;
  /** null for a static (single, untimed) sample; 0 for the terminal hold of a nonloop schedule. */
  readonly durationSeconds: number | null;
}

export class ProductionRangeError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ProductionRangeError";
  }
}

/**
 * Number of integer indices i >= 0 with i / fps < duration (exact division, never accumulated
 * time). The estimate from the product is corrected against the exact comparisons, so a duration
 * that is an exact multiple of the frame interval (0.8 s at 2.5 fps) excludes its endpoint.
 */
export function timedFrameCount(fps: number, duration: number): number {
  if (!(duration > 0)) return 0;
  let n = Math.ceil(duration * fps);
  if (!Number.isSafeInteger(n))
    throw new ProductionRangeError(
      "production.schedule-unrepresentable",
      `${duration} s at ${fps} fps needs more frames than can be indexed exactly`,
    );
  while (n > 0 && (n - 1) / fps >= duration) n--;
  while (n / fps < duration) n++;
  return n;
}

/**
 * The sampling schedule. `duration === null` is a static target: one sample at t=0 with no timed
 * playback. Otherwise timed frames are i/fps < D (durations min((i+1)/fps, D) - i/fps); a looping
 * clip stops there (the endpoint is the next iteration's first frame), anything else adds the exact
 * end D as a terminal hold of duration zero. Duration zero has only that single sample.
 */
export function frameAt(
  index: number,
  fps: number,
  duration: number | null,
): FramePlan {
  if (duration === null)
    return { index, timeSeconds: 0, durationSeconds: null };
  const t = index / fps;
  return {
    index,
    timeSeconds: t,
    durationSeconds: Math.min((index + 1) / fps, duration) - t,
  };
}

export function frameSchedule(
  fps: number,
  duration: number | null,
  loop: boolean,
): { readonly count: number; at(index: number): FramePlan } {
  if (duration === null) return { count: 1, at: (i) => frameAt(i, fps, null) };
  const timed = timedFrameCount(fps, duration);
  const count = loop ? timed : timed + 1;
  return {
    count,
    at: (i) =>
      !loop && i === timed
        ? { index: i, timeSeconds: duration, durationSeconds: 0 }
        : frameAt(i, fps, duration),
  };
}

// ---- depth ---------------------------------------------------------------------------------------------

export const DEPTH_MAX_Q = 65535;

/** Physical depth along the camera axis (higher is nearer): dot(P - O, C). */
export function depthOf(p: Vec3, origin: Vec3, basis: CameraBasis): number {
  return (
    (p[0] - origin[0]) * basis.C[0] +
    (p[1] - origin[1]) * basis.C[1] +
    (p[2] - origin[2]) * basis.C[2]
  );
}

/**
 * Conservative peak bytes of ONE PNG encoding of a w x h RGBA image by `encodePngBytes`, with
 * nothing assumed about compression: the filtered scanlines, the compressed stream (the larger of
 * the stored-block fallback and zlib's worst-case bound), the IDAT chunk copy and the final file
 * all counted as alive at once. The caller's RGBA input is not included.
 */
export function pngEncodePeakBytes(width: number, height: number): number {
  const raw = height * (width * 4 + 1);
  const stored = 2 + raw + Math.max(1, Math.ceil(raw / 65535)) * 5 + 4;
  const zlibWorst =
    raw +
    Math.ceil(raw / 4096) +
    Math.ceil(raw / 16384) +
    Math.ceil(raw / 2 ** 25) +
    19;
  const z = Math.max(stored, zlibWorst);
  return raw + z + (z + 12) + (8 + 25 + (z + 12) + 12);
}

/**
 * Conservative peak raw memory of one sprite: the render readbacks and retained copies (two RGBA
 * buffers per channel for the readback and the retained image, color plus depth) with every
 * buffer assumed uncollected, plus one PNG encoding at its worst case.
 */
export const spritePeakBytes = (
  width: number,
  height: number,
  depth: boolean,
): number =>
  (depth ? 4 : 2) * (width * height * 4) + pngEncodePeakBytes(width, height);

/** q = floor(((d - dMin) / (dMax - dMin)) * 65535 + 0.5); outside 0..65535 means out of range. */
export function quantizeDepth(d: number, min: number, max: number): number {
  return Math.floor(((d - min) / (max - min)) * DEPTH_MAX_Q + 0.5);
}
export const depthInRange = (q: number): boolean =>
  Number.isFinite(q) && q >= 0 && q <= DEPTH_MAX_Q;

/**
 * Slack the fragment shader's single-precision depth may legitimately deviate from the exact
 * value: a few ulps of the largest magnitude involved (range ends and scene coordinates, physical
 * units). Smaller than any meaningful range violation, larger than the float error.
 */
export const depthTolerance = (
  min: number,
  max: number,
  sceneExtent: number,
): number => 2 ** -21 * Math.max(Math.abs(min), Math.abs(max), sceneExtent);

/** The range must exceed this many tolerances to be resolved by single-precision depth. */
const RESOLVABLE_TOLERANCES = 8;
/**
 * Whether single precision can represent the profile's depth range at all: the range has to be
 * much wider than the float error of the depth value itself (otherwise the endpoints collapse or
 * every sample is noise). `minRange` is the narrowest representable range for this magnitude.
 */
export function depthPrecision(
  min: number,
  max: number,
  sceneExtent: number,
): { tolerance: number; minRange: number; representable: boolean } {
  const tolerance = depthTolerance(min, max, sceneExtent);
  const minRange = RESOLVABLE_TOLERANCES * tolerance;
  return {
    tolerance,
    minRange,
    representable: Math.fround(min) < Math.fround(max) && max - min >= minRange,
  };
}

/**
 * The physical depth test, BEFORE quantization: a depth outside [min - tol, max + tol] is out of
 * range even when it would round to a valid integer (4.00001 in [-4, 4] quantizes to 65535). A
 * depth within the tolerance of an end is that end's sample. Returns null when out of range.
 * The fragment shader mirrors this exactly.
 */
export function depthSample(
  d: number,
  min: number,
  max: number,
  tol: number,
): number | null {
  if (!Number.isFinite(d) || d < min - tol || d > max + tol) return null;
  return Math.min(DEPTH_MAX_Q, Math.max(0, quantizeDepth(d, min, max)));
}
export const dequantizeDepth = (q: number, min: number, max: number): number =>
  min + (q * (max - min)) / DEPTH_MAX_Q;
/** Storage bytes of a covered depth sample: R high byte, G low byte (B 0, A 255 added by the caller). */
export const depthBytes = (q: number): readonly [number, number] => [
  Math.floor(q / 256),
  q % 256,
];
export const depthFromBytes = (r: number, g: number): number => r * 256 + g;

/** Depth interval a set of world points spans along the camera axis (for out-of-range advice). */
export function depthSpan(
  points: readonly Vec3[],
  origin: Vec3,
  basis: CameraBasis,
): { min: number; max: number } | null {
  if (points.length === 0) return null;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    const d = depthOf(p, origin, basis);
    min = Math.min(min, d);
    max = Math.max(max, d);
  }
  return { min, max };
}

// ---- PNG -------------------------------------------------------------------------------------------------

let crcTable: Uint32Array | undefined;
function crc32(parts: readonly Uint8Array[]): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const p of parts)
    for (let i = 0; i < p.length; i++)
      c = (crcTable[(c ^ (p[i] as number)) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(data: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < data.length; i++) {
    a = (a + (data[i] as number)) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/** A zlib stream of stored (uncompressed) deflate blocks: always valid, used when no deflate is injected. */
export function storedZlib(raw: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const out = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let at = 2;
  for (let b = 0; b < blocks; b++) {
    const start = b * 65535;
    const len = Math.min(65535, raw.length - start);
    out[at++] = b === blocks - 1 ? 1 : 0;
    out[at++] = len & 0xff;
    out[at++] = len >>> 8;
    out[at++] = ~len & 0xff;
    out[at++] = (~len >>> 8) & 0xff;
    out.set(raw.subarray(start, start + len), at);
    at += len;
  }
  new DataView(out.buffer).setUint32(at, adler32(raw), false);
  return out;
}

const be32 = (n: number): Uint8Array =>
  new Uint8Array([
    (n >>> 24) & 255,
    (n >>> 16) & 255,
    (n >>> 8) & 255,
    n & 255,
  ]);

/**
 * Lossless RGBA8 PNG of raw straight-alpha pixels, no filtering, no color chunks (no gamma,
 * profile or sRGB tag that a loader could act on, so the stored bytes are exactly the samples).
 * `deflate` is a zlib compressor (the host's), or the stored-block fallback.
 */
export function encodePngBytes(
  width: number,
  height: number,
  rgba: Uint8Array | Uint8ClampedArray,
  deflate: (raw: Uint8Array) => Uint8Array = storedZlib,
): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr = new Uint8Array(13);
  ihdr.set(be32(width), 0);
  ihdr.set(be32(height), 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = deflate(raw);
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunk = (type: string, body: Uint8Array): Uint8Array => {
    const t = new Uint8Array([...type].map((c) => c.charCodeAt(0)));
    const out = new Uint8Array(12 + body.length);
    out.set(be32(body.length), 0);
    out.set(t, 4);
    out.set(body, 8);
    out.set(be32(crc32([t, body])), 8 + body.length);
    return out;
  };
  const parts = [
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// ---- file names ------------------------------------------------------------------------------------------

export interface PathWidths {
  readonly frame: number;
  readonly direction: number;
  readonly layer: number;
}
const digits = (n: number): number => String(Math.max(0, n)).length;
/** Zero-pad widths wide enough for the largest index of each axis (at least 4). */
export function pathWidths(
  frames: number,
  directions: number,
  layers: number,
): PathWidths {
  return {
    frame: Math.max(4, digits(frames - 1)),
    direction: Math.max(4, digits(directions - 1)),
    layer: Math.max(4, digits(layers - 1)),
  };
}
/**
 * `<channel>/<frame>-<direction>-<layer>.png` from indices only: never derived from source names,
 * so punctuation, case and path syntax in identifiers cannot collide or traverse; unique per
 * (channel, frame, direction, layer).
 */
export function spritePath(
  channel: "color" | "depth",
  frame: number,
  direction: number,
  layer: number,
  w: PathWidths,
): string {
  const pad = (n: number, width: number): string =>
    String(n).padStart(width, "0");
  return `${channel}/${pad(frame, w.frame)}-${pad(direction, w.direction)}-${pad(layer, w.layer)}.png`;
}

// ---- events ----------------------------------------------------------------------------------------------

export interface ManifestEvent {
  readonly instanceId: string;
  readonly timeSeconds: number;
  readonly name: string;
  readonly payload: string | null;
}

/**
 * One authored cycle of a standalone clip's events. Occurrences of the closed interval [0, D]
 * include the next iteration's time-0 events (at D); those belong to the following cycle and are
 * dropped, so a matched pair of events at 0 and D is represented once, at 0, and an unmatched
 * event at D stays at D. A nonloop clip has only iteration 0 in the interval anyway.
 */
export const oneCycle = <T extends { readonly iteration: number }>(
  occurrences: readonly T[],
): T[] => occurrences.filter((o) => o.iteration === 0);

// ---- manifest -------------------------------------------------------------------------------------------------

export interface ManifestSprite {
  readonly layerId: string;
  readonly frameIndex: number;
  readonly directionIndex: number;
  readonly colorPath: string | null;
  readonly depthPath: string | null;
  readonly width: number;
  readonly height: number;
  readonly offset: readonly [number, number];
}

export interface ManifestTransform {
  readonly position: Vec3;
  /** Unit quaternion x y z w, w >= 0. */
  readonly orientation: readonly [number, number, number, number];
}
export interface ManifestAnchor extends ManifestTransform {
  readonly name: string;
  /** Pixel position relative to the projected origin, per direction index. */
  readonly projected: readonly (readonly [number, number])[];
}
export interface ManifestInstanceSample {
  readonly frameIndex: number;
  readonly root: ManifestTransform & {
    readonly projected: readonly (readonly [number, number])[];
  };
  readonly anchors: readonly ManifestAnchor[];
}
export interface ManifestInstance {
  readonly id: string;
  readonly assetId: string;
  readonly rigId: string;
  readonly appearanceId: string;
  readonly poseId: string | null;
  readonly bounds: { min: Vec3; max: Vec3 } | null;
  readonly footprint: { min: Vec3; max: Vec3 } | null;
  readonly samples: ManifestInstanceSample[];
}

export interface Manifest {
  readonly schemaVersion: number;
  readonly sourceId: string;
  readonly target: {
    readonly kind: "asset" | "composition";
    readonly poseId: string | null;
    readonly animationId: string | null;
  };
  readonly profileId: string;
  readonly profile: {
    readonly projection: "orthographic";
    readonly pixelsPerUnit: number;
    readonly elevationDegrees: number;
    readonly fps: number;
    readonly depthMin: number;
    readonly depthMax: number;
    readonly ambient: number;
    readonly lightingSpace: string;
    readonly lights: readonly {
      readonly direction: Vec3;
      readonly intensity: number;
    }[];
    readonly channels: readonly string[];
  };
  /** null for a static target. */
  readonly durationSeconds: number | null;
  readonly loop: boolean;
  readonly directions: readonly {
    readonly index: number;
    readonly name: string;
    readonly azimuthDegrees: number;
  }[];
  readonly frames: readonly FramePlan[];
  readonly layers: readonly {
    readonly id: string;
    readonly instanceId: string;
    readonly name: string;
    readonly sublayer: string | null;
    readonly priority: number;
  }[];
  readonly sprites: readonly ManifestSprite[];
  readonly events: readonly ManifestEvent[];
  readonly instances: readonly ManifestInstance[];
}

/** Float noise from matrix products removed (1e-9), negative zero normalized. */
export const tidy = (v: number): number => {
  const r = Math.round(v * 1e9) / 1e9;
  return r === 0 ? 0 : r;
};
export const tidyVec = (v: Vec3): Vec3 => [tidy(v[0]), tidy(v[1]), tidy(v[2])];

/** Pixel position of a world point on the common lattice for each view's basis. */
export function projectedPerDirection(
  p: Vec3,
  bases: readonly CameraBasis[],
  pixelsPerUnit: number,
): [number, number][] {
  return bases.map((b) => {
    const q = project(p, [0, 0, 0], b, pixelsPerUnit);
    return [tidy(q.x), tidy(q.y)];
  });
}

/** Qualified layer id: instance, then the partition id (`layer` or `layer/sublayer`); identifiers never contain "/". */
export const layerId = (instance: string, partition: string): string =>
  `${instance}/${partition}`;

/**
 * Conservative estimate of the serialized manifest. The package is one JSON string, so the limit
 * is the engine's own string capacity (about 512 MiB of UTF-16 units); a production whose
 * metadata alone would exceed what can be held is refused before any image is rendered.
 */
export const MANIFEST_BYTE_LIMIT = 2 ** 28;

/** Serialized size (JSON string units) of a manifest fragment, escapes included. */
export const jsonBytes = (value: unknown): number =>
  JSON.stringify(value).length;

/**
 * Running total of the manifest's serialized size. Fixed parts are added before the first image,
 * every frame's entries as soon as they exist, so the bound is on the actual bytes (identifiers,
 * escaped event payloads) and not on counts.
 */
export class ManifestBudget {
  used = 0;
  constructor(readonly limit: number = MANIFEST_BYTE_LIMIT) {}
  /** Adds the fragment (plus a separator); false once the limit is exceeded. */
  add(value: unknown): boolean {
    this.used += jsonBytes(value) + 1;
    return this.used <= this.limit;
  }
}

/** Early refusal estimate before any image exists; the running ManifestBudget is the real bound. */
export function estimateManifestBytes(shape: {
  frames: number;
  directions: number;
  layers: number;
  instances: number;
  anchors: number;
  /** Total characters of every layer id (each appears once per frame and direction). */
  layerIdChars: number;
  /** Characters of instance ids plus anchor names (repeated once per frame). */
  nameChars: number;
}): number {
  const perSprite = 260;
  const perAnchor = 190 + shape.directions * 36;
  const perInstance = 260 + shape.directions * 36;
  return (
    shape.frames *
    (90 +
      shape.directions * (shape.layers * perSprite + shape.layerIdChars) +
      shape.instances * perInstance +
      shape.anchors * perAnchor +
      shape.nameChars)
  );
}
