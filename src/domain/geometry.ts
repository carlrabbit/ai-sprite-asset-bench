// Geometry: deterministic discrete voxel evaluation of a typed geometry declaration.

import type { Ctx } from "./context";
import { splitId } from "./context";
import type { GeometryOp, InputOf } from "./declarations";
import type { DiagnosticExtras } from "./diagnostics";
import type { Vec3 } from "./math";
import type { MaterialIdentity, ResolvedGeometry } from "./model";
import { VolumeBuilder, type VoxelVolume } from "./volume";

/** Operational allocation bounds: cells of one geometry and of all geometries of one bundle. */
export const MAX_GEOMETRY_CELLS = 1 << 26;
export const MAX_BUNDLE_CELLS = 1 << 27;

type Axis = "x" | "y" | "z";
const AXES: readonly Axis[] = ["x", "y", "z"];
const axisIndex = (a: Axis): number => AXES.indexOf(a);

class GeoFail extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly extras: DiagnosticExtras = {},
  ) {
    super(message);
  }
}
/** The failure was already reported where it occurred (a dependency). */
class GeoSkip extends Error {}

const budgets = new WeakMap<Ctx, { cells: number }>();

/** Evaluates one geometry declaration to a voxel volume; memoized; reports on failure. */
export function geometryVolume(
  ctx: Ctx,
  node: InputOf<"geometry">,
): VoxelVolume | undefined {
  const key = `vol:${node.id}`;
  const cycle = ctx.cycleThrough(key);
  if (cycle)
    return ctx.error(
      "ref.cycle",
      `geometry expansion cycle: ${cycle.map((k) => k.slice(4)).join(" -> ")}`,
      { declaration: node.id },
    );
  return ctx.cached(key, () => {
    try {
      return runBody(ctx, node);
    } catch (e) {
      if (e instanceof GeoSkip) return undefined;
      if (e instanceof GeoFail) {
        ctx.sink.error("evaluate", e.code, e.message, {
          ...e.extras,
          declaration: node.id,
        });
        return undefined;
      }
      throw e;
    }
  });
}

