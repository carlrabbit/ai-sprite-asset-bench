// Versioned declarative appearance extension carried by the realize request. Plain JSON; patch
// pixels are base64 RGBA8. Validated completely before any native mutation.

import {
  type Appearance,
  type FaceName,
  MAX_APPEARANCE_BYTES,
  MAX_PATCH_CELLS,
} from "./appearance";
import type { V3 } from "./spatial";

declare const btoa: (s: string) => string;
declare const atob: (s: string) => string;

export const AUTHORING_WIRE_VERSION = 1;
export const FACES: readonly FaceName[] = [
  "east",
  "west",
  "up",
  "down",
  "south",
  "north",
];

export interface WirePatch {
  readonly id: string;
  readonly origin: V3;
  readonly u: V3;
  readonly v: V3;
  readonly width: number;
  readonly height: number;
  readonly stepCm: number;
  readonly data: string;
}
export interface WireBinding {
  /** Asset declaration id (or name) the part belongs to. */
  readonly asset: string;
  readonly part: string;
  /** Index of the box among the part's merged plan boxes. */
  readonly box: number;
  readonly face: FaceName;
  readonly patch: string;
}
export interface AuthoringWire {
  readonly version: number;
  readonly patches: readonly WirePatch[];
  readonly bindings: readonly WireBinding[];
}
export interface DecodedPatch extends Omit<WirePatch, "data"> {
  readonly rgba: Uint8Array;
}
export interface DecodedWire {
  readonly patches: readonly DecodedPatch[];
  readonly bindings: readonly WireBinding[];
  readonly bytes: number;
}

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(text: string): Uint8Array {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function toWire(app: Appearance, asset: string): AuthoringWire {
  return {
    version: AUTHORING_WIRE_VERSION,
    patches: app.patches.map((p) => ({
      id: p.id,
      origin: p.origin,
      u: p.u,
      v: p.v,
      width: p.width,
      height: p.height,
      stepCm: p.stepCm,
      data: toBase64(p.rgba),
    })),
    bindings: app.bindings.map((b) => ({
      asset,
      part: b.part,
      box: b.box,
      face: b.face,
      patch: b.patch,
    })),
  };
}

export type WireResult =
  | { readonly ok: true; readonly value: DecodedWire }
  | { readonly ok: false; readonly error: string };
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const ID = /^[A-Za-z0-9_]{1,64}$/;
const PART = /^[A-Za-z][A-Za-z0-9_]{0,255}$/;
const intVec = (v: unknown): v is V3 =>
  Array.isArray(v) && v.length === 3 && v.every((x) => Number.isSafeInteger(x));
const unitAxis = (v: V3): boolean =>
  v.filter((x) => x !== 0).length === 1 &&
  v.every((x) => x === 0 || x === 1 || x === -1);
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** Complete structural validation; decodes pixel data only after every size has been checked. */
export function validateWire(x: unknown): WireResult {
  const no = (error: string): WireResult => ({
    ok: false,
    error: `authoring: ${error}`,
  });
  if (!isObj(x)) return no("extension must be an object");
  for (const k of Object.keys(x))
    if (!["version", "patches", "bindings"].includes(k))
      return no(`unknown field '${k}'`);
  if (x.version !== AUTHORING_WIRE_VERSION)
    return no(
      `unsupported version ${JSON.stringify(x.version)}; this host speaks version ${AUTHORING_WIRE_VERSION}`,
    );
  if (!Array.isArray(x.patches) || x.patches.length > 8192)
    return no("patches must be a list of at most 8192 entries");
  if (!Array.isArray(x.bindings) || x.bindings.length > 65536)
    return no("bindings must be a list of at most 65536 entries");
  let total = 0;
  const ids = new Set<string>();
  for (const [n, p] of (x.patches as unknown[]).entries()) {
    if (!isObj(p)) return no(`patches[${n}] must be an object`);
    for (const k of Object.keys(p))
      if (
        ![
          "id",
          "origin",
          "u",
          "v",
          "width",
          "height",
          "stepCm",
          "data",
        ].includes(k)
      )
        return no(`patches[${n}] has unknown field '${k}'`);
    if (typeof p.id !== "string" || !ID.test(p.id))
      return no(`patches[${n}].id must match [A-Za-z0-9_]{1,64}`);
    if (ids.has(p.id)) return no(`duplicate patch id '${p.id}'`);
    ids.add(p.id);
    if (!intVec(p.origin) || !intVec(p.u) || !intVec(p.v))
      return no(`patches[${n}] origin/u/v must be integer triples`);
    if (
      !unitAxis(p.u) ||
      !unitAxis(p.v) ||
      p.u[0] * p.v[0] !== 0 ||
      p.u[1] * p.v[1] !== 0 ||
      p.u[2] * p.v[2] !== 0
    )
      return no(`patches[${n}] u and v must be orthogonal signed axes`);
    const { width, height } = p;
    if (
      !Number.isSafeInteger(width) ||
      !Number.isSafeInteger(height) ||
      (width as number) < 1 ||
      (height as number) < 1 ||
      (width as number) * (height as number) > MAX_PATCH_CELLS
    )
      return no(
        `patches[${n}] size ${String(width)}x${String(height)} is not within 1..${MAX_PATCH_CELLS} cells`,
      );
    if (![1, 10, 100].includes(p.stepCm as number))
      return no(`patches[${n}].stepCm must be 1, 10 or 100`);
    if (typeof p.data !== "string")
      return no(`patches[${n}].data must be base64 text`);
    const bytes = (width as number) * (height as number) * 4;
    const pad = (3 - (bytes % 3)) % 3;
    if (
      p.data.length !== Math.ceil(bytes / 3) * 4 ||
      !BASE64.test(p.data) ||
      !p.data.endsWith("=".repeat(pad)) ||
      (pad < 2 && p.data.endsWith("=".repeat(pad + 1)))
    )
      return no(`patches[${n}].data is not ${bytes} bytes of base64 RGBA8`);
    total += bytes;
    if (total > MAX_APPEARANCE_BYTES)
      return no(
        `decoded appearance data exceeds ${MAX_APPEARANCE_BYTES} bytes`,
      );
  }
  const seen = new Set<string>();
  for (const [n, b] of (x.bindings as unknown[]).entries()) {
    if (!isObj(b)) return no(`bindings[${n}] must be an object`);
    for (const k of Object.keys(b))
      if (!["asset", "part", "box", "face", "patch"].includes(k))
        return no(`bindings[${n}] has unknown field '${k}'`);
    if (
      typeof b.asset !== "string" ||
      b.asset.length === 0 ||
      b.asset.length > 256
    )
      return no(`bindings[${n}].asset must be a declaration id`);
    if (typeof b.part !== "string" || !PART.test(b.part))
      return no(`bindings[${n}].part is not a valid part name`);
    if (!Number.isSafeInteger(b.box) || (b.box as number) < 0)
      return no(`bindings[${n}].box must be a non-negative integer`);
    if (!FACES.includes(b.face as FaceName))
      return no(`bindings[${n}].face must be one of ${FACES.join(", ")}`);
    if (typeof b.patch !== "string" || !ids.has(b.patch))
      return no(`bindings[${n}] references unknown patch '${String(b.patch)}'`);
    const key = `${b.asset}|${b.part}|${b.box}|${b.face}`;
    if (seen.has(key))
      return no(`bindings[${n}] binds ${b.part}#${b.box}.${b.face} twice`);
    seen.add(key);
  }
  const patches: DecodedPatch[] = [];
  for (const [n, p] of (x.patches as WirePatch[]).entries()) {
    const { data, ...rest } = p;
    let rgba: Uint8Array;
    try {
      rgba = fromBase64(data);
    } catch {
      return no(`patches[${n}].data is not valid base64`);
    }
    if (rgba.length !== p.width * p.height * 4)
      return no(
        `patches[${n}].data decodes to ${rgba.length} bytes, expected ${p.width * p.height * 4}`,
      );
    for (let i = 3; i < rgba.length; i += 4)
      if (rgba[i] !== 0 && rgba[i] !== 255)
        return no(
          `patches[${n}] has alpha ${rgba[i]} (cell ${(i - 3) / 4}); only 0 (inherit) and 255 are allowed`,
        );
    patches.push({ ...rest, rgba });
  }
  return {
    ok: true,
    value: { patches, bindings: x.bindings as WireBinding[], bytes: total },
  };
}
