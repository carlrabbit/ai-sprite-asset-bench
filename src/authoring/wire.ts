// Versioned declarative appearance extension carried by the realize request: localized region layers
// (base64 RGBA8 operation cells, stored once each) and, for each bound physical face, the ordered
// layers it reads with each layer's lattice placement in that part's local frame. Plain JSON,
// validated completely before any native mutation.

import { fitsBase64 } from "../domain/representation";
import type { Appearance } from "./appearance";
import { FACE_NAMES, type FaceName } from "./faces";
import {
  CELL_ADD,
  CELL_INHERIT,
  CELL_REPLACE,
  CELL_SUBTRACT,
  type LayerMap,
  type RegionalLayer,
} from "./regional";
import type { V3 } from "./spatial";

declare const btoa: (s: string) => string;
declare const atob: (s: string) => string;

export const AUTHORING_WIRE_VERSION = 3;

export interface WireLayer extends Omit<RegionalLayer, "cells"> {
  readonly data: string;
}
export interface WireBinding {
  /** Asset declaration id the part belongs to. */
  readonly asset: string;
  readonly part: string;
  /** Index of the box among the part's merged plan boxes. */
  readonly box: number;
  readonly face: FaceName;
  /** Layers in layer-list (authored) order, each placed in the part's local frame. */
  readonly layers: readonly WireLayerMap[];
}
export interface WireLayerMap extends LayerMap {
  /** Layer id. */
  readonly layer: string;
}
export interface AuthoringWire {
  readonly version: number;
  readonly layers: readonly WireLayer[];
  readonly bindings: readonly WireBinding[];
}
export interface DecodedWire {
  readonly layers: readonly RegionalLayer[];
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
    layers: app.layers.map(({ cells, ...l }) => ({
      ...l,
      data: toBase64(cells),
    })),
    bindings: app.bindings.map((b) => ({ asset, ...b })),
  };
}

export type WireResult =
  | { readonly ok: true; readonly value: DecodedWire }
  | { readonly ok: false; readonly error: string };
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const ID = /^[A-Za-z0-9_]{1,64}$/;
const PART = /^[A-Za-z][A-Za-z0-9_]*$/;
const intVec = (v: unknown): v is V3 =>
  Array.isArray(v) && v.length === 3 && v.every((x) => Number.isSafeInteger(x));
const unitAxis = (v: V3): boolean =>
  v.filter((x) => x !== 0).length === 1 &&
  v.every((x) => x === 0 || x === 1 || x === -1);
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const TAGS = [CELL_INHERIT, CELL_SUBTRACT, CELL_ADD, CELL_REPLACE];
const LAYER_FIELDS = ["id", "region", "width", "height", "stepCm", "data"];
const BINDING_FIELDS = ["asset", "part", "box", "face", "layers"];
const MAP_FIELDS = ["layer", "origin", "u", "v"];

