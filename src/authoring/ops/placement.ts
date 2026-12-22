// Reusable placement operations over one shared fit kernel. Region-local U, V, W coordinates,
// integer centimeters, half-open boxes, lattice-snapped footprint minima. No resizing, no packing
// optimizer: deterministic, bounded heuristics that report what they could not place.

import type { Picker } from "../../author/physical";
import { Xorshift32 } from "../rng";
import {
  type Box,
  boxOf,
  ceilLattice,
  type FitCandidate,
  type FitRegion,
  floorLattice,
  IDENTITY_ROT,
  mulRot,
  orientedSize,
  type Placement,
  type Rot,
  rotationOf,
  rotVec,
  SUPPORT_ORIENTATION,
  tolerance,
  tryAt,
  type V3,
} from "../spatial";
import { AuthoringError } from "../types";
import { type PlacementSection, Trace } from "./explain";
import { Selector } from "./selection";

export interface PlaceCommon {
  readonly candidates: readonly FitCandidate[];
  readonly region: FitRegion;
  /** Exclusions and prior reservations (region-local); touching is allowed. */
  readonly reserved?: readonly Box[];
  /** Permitted orientations in preference order (default identity). */
  readonly orientations?: readonly Rot[];
  /** Deterministic candidate selector over n eligible candidates (default: first eligible). */
  readonly selector?: (n: number) => Picker;
  /** Requested count; absent means fill. */
  readonly count?: number;
  /** Fixed kind: do not substitute alternatives when the chosen candidate does not fit. */
  readonly fixedKind?: boolean;
}

export interface PlaceResult {
  readonly placements: readonly Placement[];
  readonly requested: number | null;
  readonly unplaced: number;
  /** Why placement stopped short, or null. */
  readonly reason: string | null;
  /** Fill mode: how many were placed (capacity of this configuration). */
  readonly capacity: number | null;
  readonly skipped?: readonly string[];
  /** Present when the operation stopped short (or placed nothing): what it searched and why. */
  readonly explanation?: readonly PlacementSection[];
}

function check(c: PlaceCommon): {
  orientations: readonly Rot[];
  reserved: Box[];
} {
  if (c.count !== undefined && !(Number.isSafeInteger(c.count) && c.count >= 0))
    throw new AuthoringError(
      "place.bad-count",
      `count must be a non-negative integer; got ${String(c.count)}`,
    );
  const s = c.region.step;
  if (s.some((x, i) => i < 2 && !(Number.isSafeInteger(x) && x > 0)))
    throw new AuthoringError(
      "place.bad-step",
      "placement increments must be positive integers",
    );
  return {
    orientations: c.orientations?.length ? c.orientations : [IDENTITY_ROT],
    reserved: [...(c.reserved ?? [])],
  };
}
const order = (primary: number, n: number, fixed: boolean): number[] => {
  if (fixed) return [primary];
  const out = [primary];
  for (let i = 0; i < n; i++) if (i !== primary) out.push(i);
  return out;
};
const finish = (
  placements: Placement[],
  requested: number | null,
  reason: string | null,
  skipped?: string[],
  explain?: () => readonly PlacementSection[],
): PlaceResult => ({
  ...(explain &&
  (placements.length === 0 ||
    (requested !== null && placements.length < requested))
    ? { explanation: explain() }
    : {}),
  placements,
  requested,
  unplaced: requested === null ? 0 : requested - placements.length,
  reason:
    requested !== null && placements.length < requested
      ? (reason ?? "no remaining slot fits")
      : reason && requested === null
        ? reason
        : null,
  capacity: requested === null ? placements.length : null,
  ...(skipped?.length ? { skipped } : {}),
});
const noCandidates = (c: PlaceCommon): PlaceResult | null =>
  c.candidates.length === 0
    ? finish([], c.count ?? null, "no eligible candidate", undefined, () => [
        new Trace(0).section({
          candidates: [],
          orientations: [],
          region: c.region,
          domain: c.region.domain,
        }),
      ])
    : null;