function runBody(ctx: Ctx, node: InputOf<"geometry">): VoxelVolume {
  const size = node.size as Vec3;
  size.forEach((s, i) => {
    if (s < 1)
      throw new GeoFail(
        "geometry.size",
        `size ${AXES[i]} must be a positive integer (found ${s})`,
        { expected: "positive integer", actual: String(s) },
      );
  });
  const cellCount = size[0] * size[1] * size[2];
  const budget = budgets.get(ctx) ?? { cells: 0 };
  budgets.set(ctx, budget);
  budget.cells += cellCount;
  if (cellCount > MAX_GEOMETRY_CELLS || budget.cells > MAX_BUNDLE_CELLS)
    throw new GeoFail(
      "geometry.too-large",
      `a ${size.join("x")} volume (${cellCount} cells) exceeds the allocation budget of ${MAX_GEOMETRY_CELLS} cells per geometry and ${MAX_BUNDLE_CELLS} per bundle`,
      { actual: String(cellCount) },
    );
  const density = 100 / node.cellCm;
  const originCm = node.originCm ?? [0, 0, 0];
  const origin: Vec3 = [
    originCm[0] / 100,
    originCm[1] / 100,
    originCm[2] / 100,
  ];
  const vol = new VolumeBuilder(size, density, origin);

  const resolveMaterial = (ref: string, what: string): MaterialIdentity => {
    const m = ctx.material(ref, what, { declaration: node.id });
    if (!m) throw new GeoSkip();
    return m;
  };
  const palette = new Map<string, MaterialIdentity>();
  for (const [symbol, ref] of Object.entries(node.palette ?? {})) {
    if (symbol === ".")
      throw new GeoFail(
        "geometry.palette-dot",
        "'.' is reserved for the empty cell and cannot be defined in a palette",
      );
    palette.set(symbol, resolveMaterial(ref, `palette entry '${symbol}'`));
  }

  const boxOf = (
    box: { from: readonly number[]; to: readonly number[] } | undefined,
  ): [Vec3, Vec3] =>
    box
      ? checkBox(box.from as unknown as Vec3, box.to as unknown as Vec3, size)
      : [
          [0, 0, 0],
          [size[0] - 1, size[1] - 1, size[2] - 1],
        ];
  const each = (
    lo: Vec3,
    hi: Vec3,
    fn: (x: number, y: number, z: number) => void,
  ): void => {
    for (let z = lo[2]; z <= hi[2]; z++)
      for (let y = lo[1]; y <= hi[1]; y++)
        for (let x = lo[0]; x <= hi[0]; x++) fn(x, y, z);
  };
  const snapshot = (
    lo: Vec3,
    hi: Vec3,
  ): { x: number; y: number; z: number; slot: number }[] => {
    const out: { x: number; y: number; z: number; slot: number }[] = [];
    each(lo, hi, (x, y, z) => {
      const slot = vol.get(x, y, z);
      if (slot !== 0) out.push({ x, y, z, slot });
    });
    return out;
  };

  const run = (op: GeometryOp): void => {
    switch (op.op) {
      case "fill": {
        const [lo, hi] = boxOf(op.box);
        const slot = vol.intern(resolveMaterial(op.material, "'fill'"));
        each(lo, hi, (x, y, z) => vol.set(x, y, z, slot));
        break;
      }
      case "point": {
        const [x, y, z] = op.at;
        if (
          x < 0 ||
          y < 0 ||
          z < 0 ||
          x >= size[0] ||
          y >= size[1] ||
          z >= size[2]
        )
          throw new GeoFail(
            "geometry.out-of-bounds",
            `point (${x}, ${y}, ${z}) is outside the volume (size ${size.join("x")})`,
          );
        vol.set(x, y, z, vol.intern(resolveMaterial(op.material, "'point'")));
        break;
      }
      case "remove": {
        const [lo, hi] = boxOf(op.box);
        each(lo, hi, (x, y, z) => vol.set(x, y, z, 0));
        break;
      }
      case "replace": {
        const [lo, hi] = boxOf(op.box);
        const from = resolveMaterial(op.from, "'replace' (source material)");
        const to = vol.intern(
          resolveMaterial(op.to, "'replace' (target material)"),
        );
        each(lo, hi, (x, y, z) => {
          const slot = vol.get(x, y, z);
          if (slot !== 0 && vol.table[slot - 1]?.id === from.id)
            vol.set(x, y, z, to);
        });
        break;
      }
      case "include": {
        const target = ctx.lookup(op.geometry, "geometry", "'include'", {
          declaration: node.id,
        });
        if (!target) throw new GeoSkip();
        const src = geometryVolume(ctx, target);
        if (!src) throw new GeoSkip();
        const name = splitId(target.id).name;
        if (src.density !== density)
          throw new GeoFail(
            "geometry.include-density",
            `cannot include '${name}': its cell size ${target.cellCm} cm differs from this geometry's ${node.cellCm} cm (unlike grids are composed as separate parts, never resampled)`,
            { expected: `${node.cellCm} cm`, actual: `${target.cellCm} cm` },
          );
        const at = op.at;
        for (let a = 0; a < 3; a++) {
          const s = src.size[a] as number;
          const o = at[a] as number;
          if (o < 0 || o + s > (size[a] as number))
            throw new GeoFail(
              "geometry.include-fit",
              `included geometry '${name}' (size ${src.size.join("x")}) at offset ${at.join(" ")} does not fit in volume ${size.join("x")} on axis ${AXES[a]}`,
              {
                expected: `0 <= offset and offset + ${s} <= ${size[a]}`,
                actual: `offset ${o}`,
              },
            );
        }
        for (const c of src.cells())
          vol.set(
            c.x + at[0],
            c.y + at[1],
            c.z + at[2],
            vol.intern(c.material),
          );
        break;
      }
      case "repeat": {
        const [lo, hi] = boxOf(op.box);
        const off = op.offset;
        const count = op.count;
        if (count < 0)
          throw new GeoFail(
            "geometry.repeat-count",
            `repeat count must be a nonnegative integer (found ${count})`,
            { expected: "integer >= 0", actual: String(count) },
          );
        const snap = snapshot(lo, hi);
        if (count > 0)
          for (const k of count === 1 ? [1] : [1, count])
            checkBox(
              [lo[0] + off[0] * k, lo[1] + off[1] * k, lo[2] + off[2] * k],
              [hi[0] + off[0] * k, hi[1] + off[1] * k, hi[2] + off[2] * k],
              size,
              `copy ${k} of the repeated region`,
            );
        // A zero offset rewrites every cell onto itself, and an empty snapshot copies nothing:
        // both are no-ops (region and bounds were still validated above), so never iterate.
        const noop = snap.length === 0 || off.every((d) => d === 0);
        for (let k = 1; !noop && k <= count; k++)
          for (const c of snap)
            vol.set(
              c.x + off[0] * k,
              c.y + off[1] * k,
              c.z + off[2] * k,
              c.slot,
            );
        break;
      }
      case "mirror": {
        const [lo, hi] = boxOf(op.box);
        const p = op.at;
        if (!Number.isInteger(p * 2))
          throw new GeoFail(
            "geometry.mirror-coordinate",
            `mirror coordinate must be an integer or half-integer grid boundary (found ${p})`,
            { expected: "n or n.5", actual: String(p) },
          );
        const a = axisIndex(op.axis);
        const dlo = [...lo] as [number, number, number];
        const dhi = [...hi] as [number, number, number];
        dlo[a] = 2 * p - 1 - (hi[a] as number);
        dhi[a] = 2 * p - 1 - (lo[a] as number);
        checkBox(dlo, dhi, size, "the mirrored region");
        for (const c of snapshot(lo, hi)) {
          const d = [c.x, c.y, c.z];
          d[a] = 2 * p - 1 - (d[a] as number);
          vol.set(d[0] as number, d[1] as number, d[2] as number, c.slot);
        }
        break;
      }
      case "slices":
        runSlices(op, size, palette, vol);
        break;
    }
  };
  for (const op of node.operations) {
    try {
      run(op);
    } catch (e) {
      // name the failing operation so the source line is easy to find
      if (e instanceof GeoFail) e.extras.member ??= op.op;
      throw e;
    }
  }
  return vol.finish();
}

