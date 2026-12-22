// Localized appearance data: one layer per authored effect holding only that effect's own region
// lattice, how a part reads it in its own local frame, the pure reference sampler that folds
// layers over a base color, and the GPU pool layout the renderer reads. Nothing here is sized by
// the faces touched, and nothing depends on where or how a part is placed or posed.

import type { Grid, RGB } from "./effects";
import type { V3 } from "./spatial";

/** Cell operation tags (the alpha byte): data, never coverage. */
export const CELL_INHERIT = 0;
export const CELL_SUBTRACT = 64;
export const CELL_ADD = 128;
export const CELL_REPLACE = 255;

export interface RegionalLayer {
  readonly id: string;
  /** Qualified region ref of the authored effect (provenance). */
  readonly region: string;
  /** Size in cells. */
  readonly width: number;
  readonly height: number;
  readonly stepCm: number;
  /** width*height*4 bytes, U-fast, origin row first: RGB (or amount in R) plus the operation tag. */
  readonly cells: Uint8Array;
}

/** Where a layer's lattice lies in one part's local frame (integer cm, signed axes). */
export interface LayerMap {
  readonly origin: V3;
  readonly u: V3;
  readonly v: V3;
}
export type MappedLayer = RegionalLayer & LayerMap;

/** Code of a signed axis: +x, -x, +y, -y, +z, -z = 0..5. */
export const axisCode = (a: V3): number => {
  const i = a.findIndex((x) => x !== 0);
  return i * 2 + ((a[i] as number) < 0 ? 1 : 0);
};

/** Encode a prepared effect grid; amounts beyond 255 saturate identically on 0..255 channels. */
export function encodeCells(g: Grid): Uint8Array {
  const out = new Uint8Array(g.width * g.height * 4);
  for (let k = 0; k < g.width * g.height; k++) {
    const o = k * 4;
    if (g.marked[k] === 1) {
      const c = g.cur[k] as RGB;
      out[o] = c[0];
      out[o + 1] = c[1];
      out[o + 2] = c[2];
      out[o + 3] = CELL_REPLACE;
    } else if (g.marked[k] === 2) {
      const d = g.delta[k] as number;
      out[o] = Math.min(255, Math.abs(d));
      out[o + 3] = d < 0 ? CELL_SUBTRACT : CELL_ADD;
    }
  }
  return out;
}

export const markedCells = (l: RegionalLayer): number => {
  let n = 0;
  for (let o = 3; o < l.cells.length; o += 4)
    if (l.cells[o] !== CELL_INHERIT) n++;
  return n;
};

/**
 * Ordered fold of the layers at a part-local point (cm) over `base`. Regions are half-open in U and
 * V; later layers see the current color. Plane and target membership are decided by the caller (the
 * face binding), not here.
 */
export function sampleLayers(
  layers: readonly MappedLayer[],
  point: readonly [number, number, number],
  base: RGB,
): RGB {
  let [r, g, b] = base;
  for (const l of layers) {
    const x = point[0] - l.origin[0];
    const y = point[1] - l.origin[1];
    const z = point[2] - l.origin[2];
    const u = x * l.u[0] + y * l.u[1] + z * l.u[2];
    const v = x * l.v[0] + y * l.v[1] + z * l.v[2];
    if (u < 0 || v < 0 || u >= l.width * l.stepCm || v >= l.height * l.stepCm)
      continue;
    const o =
      (Math.floor(v / l.stepCm) * l.width + Math.floor(u / l.stepCm)) * 4;
    const tag = l.cells[o + 3] as number;
    const n = l.cells[o] as number;
    if (tag === CELL_REPLACE) {
      r = n;
      g = l.cells[o + 1] as number;
      b = l.cells[o + 2] as number;
    } else if (tag === CELL_ADD) {
      r = Math.min(255, r + n);
      g = Math.min(255, g + n);
      b = Math.min(255, b + n);
    } else if (tag === CELL_SUBTRACT) {
      r = Math.max(0, r - n);
      g = Math.max(0, g - n);
      b = Math.max(0, b - n);
    }
  }
  return [r, g, b];
}

// ---- GPU pool layout -----------------------------------------------------------------------------

/**
 * One pool of region cells and the face layer lists reading them: a cell stream (U-fast per layer,
 * row-wrapped) and a table of 2 texels per layer followed by one texel per list entry. An entry
 * holds the face anchor's position in the layer's U and V and the part-local axes of U and V, so
 * no absolute coordinate reaches the GPU and cells are shared by every face reading the layer,
 * however each one maps it.
 */
export interface Pool {
  readonly cellsWidth: number;
  readonly cellsHeight: number;
  readonly cells: Uint8Array;
  readonly tableWidth: number;
  readonly tableHeight: number;
  /** RGBA float texels holding integers no larger in magnitude than MAX_EXACT_TABLE_INTEGER. */
  readonly table: Float32Array;
}
/** A layer as one face reads it. */
export interface ListEntry {
  /** Index into the layers. */
  readonly layer: number;
  /** cm from the layer origin to the face anchor along the layer's U and V. */
  readonly su: number;
  readonly sv: number;
  /** `axisCode(u) + 6 * axisCode(v)` in the part's local frame. */
  readonly axes: number;
}
export interface ListRef {
  readonly pool: number;
  /** Texel index of the first entry in the pool table, and the entry count. */
  readonly start: number;
  readonly count: number;
}
export interface Packed {
  readonly pools: readonly Pool[];
  /** Same order as the input lists. */
  readonly lists: readonly ListRef[];
}

/** Every integer up to this magnitude is exact in a 32-bit float texel. */
export const MAX_EXACT_TABLE_INTEGER = 2 ** 24;