export type Align = "min" | "center" | "max";

/** Perpendicular coordinate for an oriented extent in [lo, hi) on the lattice; null when it cannot fit. */
function alignPerp(
  align: Align,
  lo: number,
  hi: number,
  extent: number,
  origin: number,
  step: number,
): number | null {
  const first = ceilLattice(lo, origin, step);
  let v: number;
  if (align === "min") v = first;
  else if (align === "max") v = floorLattice(hi - extent, origin, step);
  else v = Math.max(first, floorLattice((lo + hi - extent) / 2, origin, step));
  const tol = tolerance(lo, hi, extent);
  return v >= lo - tol && v + extent <= hi + tol ? v : null;
}

export interface LinearOptions {
  readonly axis?: "u" | "v";
  readonly insetStart?: number;
  readonly insetEnd?: number;
  readonly insetPerp?: number;
  readonly align?: Align;
  readonly gap?: number;
}

/** Single-axis row: candidates advance along the axis by placed extent + gap rounded up to the lattice. */
export function placeLinear(
  c: PlaceCommon,
  o: LinearOptions = {},
): PlaceResult {
  return linear(c, o, (c.reserved ?? []).length);
}
/** `authored`: how many of the reserved boxes were authored (the rest are earlier items). */
function linear(
  c: PlaceCommon,
  o: LinearOptions,
  authored: number,
  edge?: Edge,
): PlaceResult {
  const empty = noCandidates(c);
  if (empty) return empty;
  const { orientations, reserved } = check(c);
  const a = o.axis === "v" ? 1 : 0;
  const p = a === 0 ? 1 : 0;
  const gap = o.gap ?? 0;
  if (!(Number.isSafeInteger(gap) && gap >= 0))
    throw new AuthoringError(
      "place.bad-gap",
      "gap must be a non-negative integer",
    );
  const dom = c.region.domain;
  const dmin: [number, number, number] = [...dom.min];
  const dmax: [number, number, number] = [...dom.max];
  dmin[a] += o.insetStart ?? 0;
  dmax[a] -= o.insetEnd ?? 0;
  dmin[p] += o.insetPerp ?? 0;
  dmax[p] -= o.insetPerp ?? 0;
  const domain: Box = { min: dmin, max: dmax };
  const trace = new Trace(authored, reserved);
  const explain = () => [
    trace.section({
      candidates: c.candidates,
      orientations,
      region: c.region,
      domain,
      ...(edge ? { edge } : {}),
    }),
  ];
  if (!(dmin[0] < dmax[0] && dmin[1] < dmax[1] && dmin[2] < dmax[2]))
    return finish(
      [],
      c.count ?? null,
      "insets leave no placement domain",
      undefined,
      explain,
    );
  const { origin, step, supportW } = c.region;
  const sel = (c.selector ?? ((n) => new Selector(n)))(c.candidates.length);
  const placements: Placement[] = [];
  let cursor = ceilLattice(dmin[a], origin[a], step[a]);
  const limit = c.count ?? Number.POSITIVE_INFINITY;
  const align = o.align ?? "min";
  while (placements.length < limit) {
    const primary = sel.pick();
    let placed: Placement | null = null;
    for (let u = cursor; u < dmax[a] && !placed; u += step[a]) {
      for (const ci of order(
        primary,
        c.candidates.length,
        c.fixedKind === true,
      )) {
        placed = tryAt(
          c.candidates[ci] as FitCandidate,
          ci,
          orientations,
          (size) => {
            const v = alignPerp(
              align,
              dmin[p],
              dmax[p],
              size[p],
              origin[p],
              step[p],
            );
            if (v === null) return null;
            const t: [number, number, number] = [0, 0, supportW];
            t[a] = u;
            t[p] = v;
            return t;
          },
          domain,
          reserved,
          (oi, why, blocker) => trace.note(ci, oi, why, blocker),
        );
        if (placed) break;
      }
    }
    if (!placed) break;
    trace.accepted();
    placements.push(placed);
    reserved.push(placed.box);
    cursor = ceilLattice(placed.box.max[a] + gap, origin[a], step[a]);
  }
  return finish(
    placements,
    c.count ?? null,
    "the row has no further slot that fits",
    undefined,
    explain,
  );
}