function checkBox(
  from: Vec3,
  to: Vec3,
  size: Vec3,
  what = "region",
): [Vec3, Vec3] {
  for (let a = 0; a < 3; a++) {
    const f = from[a] as number;
    const t = to[a] as number;
    const s = size[a] as number;
    if (f > t)
      throw new GeoFail(
        "geometry.region-order",
        `${what} is reversed on axis ${AXES[a]}: from ${f} to ${t} (ranges are inclusive and ordered)`,
        { expected: "from <= to", actual: `${f} > ${t}` },
      );
    if (f < 0 || t >= s)
      throw new GeoFail(
        "geometry.out-of-bounds",
        `${what} spans ${AXES[a]} ${f}..${t}, outside the volume (valid 0..${s - 1}); regions are never clipped`,
        { expected: `0..${s - 1}`, actual: `${f}..${t}` },
      );
  }
  return [from, to];
}

/** [width axis, height axis] of a slice map as indexes into (x, y, z). */
function sliceDims(axis: Axis): { w: number; h: number } {
  if (axis === "x") return { w: 2, h: 1 };
  if (axis === "y") return { w: 0, h: 2 };
  return { w: 0, h: 1 };
}

function runSlices(
  op: Extract<GeometryOp, { op: "slices" }>,
  size: Vec3,
  palette: ReadonlyMap<string, MaterialIdentity>,
  vol: VolumeBuilder,
): void {
  const ai = axisIndex(op.axis);
  const dims = sliceDims(op.axis);
  const w = size[dims.w] as number;
  const h = size[dims.h] as number;
  for (const s of op.slices) {
    if (s.from > s.to)
      throw new GeoFail(
        "geometry.slice-range",
        `slice range ${s.from}..${s.to} is reversed (ranges are inclusive and ordered)`,
        { expected: "from <= to" },
      );
    const lim = size[ai] as number;
    if (s.from < 0 || s.to >= lim)
      throw new GeoFail(
        "geometry.out-of-bounds",
        `slice ${s.from}..${s.to} is outside the volume along ${op.axis} (valid 0..${lim - 1}); slices are never clipped`,
        { expected: `0..${lim - 1}`, actual: `${s.from}..${s.to}` },
      );
    if (s.rows.length !== h)
      throw new GeoFail(
        "geometry.map-height",
        `${op.axis} slice map has ${s.rows.length} rows but needs ${h} (size ${AXES[dims.h]}); maps are never padded or clipped`,
        { expected: String(h), actual: String(s.rows.length) },
      );
    const writes: { row: number; col: number; mat: MaterialIdentity | null }[] =
      [];
    s.rows.forEach((row, r) => {
      if (row.length !== w)
        throw new GeoFail(
          "geometry.map-width",
          `map row ${r} of slice ${s.from} has ${row.length} symbols but needs ${w} (size ${AXES[dims.w]}); maps are never padded or clipped`,
          { expected: String(w), actual: String(row.length) },
        );
      for (let c = 0; c < w; c++) {
        const ch = row[c] as string;
        if (ch === ".") {
          writes.push({ row: r, col: c, mat: null });
          continue;
        }
        const m = palette.get(ch);
        if (!m)
          throw new GeoFail(
            "geometry.unknown-symbol",
            `map symbol '${ch}' (slice ${s.from}, row ${r}, column ${c}) is not defined in the palette${palette.size === 0 ? " (the geometry has no palette)" : ""}`,
            {
              expected: [...palette.keys()].join(" ") || "(no symbols)",
              actual: ch,
            },
          );
        writes.push({ row: r, col: c, mat: m });
      }
    });
    for (let idx = s.from; idx <= s.to; idx++) {
      for (const wr of writes) {
        let x: number;
        let y: number;
        let z: number;
        if (op.axis === "x") {
          x = idx;
          z = wr.col;
          y = size[1] - 1 - wr.row;
        } else if (op.axis === "y") {
          y = idx;
          x = wr.col;
          z = wr.row;
        } else {
          z = idx;
          x = wr.col;
          y = size[1] - 1 - wr.row;
        }
        vol.set(x, y, z, wr.mat ? vol.intern(wr.mat) : 0);
      }
    }
  }
}

/** Final resolved geometry declaration. */
export function geometryDeclaration(
  ctx: Ctx,
  node: InputOf<"geometry">,
): ResolvedGeometry | undefined {
  const volume = geometryVolume(ctx, node);
  if (!volume) return undefined;
  const { document, name } = splitId(node.id);
  return {
    kind: "geometry",
    id: node.id,
    name,
    document,
    size: volume.size,
    density: volume.density,
    origin: volume.origin,
    physicalSize: volume.physicalSize,
    volume,
  };
}