/** Complete structural validation; decodes cell data only after every size has been checked. */
export function validateWire(x: unknown): WireResult {
  const no = (error: string): WireResult => ({
    ok: false,
    error: `authoring: ${error}`,
  });
  if (!isObj(x)) return no("extension must be an object");
  if (x.version !== AUTHORING_WIRE_VERSION)
    return no(
      `unsupported version ${JSON.stringify(x.version)}; this host speaks version ${AUTHORING_WIRE_VERSION}`,
    );
  for (const k of Object.keys(x))
    if (!["version", "layers", "bindings"].includes(k))
      return no(`unknown field '${k}'`);
  if (!Array.isArray(x.layers)) return no("layers must be a list");
  if (!Array.isArray(x.bindings)) return no("bindings must be a list");
  const order = new Map<string, number>();
  for (const [n, l] of (x.layers as unknown[]).entries()) {
    if (!isObj(l)) return no(`layers[${n}] must be an object`);
    for (const k of Object.keys(l))
      if (!LAYER_FIELDS.includes(k))
        return no(`layers[${n}] has unknown field '${k}'`);
    if (typeof l.id !== "string" || !ID.test(l.id))
      return no(`layers[${n}].id must match [A-Za-z0-9_]{1,64}`);
    if (order.has(l.id)) return no(`duplicate layer id '${l.id}'`);
    order.set(l.id, n);
    if (typeof l.region !== "string")
      return no(`layers[${n}].region must be a region ref`);
    const { width, height } = l;
    if (
      !Number.isSafeInteger(width) ||
      !Number.isSafeInteger(height) ||
      (width as number) < 1 ||
      (height as number) < 1 ||
      !fitsBase64((width as number) * (height as number) * 4)
    )
      return no(
        `layers[${n}] size ${String(width)}x${String(height)} is not a representable cell grid`,
      );
    if (![1, 10, 100].includes(l.stepCm as number))
      return no(`layers[${n}].stepCm must be 1, 10 or 100`);
    if (typeof l.data !== "string")
      return no(`layers[${n}].data must be base64 text`);
    const bytes = (width as number) * (height as number) * 4;
    const pad = (3 - (bytes % 3)) % 3;
    if (
      l.data.length !== Math.ceil(bytes / 3) * 4 ||
      !BASE64.test(l.data) ||
      !l.data.endsWith("=".repeat(pad)) ||
      (pad < 2 && l.data.endsWith("=".repeat(pad + 1)))
    )
      return no(`layers[${n}].data is not ${bytes} bytes of base64 RGBA8`);
  }
  const seen = new Set<string>();
  for (const [n, b] of (x.bindings as unknown[]).entries()) {
    if (!isObj(b)) return no(`bindings[${n}] must be an object`);
    for (const k of Object.keys(b))
      if (!BINDING_FIELDS.includes(k))
        return no(`bindings[${n}] has unknown field '${k}'`);
    if (typeof b.asset !== "string" || b.asset.length === 0)
      return no(`bindings[${n}].asset must be a declaration id`);
    if (typeof b.part !== "string" || !PART.test(b.part))
      return no(`bindings[${n}].part is not a valid part name`);
    if (!Number.isSafeInteger(b.box) || (b.box as number) < 0)
      return no(`bindings[${n}].box must be a non-negative integer`);
    if (!FACE_NAMES.includes(b.face as FaceName))
      return no(`bindings[${n}].face must be one of ${FACE_NAMES.join(", ")}`);
    if (!Array.isArray(b.layers) || b.layers.length === 0)
      return no(`bindings[${n}].layers must be a non-empty list`);
    let last = -1;
    for (const [k, m] of (b.layers as unknown[]).entries()) {
      const what = `bindings[${n}].layers[${k}]`;
      if (!isObj(m)) return no(`${what} must be an object`);
      for (const key of Object.keys(m))
        if (!MAP_FIELDS.includes(key))
          return no(`${what} has unknown field '${key}'`);
      const at = typeof m.layer === "string" ? order.get(m.layer) : undefined;
      if (at === undefined)
        return no(
          `bindings[${n}] references unknown layer '${String(m.layer)}'`,
        );
      if (at <= last)
        return no(`bindings[${n}].layers must be unique and in layer order`);
      last = at;
      if (!intVec(m.origin) || !intVec(m.u) || !intVec(m.v))
        return no(`${what} origin/u/v must be integer triples`);
      if (
        !unitAxis(m.u) ||
        !unitAxis(m.v) ||
        m.u[0] * m.v[0] + m.u[1] * m.v[1] + m.u[2] * m.v[2] !== 0
      )
        return no(`${what} u and v must be orthogonal signed axes`);
    }
    const key = `${b.asset}|${b.part}|${b.box}|${b.face}`;
    if (seen.has(key))
      return no(`bindings[${n}] binds ${b.part}#${b.box}.${b.face} twice`);
    seen.add(key);
  }
  const layers: RegionalLayer[] = [];
  for (const [n, l] of (x.layers as WireLayer[]).entries()) {
    const { data, ...rest } = l;
    let cells: Uint8Array;
    try {
      cells = fromBase64(data);
    } catch {
      return no(`layers[${n}].data is not valid base64`);
    }
    if (cells.length !== l.width * l.height * 4)
      return no(
        `layers[${n}].data decodes to ${cells.length} bytes, expected ${l.width * l.height * 4}`,
      );
    for (let i = 3; i < cells.length; i += 4) {
      const tag = cells[i] as number;
      if (!TAGS.includes(tag))
        return no(
          `layers[${n}] has unknown cell tag ${tag} (cell ${(i - 3) / 4})`,
        );
    }
    layers.push({ ...rest, cells });
  }
  return {
    ok: true,
    value: {
      layers,
      bindings: x.bindings as WireBinding[],
      bytes: layers.reduce((n, l) => n + l.cells.length, 0),
    },
  };
}

/**
 * The part of a scene's appearance extension that belongs to one target: the bindings of the
 * assets the target realizes and the layers they use. A scene assembled from sources carries
 * every physical asset, but an editor project takes only its own. A target that cannot be read
 * from the bundle is left to the realizing side to refuse.
 */
export function wireForTarget(
  wire: AuthoringWire,
  bundle: {
    readonly declarations: readonly {
      readonly kind: string;
      readonly id: string;
      readonly instances?: readonly { readonly asset: string }[];
    }[];
  },
  target: { readonly kind: string; readonly id: string },
): AuthoringWire | null {
  const found = bundle.declarations.filter(
    (d) =>
      d.kind === target.kind &&
      (d.id === target.id || d.id.slice(d.id.indexOf("#") + 1) === target.id),
  );
  if (found.length !== 1) return wire;
  const only = found[0] as (typeof found)[number];
  const assets = new Set(
    target.kind === "composition"
      ? (only.instances ?? []).map((i) => i.asset)
      : [only.id],
  );
  const bindings = wire.bindings.filter((b) => assets.has(b.asset));
  if (bindings.length === 0) return null;
  const used = new Set(bindings.flatMap((b) => b.layers.map((m) => m.layer)));
  return {
    version: wire.version,
    layers: wire.layers.filter((l) => used.has(l.id)),
    bindings,
  };
}