export interface GridOptions {
  readonly pitch?: readonly [number, number];
  readonly gap?: number;
  readonly insetU?: number;
  readonly insetV?: number;
}

/** Fixed grid slots in row-major order (V then U); blocked slots are skipped, never shifted. */
export function placeGrid(c: PlaceCommon, o: GridOptions = {}): PlaceResult {
  const empty = noCandidates(c);
  if (empty) return empty;
  const { orientations, reserved } = check(c);
  const gap = o.gap ?? 0;
  const { origin, step, supportW } = c.region;
  let need: [number, number] = [0, 0];
  for (const cand of c.candidates)
    for (const r of orientations) {
      const s = orientedSize(cand, r);
      need = [Math.max(need[0], s[0] + gap), Math.max(need[1], s[1] + gap)];
    }
  let pitch: [number, number];
  if (o.pitch) {
    if (
      o.pitch[0] < need[0] - tolerance(need[0]) ||
      o.pitch[1] < need[1] - tolerance(need[1])
    )
      throw new AuthoringError(
        "place.pitch-too-small",
        `pitch [${o.pitch.join(", ")}] is smaller than the largest oriented footprint plus gap [${need.join(", ")}]`,
      );
    pitch = [o.pitch[0], o.pitch[1]];
  } else
    pitch = [
      ceilLattice(need[0], 0, step[0]),
      ceilLattice(need[1], 0, step[1]),
    ];
  const dom = c.region.domain;
  const domain: Box = {
    min: [
      dom.min[0] + (o.insetU ?? 0),
      dom.min[1] + (o.insetV ?? 0),
      dom.min[2],
    ],
    max: [
      dom.max[0] - (o.insetU ?? 0),
      dom.max[1] - (o.insetV ?? 0),
      dom.max[2],
    ],
  };
  const sel = (c.selector ?? ((n) => new Selector(n)))(c.candidates.length);
  const placements: Placement[] = [];
  const skipped: string[] = [];
  const trace = new Trace((c.reserved ?? []).length, reserved);
  const limit = c.count ?? Number.POSITIVE_INFINITY;
  const u0 = ceilLattice(domain.min[0], origin[0], step[0]);
  const v0 = ceilLattice(domain.min[1], origin[1], step[1]);
  for (
    let v = v0;
    v < domain.max[1] && placements.length < limit;
    v += pitch[1]
  )
    for (
      let u = u0;
      u < domain.max[0] && placements.length < limit;
      u += pitch[0]
    ) {
      const primary = sel.pick();
      let placed: Placement | null = null;
      for (const ci of order(
        primary,
        c.candidates.length,
        c.fixedKind === true,
      )) {
        placed = tryAt(
          c.candidates[ci] as FitCandidate,
          ci,
          orientations,
          [u, v, supportW],
          domain,
          reserved,
          (oi, why, blocker) => trace.note(ci, oi, why, blocker),
        );
        if (placed) break;
      }
      if (placed) {
        placements.push(placed);
        reserved.push(placed.box);
      } else skipped.push(`${u},${v}`);
    }
  return finish(
    placements,
    c.count ?? null,
    "the remaining grid slots are blocked or too small",
    skipped,
    () => [
      trace.section({
        candidates: c.candidates,
        orientations,
        region: c.region,
        domain,
      }),
    ],
  );
}

