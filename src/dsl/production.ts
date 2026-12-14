// Production profiles: normalization of views, directions, lighting and sampling settings.

import type { Ctx } from "./context";
import type { DiagnosticExtras, Span } from "./diagnostics";
import { normalize, type Vec3 } from "./math";
import type {
  LightingSpace,
  ResolvedLight,
  ResolvedProduction,
  ResolvedView,
} from "./model";
import type { ProductionFieldNode } from "./syntax";
import type { Found } from "./workspace";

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
const CANONICAL_AZIMUTH = new Map([...CANONICAL_VIEWS].map(([a, n]) => [n, a]));

export function resolveProduction(
  ctx: Ctx,
  found: Found<"production">,
): ResolvedProduction | undefined {
  return ctx.cached(found.id, () => {
    const node = found.node;
    let ok = true;
    const fail = (
      code: string,
      message: string,
      span: Span,
      extras: DiagnosticExtras = {},
    ): void => {
      ctx.error(code, message, span, { declaration: found.id, ...extras });
      ok = false;
    };
    const all = node.fields;
    const of = <K extends ProductionFieldNode["kind"]>(kind: K) =>
      all.filter(
        (f): f is Extract<ProductionFieldNode, { kind: K }> => f.kind === kind,
      );
    const one = <K extends ProductionFieldNode["kind"]>(
      kind: K,
      required: boolean,
    ) => {
      const list = of(kind);
      if (list.length > 1) {
        fail(
          "decl.duplicate-field",
          `'${kind}' may appear only once in a production`,
          (list[1] as { span: Span }).span,
          {
            related: [
              {
                message: `first '${kind}'`,
                span: (list[0] as { span: Span }).span,
              },
            ],
          },
        );
      }
      if (list.length === 0 && required)
        fail(
          "decl.missing-field",
          `production '${node.name.name}' requires '${kind}'`,
          node.name.span,
        );
      return list[0];
    };

    one("projection", true);
    const elevation = one("elevation", true);
    const ppu = one("pixels_per_unit", true);
    const fps = one("fps", true);
    const depth = one("depth_range", true);
    const ambient = one("ambient", false);
    const space = one("lighting_space", false);
    const channels = one("channels", true);
    const dirs = one("directions", false);
    const viewsField = one("views", false);

    if (
      elevation &&
      !(elevation.value.value >= -90 && elevation.value.value <= 90)
    ) {
      fail(
        "production.elevation",
        `elevation must be within [-90, 90] degrees (found ${elevation.value.value}); the poles are valid`,
        elevation.value.span,
        { expected: "-90..90", actual: String(elevation.value.value) },
      );
    }
    if (ppu && !(ppu.value.value > 0))
      fail(
        "production.pixels-per-unit",
        `pixels_per_unit must be positive (found ${ppu.value.value})`,
        ppu.value.span,
      );
    if (fps && !(fps.value.value > 0))
      fail(
        "production.fps",
        `fps must be positive (found ${fps.value.value})`,
        fps.value.span,
      );
    if (depth && !(depth.min.value < depth.max.value)) {
      fail(
        "production.depth-range",
        `depth_range needs min < max (found ${depth.min.value} ${depth.max.value})`,
        depth.span,
        { expected: "min < max" },
      );
    }
    if (ambient && ambient.value.value < 0)
      fail(
        "production.ambient",
        `ambient must be nonnegative (found ${ambient.value.value})`,
        ambient.value.span,
      );

    const lights: ResolvedLight[] = [];
    for (const l of of("light")) {
      const d: Vec3 = [
        l.direction[0].value,
        l.direction[1].value,
        l.direction[2].value,
      ];
      if (d[0] === 0 && d[1] === 0 && d[2] === 0) {
        fail(
          "production.light-direction",
          "a light direction must be a nonzero vector",
          l.span,
        );
        continue;
      }
      if (l.intensity.value < 0) {
        fail(
          "production.light-intensity",
          `light intensity must be nonnegative (found ${l.intensity.value})`,
          l.intensity.span,
        );
        continue;
      }
      lights.push({
        direction: d,
        unitDirection: normalize(d),
        intensity: l.intensity.value,
      });
    }

    const chans: ("color" | "depth")[] = [];
    for (const c of channels?.channels ?? []) {
      if (chans.includes(c.name))
        fail(
          "production.channels",
          `channel '${c.name}' is listed twice`,
          c.span,
        );
      else chans.push(c.name);
    }
    if (channels && !chans.includes("color"))
      fail(
        "production.channels",
        "channels must include 'color' (color is required; add 'depth' for layered depth-compatible output)",
        channels.span,
        { expected: "color [depth]", actual: chans.join(" ") || "(none)" },
      );

    // views: exactly one of directions / views
    const views: ResolvedView[] = [];
    let viewSource: "directions" | "views" = "directions";
    if (dirs && viewsField) {
      fail(
        "production.views-conflict",
        "use exactly one of 'directions' or 'views', not both",
        viewsField.span,
        { related: [{ message: "'directions' line", span: dirs.span }] },
      );
    } else if (!dirs && !viewsField) {
      fail(
        "production.views-missing",
        `production '${node.name.name}' needs exactly one of 'directions N' or a 'views' block`,
        node.name.span,
      );
    } else if (dirs) {
      const n = dirs.value.value;
      if (!(n >= 1))
        fail(
          "production.directions",
          `directions must be a positive integer (found ${n})`,
          dirs.value.span,
        );
      else {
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
      }
    } else if (viewsField) {
      viewSource = "views";
      const names = new Map<string, Span>();
      const azimuths = new Map<number, Span>();
      let i = 0;
      for (const v of viewsField.views) {
        const az = v.azimuth.value;
        let good = true;
        if (names.has(v.name.name)) {
          fail(
            "production.view-duplicate",
            `view name '${v.name.name}' is used twice`,
            v.name.span,
            {
              related: [
                { message: "first use", span: names.get(v.name.name) ?? null },
              ],
            },
          );
          good = false;
        }
        if (azimuths.has(az)) {
          fail(
            "production.view-duplicate",
            `azimuth ${az} is used by two views`,
            v.azimuth.span,
            {
              related: [
                { message: "first use", span: azimuths.get(az) ?? null },
              ],
            },
          );
          good = false;
        }
        if (!(az >= 0 && az < 360)) {
          fail(
            "production.view-azimuth",
            `azimuth must be in [0, 360) and is never wrapped (found ${az})`,
            v.azimuth.span,
            { expected: "0 <= azimuth < 360", actual: String(az) },
          );
          good = false;
        }
        const canon = CANONICAL_AZIMUTH.get(v.name.name);
        if (canon !== undefined && az !== canon && good) {
          fail(
            "production.view-name",
            `view '${v.name.name}' is canonical for azimuth ${canon}, not ${az}; use a custom name for other angles`,
            v.span,
            {
              expected: `${v.name.name} ${canon}`,
              actual: `${v.name.name} ${az}`,
            },
          );
          good = false;
        }
        names.set(v.name.name, v.name.span);
        azimuths.set(az, v.azimuth.span);
        if (good)
          views.push({
            index: i,
            name: v.name.name,
            azimuth: az,
            canonical: canon !== undefined,
          });
        i++;
      }
    }

    if (!ok || !elevation || !ppu || !fps || !depth || !channels)
      return undefined;
    const amb = ambient?.value.value ?? 1;
    return {
      kind: "production",
      id: found.id,
      name: node.name.name,
      document: found.doc,
      span: node.name.span,
      projection: "orthographic",
      elevation: elevation.value.value,
      viewSource,
      views,
      pixelsPerUnit: ppu.value.value,
      fps: fps.value.value,
      depthRange: { min: depth.min.value, max: depth.max.value },
      ambient: amb,
      lightingSpace: (space?.value ?? "world") as LightingSpace,
      lights,
      channels: chans,
      depthCompatible: chans.includes("depth"),
      unlit: amb === 1 && lights.length === 0,
    };
  });
}
