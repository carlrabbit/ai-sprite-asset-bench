// Production profiles: normalization of views, directions, lighting and sampling settings.

import { type Ctx, splitId } from "./context";
import type { InputOf } from "./declarations";
import type { DiagnosticExtras } from "./diagnostics";
import {
  canonicalQuat,
  eulerMatrix,
  exactAxes,
  matQuat,
  normalize,
  type Vec3,
} from "./math";
import type {
  ResolvedLight,
  ResolvedOrientation,
  ResolvedProduction,
  ResolvedView,
} from "./model";
import { EDITOR_MAX_STRING_LENGTH } from "./representation";

/** Canonical view names by azimuth degrees (anatomical sides, not viewer-relative). */
export const CANONICAL_VIEWS: ReadonlyMap<number, string> = new Map([
  [0, "front"],
  [45, "front_left"],
  [90, "left"],
  [135, "back_left"],
  [180, "back"],
  [225, "back_right"],
  [270, "right"],
  [315, "front_right"],
]);
/** A direction entry of a manifest ({"index","name","azimuthDegrees"}) is at least this long. */
const MIN_BYTES_PER_DIRECTION = 40;
const CANONICAL_AZIMUTH = new Map([...CANONICAL_VIEWS].map(([a, n]) => [n, a]));

export function resolveProduction(
  ctx: Ctx,
  node: InputOf<"production">,
): ResolvedProduction | undefined {
  return ctx.cached(node.id, () => {
    const { document, name } = splitId(node.id);
    let ok = true;
    const fail = (
      code: string,
      message: string,
      extras: DiagnosticExtras = {},
    ): void => {
      ctx.error(code, message, { declaration: node.id, ...extras });
      ok = false;
    };

    const { elevation, pixelsPerUnit: ppu, fps } = node;
    if (!(elevation >= -90 && elevation <= 90))
      fail(
        "production.elevation",
        `elevation must be within [-90, 90] degrees (found ${elevation}); the poles are valid`,
        { expected: "-90..90", actual: String(elevation) },
      );
    if (!(ppu > 0))
      fail(
        "production.pixels-per-unit",
        `pixelsPerUnit must be positive (found ${ppu})`,
      );
    if (!(fps > 0))
      fail("production.fps", `fps must be positive (found ${fps})`);
    const [min, max] = node.depthRange;
    if (!(min < max))
      fail(
        "production.depth-range",
        `depthRange needs min < max (found ${min} ${max})`,
        { expected: "min < max" },
      );
    const ambient = node.ambient ?? 1;
    if (ambient < 0)
      fail(
        "production.ambient",
        `ambient must be nonnegative (found ${ambient})`,
      );

    const lights: ResolvedLight[] = [];
    for (const l of node.lights ?? []) {
      const d: Vec3 = l.direction;
      if (d[0] === 0 && d[1] === 0 && d[2] === 0) {
        fail(
          "production.light-direction",
          "a light direction must be a nonzero vector",
        );
        continue;
      }
      if (l.intensity < 0) {
        fail(
          "production.light-intensity",
          `light intensity must be nonnegative (found ${l.intensity})`,
        );
        continue;
      }
      lights.push({
        direction: d,
        unitDirection: normalize(d),
        intensity: l.intensity,
      });
    }

    const chans: ("color" | "depth")[] = [];
    for (const c of node.channels) {
      if (chans.includes(c))
        fail("production.channels", `channel '${c}' is listed twice`);
      else chans.push(c);
    }
    if (!chans.includes("color"))
      fail(
        "production.channels",
        "channels must include 'color' (color is required; add 'depth' for layered depth-compatible output)",
        { expected: "color [depth]", actual: chans.join(" ") || "(none)" },
      );

    // views: exactly one of directions / views
    const views: ResolvedView[] = [];
    let viewSource: "directions" | "views" = "directions";
    if (node.directions !== undefined && node.views) {
      fail(
        "production.views-conflict",
        "use exactly one of 'directions' or 'views', not both",
      );
    } else if (node.directions === undefined && !node.views) {
      fail(
        "production.views-missing",
        `production '${name}' needs exactly one of 'directions' or 'views'`,
      );
    } else if (node.directions !== undefined) {
      const n = node.directions;
      if (!(n >= 1))
        fail(
          "production.directions",
          `directions must be a positive integer (found ${n})`,
        );
      else if (n * MIN_BYTES_PER_DIRECTION > EDITOR_MAX_STRING_LENGTH)
        fail(
          "production.directions",
          `${n} directions cannot be listed in any package manifest (one JSON string of at most ${EDITOR_MAX_STRING_LENGTH} characters)`,
        );
      else
        for (let i = 0; i < n; i++) {
          const exact = (360 * i) % n === 0 ? (360 * i) / n : null;
          const canonicalName =
            exact !== null ? CANONICAL_VIEWS.get(exact) : undefined;
          views.push({
            index: i,
            name: canonicalName ?? `view_${i}`,
            azimuth: (360 * i) / n,
            canonical: canonicalName !== undefined,
          });
        }
    } else {
      viewSource = "views";
      const names = new Set<string>();
      const azimuths = new Set<number>();
      let i = 0;
      for (const v of node.views ?? []) {
        const az = v.azimuth;
        let good = true;
        if (names.has(v.name)) {
          fail(
            "production.view-duplicate",
            `view name '${v.name}' is used twice`,
            { member: v.name },
          );
          good = false;
        }
        if (azimuths.has(az)) {
          fail(
            "production.view-duplicate",
            `azimuth ${az} is used by two views`,
            { member: v.name },
          );
          good = false;
        }
        if (!(az >= 0 && az < 360)) {
          fail(
            "production.view-azimuth",
            `azimuth must be in [0, 360) and is never wrapped (found ${az})`,
            {
              member: v.name,
              expected: "0 <= azimuth < 360",
              actual: String(az),
            },
          );
          good = false;
        }
        const canon = CANONICAL_AZIMUTH.get(v.name);
        if (canon !== undefined && az !== canon && good) {
          fail(
            "production.view-name",
            `view '${v.name}' is canonical for azimuth ${canon}, not ${az}; use a custom name for other angles`,
            {
              member: v.name,
              expected: `${v.name} ${canon}`,
              actual: `${v.name} ${az}`,
            },
          );
          good = false;
        }
        names.add(v.name);
        azimuths.add(az);
        if (good)
          views.push({
            index: i,
            name: v.name,
            azimuth: az,
            canonical: canon !== undefined,
          });
        i++;
      }
    }

    const orientations: ResolvedOrientation[] = [];
    const declared = node.orientations ?? [
      { name: "identity", rotation: [0, 0, 0] as Vec3 },
    ];
    if (declared.length === 0)
      fail(
        "production.orientations-empty",
        "'orientations' needs at least one entry; omit it for the single identity orientation",
      );
    for (const [index, o] of declared.entries()) {
      if (orientations.some((p) => p.name === o.name)) {
        fail(
          "production.orientation-duplicate",
          `orientation name '${o.name}' is used twice`,
          { member: o.name },
        );
        continue;
      }
      // Distinct names may select the same rotation: each is its own sample.
      const matrix = exactAxes(eulerMatrix(o.rotation));
      orientations.push({
        index,
        name: o.name,
        rotationDegrees: o.rotation,
        matrix,
        quaternion: canonicalQuat(matQuat(matrix)),
      });
    }

    if (!ok) return undefined;
    return {
      kind: "production",
      id: node.id,
      name,
      document,
      projection: "orthographic",
      elevation,
      viewSource,
      views,
      orientations,
      pixelsPerUnit: ppu,
      fps,
      depthRange: { min, max },
      ambient,
      lightingSpace: node.lightingSpace ?? "world",
      lights,
      channels: chans,
      depthCompatible: chans.includes("depth"),
      unlit: ambient === 1 && lights.length === 0,
    };
  });
}