export type Edge = "south" | "east" | "north" | "west";
export interface BoundaryOptions {
  readonly edges: readonly Edge[];
  readonly inset?: number;
  readonly gap?: number;
  /** Turn each edge's items about W so their front (+Z) points into the region, keeping them upright. */
  readonly faceInward?: boolean;
}
const INWARD: Record<Edge, V3> = {
  south: [0, 1, 0],
  east: [-1, 0, 0],
  north: [0, -1, 0],
  west: [1, 0, 0],
};
/**
 * The turn about W after which this orientation's front, projected on the support, points inward
 * from the edge. Tilt is preserved.
 */
function faceEdge(r: Rot, edge: Edge): Rot {
  const front = rotVec(r, [0, 0, 1]);
  if (Math.hypot(front[0], front[1]) < 1e-9)
    throw new AuthoringError(
      "place.bad-orientation",
      "face_inward turns items about W; an orientation whose front points along +w or -w cannot face an edge",
    );
  const inward = INWARD[edge];
  const turn =
    Math.atan2(inward[1], inward[0]) - Math.atan2(front[1], front[0]);
  return mulRot(rotationOf([0, 0, (turn * 180) / Math.PI]), r);
}

/** Edge rows in the listed order; later edges respect every earlier accepted box (no corner duplicates). */
export function placeBoundary(c: PlaceCommon, o: BoundaryOptions): PlaceResult {
  const empty = noCandidates(c);
  if (empty) return empty;
  check(c);
  const reserved: Box[] = [...(c.reserved ?? [])];
  const out: Placement[] = [];
  const sections: PlacementSection[] = [];
  const authored = reserved.length;
  const limit = c.count ?? Number.POSITIVE_INFINITY;
  for (const edge of o.edges) {
    if (out.length >= limit) break;
    const horizontal = edge === "south" || edge === "north";
    const base: PlaceCommon = {
      ...c,
      reserved,
      ...(c.count !== undefined ? { count: c.count - out.length } : {}),
      ...(o.faceInward
        ? {
            orientations: (c.orientations?.length
              ? c.orientations
              : [SUPPORT_ORIENTATION]
            ).map((r) => faceEdge(r, edge)),
          }
        : {}),
    };
    const r = linear(
      base,
      {
        axis: horizontal ? "u" : "v",
        align: edge === "south" || edge === "west" ? "min" : "max",
        insetPerp: 0,
        ...(o.gap !== undefined ? { gap: o.gap } : {}),
        ...(o.inset ? { insetStart: o.inset, insetEnd: o.inset } : {}),
      },
      authored,
      edge,
    );
    sections.push(...(r.explanation ?? []));
    for (const p of r.placements) {
      out.push(p);
      reserved.push(p.box);
    }
  }
  return finish(
    out,
    c.count ?? null,
    "the listed edges have no further slot that fits",
    undefined,
    () => sections,
  );
}
export interface SupportedOptions {
  readonly gap?: number;
  readonly insetU?: number;
  readonly insetV?: number;
  /** "row": one kind per row (kind fixed within the row). */
  readonly group?: "none" | "row";
}