/**
 * Largest face extent (cm) whose interpolated face-local coordinate stays within a quarter of a
 * `stepCm` cell in 32-bit floats (spacing `span * 2^-23`), and is itself exact as an integer.
 */
export const maxFaceSpanCm = (stepCm: number): number =>
  Math.min(MAX_EXACT_TABLE_INTEGER, stepCm * 2 ** 21);

/** The entry of layer `index`, mapped by `map`, for a face anchored at the part-local `anchor`. */
export function listEntry(index: number, map: LayerMap, anchor: V3): ListEntry {
  const x = anchor[0] - map.origin[0];
  const y = anchor[1] - map.origin[1];
  const z = anchor[2] - map.origin[2];
  return {
    layer: index,
    su: x * map.u[0] + y * map.u[1] + z * map.u[2] || 0,
    sv: x * map.v[0] + y * map.v[1] + z * map.v[2] || 0,
    axes: axisCode(map.u) + 6 * axisCode(map.v),
  };
}

const cellsOf = (l: RegionalLayer): number => l.width * l.height;
const exact = (x: number): boolean =>
  Number.isSafeInteger(x) && Math.abs(x) <= MAX_EXACT_TABLE_INTEGER;

/**
 * Pack layers and distinct ordered face lists into as few pools as the texture dimension allows.
 * Lists share a pool while their union of layers fits; only values the GPU cannot represent exactly,
 * or one face's own data exceeding the real capacity, are refusals. No effect-count quota.
 */
export function packLayers(
  layers: readonly RegionalLayer[],
  lists: readonly (readonly ListEntry[])[],
  maxDimension: number,
): { ok: true; value: Packed } | { ok: false; error: string } {
  // texel and cell indexes are signed 32-bit integers in the shader
  const capacity = Math.min(maxDimension * maxDimension, 2 ** 31 - 1);
  const at = (i: number): RegionalLayer => layers[i] as RegionalLayer;
  const cost = (ids: readonly number[]): number =>
    ids.reduce((s, i) => s + cellsOf(at(i)), 0);
  for (const l of layers) {
    const extent = [l.width * l.stepCm, l.height * l.stepCm];
    if (!extent.every(exact))
      return {
        ok: false,
        error: `layer '${l.id}' spans ${extent.join(" x ")} cm, more than the ${MAX_EXACT_TABLE_INTEGER} cm the renderer addresses exactly`,
      };
  }
  interface Group {
    readonly layers: Set<number>;
    readonly lists: number[];
    cells: number;
    texels: number;
  }
  const groups: Group[] = [];
  for (const [n, list] of lists.entries()) {
    for (const e of list)
      if (!exact(e.su) || !exact(e.sv))
        return {
          ok: false,
          error: `layer '${at(e.layer).id}' is [${e.su}, ${e.sv}] cm from a face it covers, more than the ${MAX_EXACT_TABLE_INTEGER} cm the renderer addresses exactly`,
        };
    const ids = [...new Set(list.map((e) => e.layer))];
    if (cost(ids) > capacity || ids.length * 2 + list.length > capacity)
      return {
        ok: false,
        error: `the appearance of one face needs ${cost(ids)} cells in ${ids.length} layers, more than one ${maxDimension}x${maxDimension} texture of this graphics context holds`,
      };
    let group = groups.at(-1);
    if (group) {
      const seen = group.layers;
      const add = ids.filter((i) => !seen.has(i));
      if (
        group.cells + cost(add) > capacity ||
        group.texels + add.length * 2 + list.length > capacity
      )
        group = undefined;
    }
    if (!group) {
      group = { layers: new Set(), lists: [], cells: 0, texels: 0 };
      groups.push(group);
    }
    for (const i of ids)
      if (!group.layers.has(i)) {
        group.layers.add(i);
        group.cells += cellsOf(at(i));
        group.texels += 2;
      }
    group.texels += list.length;
    group.lists.push(n);
  }
  const shape = (n: number): [number, number] => {
    const width = Math.min(maxDimension, Math.max(1, Math.ceil(Math.sqrt(n))));
    return [width, Math.max(1, Math.ceil(n / width))];
  };
  const pools: Pool[] = [];
  const refs: ListRef[] = new Array(lists.length);
  for (const [p, group] of groups.entries()) {
    const ids = [...group.layers];
    const local = new Map(ids.map((i, k) => [i, k]));
    const [cellsWidth, cellsHeight] = shape(group.cells);
    const [tableWidth, tableHeight] = shape(group.texels);
    const cells = new Uint8Array(cellsWidth * cellsHeight * 4);
    const table = new Float32Array(tableWidth * tableHeight * 4);
    let start = 0;
    for (const [k, i] of ids.entries()) {
      const l = at(i);
      cells.set(l.cells, start * 4);
      table.set(
        [
          l.width,
          l.height,
          l.stepCm,
          0,
          start % cellsWidth,
          Math.floor(start / cellsWidth),
          0,
          0,
        ],
        k * 8,
      );
      start += cellsOf(l);
    }
    let next = ids.length * 2;
    for (const n of group.lists) {
      const list = lists[n] as readonly ListEntry[];
      refs[n] = { pool: p, start: next, count: list.length };
      for (const e of list)
        table.set(
          [local.get(e.layer) as number, e.su, e.sv, e.axes],
          next++ * 4,
        );
    }
    pools.push({
      cellsWidth,
      cellsHeight,
      cells,
      tableWidth,
      tableHeight,
      table,
    });
  }
  return { ok: true, value: { pools, lists: refs } };
}
