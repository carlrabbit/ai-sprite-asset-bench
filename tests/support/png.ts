// Independent PNG reader for test oracles: decodes the bytes a product operation returned
// (non-interlaced, 8-bit, grayscale/RGB/RGBA/palette) to straight RGBA. Test-only.

import { inflateSync } from "node:zlib";

export interface Decoded {
  readonly width: number;
  readonly height: number;
  /** RGBA, top row first. */
  readonly data: Uint8Array;
  readonly colorType: number;
}

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

export function decodePng(bytes: Uint8Array): Decoded {
  for (let i = 0; i < 8; i++)
    if (bytes[i] !== SIGNATURE[i]) throw new Error("not a PNG (bad signature)");
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let colorType = -1;
  let interlace = 0;
  let palette: Uint8Array | undefined;
  let trns: Uint8Array | undefined;
  const idat: Uint8Array[] = [];
  while (pos < bytes.length) {
    const len = dv.getUint32(pos, false);
    const type = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
    const body = bytes.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      const h = new DataView(body.buffer, body.byteOffset, body.byteLength);
      width = h.getUint32(0, false);
      height = h.getUint32(4, false);
      depth = body[8] as number;
      colorType = body[9] as number;
      interlace = body[12] as number;
    } else if (type === "PLTE") palette = body;
    else if (type === "tRNS") trns = body;
    else if (type === "IDAT") idat.push(body);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  if (depth !== 8 || interlace !== 0)
    throw new Error(`unsupported PNG (depth ${depth}, interlace ${interlace})`);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`unsupported PNG color type ${colorType}`);
  const total = idat.reduce((n, c) => n + c.length, 0);
  const joined = new Uint8Array(total);
  let at = 0;
  for (const c of idat) {
    joined.set(c, at);
    at += c.length;
  }
  const raw = inflateSync(joined);
  const stride = width * channels;
  const px = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] as number;
    const src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const v = raw[src + x] as number;
      const a = x >= channels ? (px[y * stride + x - channels] as number) : 0;
      const b = y > 0 ? (px[(y - 1) * stride + x] as number) : 0;
      const c =
        x >= channels && y > 0
          ? (px[(y - 1) * stride + x - channels] as number)
          : 0;
      let out: number;
      switch (filter) {
        case 0:
          out = v;
          break;
        case 1:
          out = v + a;
          break;
        case 2:
          out = v + b;
          break;
        case 3:
          out = v + ((a + b) >> 1);
          break;
        case 4: {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          out = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
          break;
        }
        default:
          throw new Error(`bad PNG filter ${filter}`);
      }
      px[y * stride + x] = out & 255;
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    let r: number;
    let g: number;
    let b: number;
    let a = 255;
    const o = i * channels;
    if (colorType === 6) {
      [r, g, b, a] = [px[o], px[o + 1], px[o + 2], px[o + 3]] as number[] as [
        number,
        number,
        number,
        number,
      ];
    } else if (colorType === 2) {
      [r, g, b] = [px[o], px[o + 1], px[o + 2]] as number[] as [
        number,
        number,
        number,
      ];
    } else if (colorType === 0) {
      r = g = b = px[o] as number;
    } else if (colorType === 4) {
      r = g = b = px[o] as number;
      a = px[o + 1] as number;
    } else {
      const idx = px[o] as number;
      r = palette?.[idx * 3] as number;
      g = palette?.[idx * 3 + 1] as number;
      b = palette?.[idx * 3 + 2] as number;
      a = trns?.[idx] ?? 255;
    }
    data.set([r, g, b, a], i * 4);
  }
  return { width, height, data, colorType };
}

export const fromBase64 = (b64: string): Uint8Array =>
  Uint8Array.from(Buffer.from(b64, "base64"));

export const pixelAt = (
  img: Decoded,
  x: number,
  y: number,
): [number, number, number, number] => {
  const o = (y * img.width + x) * 4;
  return [
    img.data[o] as number,
    img.data[o + 1] as number,
    img.data[o + 2] as number,
    img.data[o + 3] as number,
  ];
};

export const hexRgb = (hex: string): [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

/** Value that must be present (test-side replacement for non-null assertions). */
export function must<T>(value: T | undefined | null, what = "value"): T {
  if (value === undefined || value === null)
    throw new Error(`expected ${what} to be present`);
  return value;
}