/** Rows from the support corner: advance U by width+gap, rows by the deepest accepted item+gap. */
export function placeSupported(
  c: PlaceCommon,
  o: SupportedOptions = {},
): PlaceResult {
  const empty = noCandidates(c);
  if (empty) return empty;
  const { orientations, reserved } = check(c);
  const gap = o.gap ?? 0;
  const { origin, step, supportW } = c.region;
  const dom = c.region.domain;
  const domain: Box = {
    min: [
      dom.min[0] + (o.insetU ?? 0),
      dom.min[1] + (o.insetV ?? 0),
      dom.min[2],
    ],
    max: [
      dom.max[0] - (o.insetU ?? 0),
      dom.max[1] - (o.insetV ?? 0),
      dom.max[2],
    ],
  };
  const sel = (c.selector ?? ((n) => new Selector(n)))(c.candidates.length);
  const placements: Placement[] = [];
  const trace = new Trace((c.reserved ?? []).length, reserved);
  const limit = c.count ?? Number.POSITIVE_INFINITY;
  const grouped = o.group === "row";
  let rowV = ceilLattice(domain.min[1], origin[1], step[1]);
  const startU = ceilLattice(domain.min[0], origin[0], step[0]);
  while (placements.length < limit && rowV < domain.max[1]) {
    let cursor = startU;
    let rowMax = Number.NEGATIVE_INFINITY;
    let rowCount = 0;
    const rowKind = grouped ? sel.pick() : -1;
    while (placements.length < limit && cursor < domain.max[0]) {
      const primary = grouped ? rowKind : sel.pick();
      let placed: Placement | null = null;
      for (const ci of order(
        primary,
        c.candidates.length,
        grouped || c.fixedKind === true,
      )) {
        placed = tryAt(
          c.candidates[ci] as FitCandidate,
          ci,
          orientations,
          [cursor, rowV, supportW],
          domain,
          reserved,
          (oi, why, blocker) => trace.note(ci, oi, why, blocker),
        );
        if (placed) break;
      }
      if (placed) {
        trace.accepted();
        placements.push(placed);
        reserved.push(placed.box);
        rowCount++;
        rowMax = Math.max(rowMax, placed.box.max[1]);
        cursor = ceilLattice(placed.box.max[0] + gap, origin[0], step[0]);
      } else cursor += step[0];
    }
    rowV =
      rowCount > 0
        ? ceilLattice(rowMax + gap, origin[1], step[1])
        : rowV + step[1];
  }
  return finish(
    placements,
    c.count ?? null,
    "the support has no further row space that fits",
    undefined,
    () => [
      trace.section({
        candidates: c.candidates,
        orientations,
        region: c.region,
        domain,
      }),
    ],
  );
}

export interface SeededOptions {
  readonly seed: number;
  /** Attempts per requested item (default 32). */
  readonly attempts?: number;
}
export const DEFAULT_ATTEMPTS = 32;

/**
 * Seeded distribution: per attempt draw candidate, orientation, then U and V lattice indices from one
 * xorshift32 stream. Accepted boxes are reserved immediately; exhausted attempts leave the item unplaced.
 */
export function placeSeeded(c: PlaceCommon, o: SeededOptions): PlaceResult {
  if (c.count === undefined)
    throw new AuthoringError(
      "place.count-required",
      "seeded distribution needs an explicit count",
    );
  const empty = noCandidates(c);
  if (empty) return empty;
  const { orientations, reserved } = check(c);
  const attempts = o.attempts ?? DEFAULT_ATTEMPTS;
  if (!(Number.isSafeInteger(attempts) && attempts > 0))
    throw new AuthoringError(
      "place.bad-attempts",
      "attempts must be a positive integer",
    );
  const rng = new Xorshift32(o.seed);
  const sel = c.selector
    ? c.selector(c.candidates.length)
    : new Selector(c.candidates.length, { mode: "uniform", seed: o.seed }, rng);
  const { origin, step, supportW, domain } = c.region;
  const placements: Placement[] = [];
  const authored = (c.reserved ?? []).length;
  // evidence of the items that stayed unplaced; a later success never erases it
  const failed = new Trace(authored, reserved);
  let failedItems = 0;
  for (let item = 0; item < c.count; item++) {
    const trace = new Trace(authored, reserved);
    let accepted = false;
    for (let k = 0; k < attempts; k++) {
      const ci = sel.pick();
      const oi = orientations.length > 1 ? rng.index(orientations.length) : 0;
      const cand = c.candidates[ci] as FitCandidate;
      const size = orientedSize(cand, orientations[oi] as Rot);
      const uHi = floorLattice(domain.max[0] - size[0], origin[0], step[0]);
      const vHi = floorLattice(domain.max[1] - size[1], origin[1], step[1]);
      const uLo = ceilLattice(domain.min[0], origin[0], step[0]);
      const vLo = ceilLattice(domain.min[1], origin[1], step[1]);
      if (uHi < uLo || vHi < vLo) {
        // no start to sample (no draw): too wide for the domain, else no lattice position
        const wide = [0, 1].some((a) => {
          const room = (domain.max[a] as number) - (domain.min[a] as number);
          return (size[a] as number) > room + tolerance(room);
        });
        trace.note(ci, oi, wide ? "outside" : "alignment");
        continue;
      }
      const nu = Math.round((uHi - uLo) / step[0]) + 1;
      const nv = Math.round((vHi - vLo) / step[1]) + 1;
      const u = uLo + rng.index(nu) * step[0];
      const v = vLo + rng.index(nv) * step[1];
      const placed = tryAt(
        cand,
        ci,
        [orientations[oi] as Rot],
        [u, v, supportW],
        domain,
        reserved,
        (_, why, blocker) => trace.note(ci, oi, why, blocker),
      );
      if (placed) {
        accepted = true;
        placements.push({ ...placed, orientation: oi });
        reserved.push(placed.box);
        break;
      }
    }
    if (!accepted) {
      failed.absorb(trace);
      failedItems++;
    }
  }
  return finish(
    placements,
    c.count,
    "attempt budget exhausted before every item fit",
    undefined,
    () => [
      failed.section({
        candidates: c.candidates,
        orientations,
        region: c.region,
        domain,
        seeded: true,
        failedItems,
      }),
    ],
  );
}

/** Convenience: a region domain [0,size) with lattice origin 0, step and support at W = 0. */
export function regionOf(size: V3, step: number | V3, supportW = 0): FitRegion {
  const st: V3 = typeof step === "number" ? [step, step, step] : step;
  return {
    domain: boxOf([0, 0, 0], size),
    origin: [0, 0, 0],
    step: st,
    supportW,
  };
}
// ---- canonical placement operations (kind contract: context + bound options) ---------------------

type Opts = Record<string, unknown>;
const pick = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
const int = (o: Opts, k: string): number | undefined =>
  typeof o[k] === "number" ? (o[k] as number) : undefined;

/** placement.linear: one row along a region axis. */
export const linearPlacement = (c: PlaceCommon, o: Opts): PlaceResult =>
  placeLinear(
    c,
    pick({
      axis: o.axis as "u" | "v" | undefined,
      insetStart: int(o, "inset_start_cm"),
      insetEnd: int(o, "inset_end_cm"),
      insetPerp: int(o, "inset_perp_cm"),
      align: o.align as Align | undefined,
      gap: int(o, "gap_cm"),
    }),
  );
/** placement.grid: fixed row-major slots. */
export const gridPlacement = (c: PlaceCommon, o: Opts): PlaceResult =>
  placeGrid(
    c,
    pick({
      pitch: Array.isArray(o.pitch_cm)
        ? (o.pitch_cm as unknown as [number, number])
        : undefined,
      gap: int(o, "gap_cm"),
      insetU: int(o, "inset_u_cm"),
      insetV: int(o, "inset_v_cm"),
    }),
  );
/** placement.boundary: along selected region edges. */
export const boundaryPlacement = (c: PlaceCommon, o: Opts): PlaceResult =>
  placeBoundary(
    c,
    pick({
      edges: (o.edges ?? []) as readonly Edge[],
      inset: int(o, "inset_cm"),
      gap: int(o, "gap_cm"),
      faceInward: o.face_inward === true ? true : undefined,
    }),
  );
/** placement.supported_population: rows from the support corner. */
export const supportedPlacement = (c: PlaceCommon, o: Opts): PlaceResult =>
  placeSupported(
    c,
    pick({
      gap: int(o, "gap_cm"),
      insetU: int(o, "inset_u_cm"),
      insetV: int(o, "inset_v_cm"),
      group: o.group as "none" | "row" | undefined,
    }),
  );
/** placement.seeded_distribution: seeded random positions. */
export const seededPlacement = (c: PlaceCommon, o: Opts): PlaceResult =>
  placeSeeded(
    c,
    pick({ seed: o.seed as number, attempts: int(o, "attempts") }),
  );
