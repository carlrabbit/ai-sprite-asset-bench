// Host-independent orchestration of one production: the sampling schedule shared by visual and
// spatial outputs, the spatial and map outputs of an evaluated scene, and the manifest. The editor
// route and the host-free route differ only in how they obtain scenes and sprites.

import { mulVec, type Vec3 } from "../domain/math";
import type { ResolvedModel, ResolvedProduction } from "../domain/model";
import type { CameraBasis } from "../preview/camera";
import {
  encodePngBytes,
  type FramePlan,
  frameSchedule,
  jsonBytes,
  layerId,
  MANIFEST_CHAR_LIMIT,
  type Manifest,
  type ManifestEvent,
  type ManifestInstance,
  type ManifestSpatial,
  type ManifestSprite,
  type ManifestVisual,
  projectedPerDirection,
  tidy,
  tidyVec,
} from "../preview/production";
import { timeProblem } from "../realize/motion";
import type { RealizationPlan } from "../realize/plan";
import { type PackageWriter, ProductionError } from "./package";
import {
  maskRgba,
  RasterRangeError,
  rasterUnion,
  SPATIAL_RESOLUTION_METERS,
} from "./raster";
import {
  boundsOf,
  type Dictionary,
  dictionaryOf,
  type EvaluatedScene,
  groundShape,
  type MapSelection,
  placeRegions,
  type SolidCube,
  selectMaps,
  spriteAxes,
  spriteOutline,
  spriteShape,
  transformOf,
  turnFrame,
} from "./scene";

type Deflate = ((raw: Uint8Array) => Uint8Array) | undefined;

export interface ProductionLayer {
  readonly id: string;
  readonly instance: string;
  readonly partition: string;
  readonly name: string;
  readonly sublayer: string | null;
  readonly priority: number;
}

/** Authored partitions of every instance in plan order (instance, then the appearance's order). */
export function layersOf(plan: RealizationPlan): ProductionLayer[] {
  return plan.instances.flatMap((inst) =>
    inst.partitions.map((p) => ({
      id: layerId(inst.name, p.id),
      instance: inst.name,
      partition: p.id,
      name: p.layer,
      sublayer: p.sublayer,
      priority: p.priority,
    })),
  );
}

/**
 * The recolor dictionary of a target: its recolorable materials with package-local identities
 * 1.., in ascending material id order. Consumers choose tints by `materialId`.
 */
export function recolorMaterialsOf(
  plan: RealizationPlan,
): { readonly id: number; readonly materialId: string }[] {
  return plan.materials
    .filter((m) => m.recolorable)
    .map((m) => m.id)
    .sort()
    .map((materialId, i) => ({ id: i + 1, materialId }));
}

export function newInstances(
  model: ResolvedModel,
  plan: RealizationPlan,
): ManifestInstance[] {
  return plan.instances.map((inst) => {
    const asset = model.find("asset", inst.asset);
    const box = (
      b: { min: readonly number[]; max: readonly number[] } | null,
    ) =>
      b
        ? {
            min: tidyVec(b.min as [number, number, number]),
            max: tidyVec(b.max as [number, number, number]),
          }
        : null;
    const clip = plan.motion.clips.find((c) => c.instance === inst.name);
    const played = clip ? model.find("animation", clip.animation) : undefined;
    return {
      id: inst.name,
      assetId: inst.asset,
      rigId: inst.rig,
      appearanceId: inst.appearance,
      poseId: inst.pose,
      compatibilitySets: asset?.compatibility ?? [],
      clip: clip
        ? { animationId: clip.animation, startSeconds: clip.start }
        : null,
      sync: (played?.sync ?? []).map((m) => ({
        setId: m.set,
        role: m.role,
        startSeconds: m.startSeconds,
        durationSeconds: (played as NonNullable<typeof played>).duration,
        loop: (played as NonNullable<typeof played>).loop,
        position: m.position,
        rotationDegrees: m.rotationDegrees,
      })),
      bounds: box(asset?.bounds ?? null),
      footprint: box(asset?.footprint ?? null),
      samples: [],
    };
  });
}

// ---- schedule ---------------------------------------------------------------------------------------

export interface SampleStep {
  readonly time: number;
  /** Visual frame and spatial sample taken at this exact time. */
  readonly frame: number | null;
  readonly spatial: number | null;
}

export interface Schedule {
  /** null for a static target. */
  readonly duration: number | null;
  readonly loop: boolean;
  /** Visual frames; empty for a spatial-only profile. */
  readonly frames: readonly FramePlan[];
  readonly spatialTimes: readonly number[];
  /** Distinct times ascending: each is evaluated once. */
  readonly steps: readonly SampleStep[];
}

// The manifest lists every sample, so the manifest's size limit bounds the schedule. These are
// the smallest entries the format allows; a schedule over the limit with them can never be built.
const size = (entry: unknown): number => jsonBytes(entry) + 1;
const MIN_FRAME_CHARS = size({
  index: 0,
  timeSeconds: 0,
  durationSeconds: 0,
});
const MIN_TIME_CHARS = size({ index: 0, timeSeconds: 0 });
const MIN_SAMPLE_CHARS = size({
  timeIndex: 0,
  orientationIndex: 0,
  instances: [],
  components: [],
  regions: [],
});

/**
 * Refuse, arithmetically and before anything is enumerated, a schedule whose manifest cannot be
 * built. A lower bound: it never refuses a schedule that could fit (the running ManifestBudget
 * bounds the actual bytes).
 */
export function checkScheduleSize(
  frames: number,
  spatialTimes: number,
  orientations: number,
  limit = MANIFEST_CHAR_LIMIT,
): void {
  const least =
    frames * MIN_FRAME_CHARS +
    spatialTimes * (MIN_TIME_CHARS + orientations * MIN_SAMPLE_CHARS);
  if (least > limit)
    throw new ProductionError(
      "production.too-large",
      `${frames} frames and ${spatialTimes} spatial times in ${orientations} orientations need at least ${least} characters of manifest, more than the ${limit} one document can hold; lower the profile's fps, list fewer times or produce a shorter clip. Nothing was written`,
    );
}

/** Merge two ascending time lists; equal times become one step. */
function mergeSteps(
  frames: readonly FramePlan[],
  spatialTimes: readonly number[],
): SampleStep[] {
  const steps: SampleStep[] = [];
  let f = 0;
  let s = 0;
  while (f < frames.length || s < spatialTimes.length) {
    const a = frames[f]?.timeSeconds ?? Number.POSITIVE_INFINITY;
    const b = spatialTimes[s] ?? Number.POSITIVE_INFINITY;
    const time = Math.min(a, b);
    steps.push({
      time,
      frame: a === time ? (frames[f++] as FramePlan).index : null,
      spatial: b === time ? s++ : null,
    });
  }
  return steps;
}

export function scheduleOf(
  profile: ResolvedProduction,
  motion: RealizationPlan["motion"],
  limit = MANIFEST_CHAR_LIMIT,
): Schedule {
  const duration = motion.evaluated ? motion.duration : null;
  const loop = motion.mode === "clip" && Boolean(motion.clips[0]?.loop);
  const explicit = profile.spatial.times;
  // counts first: nothing is allocated for a schedule that cannot be listed
  const timed =
    !profile.visual && explicit
      ? null
      : (() => {
          if (profile.fps === null && duration !== null)
            throw new ProductionError(
              "production.fps-missing",
              "a timed target needs 'fps' or explicit 'spatial.times' in the profile. Nothing was written",
            );
          return frameSchedule(profile.fps ?? 1, duration, loop);
        })();
  const frameCount = profile.visual ? (timed?.count ?? 0) : 0;
  checkScheduleSize(
    frameCount,
    explicit?.length ?? timed?.count ?? 0,
    profile.orientations.length,
    limit,
  );
  const enumerated = timed
    ? Array.from({ length: timed.count }, (_, i) => timed.at(i))
    : [];
  const frames = profile.visual ? enumerated : [];
  let spatialTimes: readonly number[];
  if (explicit) {
    spatialTimes = explicit;
    for (const t of spatialTimes) {
      const problem = motion.domain
        ? timeProblem(motion.domain, t)
        : t === 0
          ? null
          : "a static target has only the time 0";
      if (problem)
        throw new ProductionError(
          "production.time-invalid",
          `spatial time ${t}: ${problem}. Nothing was written`,
        );
    }
  } else spatialTimes = enumerated.map((f) => f.timeSeconds);
  return {
    duration,
    loop,
    frames,
    spatialTimes,
    steps: mergeSteps(frames, spatialTimes),
  };
}

// ---- spatial outputs --------------------------------------------------------------------------------

const pad = (n: number): string => String(n).padStart(4, "0");

/** Collects the spatial and map outputs of evaluated scenes, writing map images as it goes. */
export class SpatialCollector {
  readonly dictionary: Dictionary;
  private readonly selections: readonly MapSelection[];
  private readonly samples: ManifestSpatial["samples"][number][] = [];
  private readonly ground: ManifestSpatial["maps"][number]["entries"][number][][];
  private readonly sprite: ManifestVisual["maps"][number]["entries"][number][][];
  private readonly projected: ManifestVisual["regions"][number][] = [];
  mapFiles = 0;

  /** Resolves the selections; an unknown reference throws before anything is written. */
  constructor(
    private readonly plan: RealizationPlan,
    private readonly profile: ResolvedProduction,
    private readonly deflate: Deflate,
    /** Accounts serialized manifest fragments; false once the manifest cannot be built. */
    private readonly account: (fragment: unknown) => boolean,
  ) {
    this.dictionary = dictionaryOf(plan);
    this.selections = selectMaps(profile.spatial.maps, this.dictionary);
    this.ground = this.selections.map(() => []);
    this.sprite = this.selections.map(() => []);
  }

  get hasMaps(): boolean {
    return this.selections.length > 0;
  }

  private check(fragment: unknown): void {
    if (!this.account(fragment))
      throw new ProductionError(
        "production.too-large",
        "the manifest would exceed what one JSON document can hold; use fewer samples, orientations or views",
      );
  }

  private image(
    writer: PackageWriter,
    path: string,
    map: string,
    shapes: Parameters<typeof rasterUnion>[0],
    /** Lattice units per meter. */
    scale: number,
  ) {
    let mask: ReturnType<typeof rasterUnion>;
    try {
      mask = rasterUnion(shapes, SPATIAL_RESOLUTION_METERS * scale);
    } catch (e) {
      if (e instanceof RasterRangeError)
        throw new ProductionError(
          "production.map-too-large",
          `map '${map}': ${e.message}; use a coarser cellSize or a smaller selection`,
        );
      throw e;
    }
    const empty = mask.cells === 0;
    if (!empty) {
      writer.write(
        path,
        encodePngBytes(mask.width, mask.height, maskRgba(mask), this.deflate),
      );
      this.mapFiles++;
    }
    return {
      offset: [mask.offset[0], mask.offset[1]] as const,
      width: mask.width,
      height: mask.height,
      cells: mask.cells,
      path: empty ? null : path,
    };
  }

  private selected(
    scene: EvaluatedScene,
    selection: MapSelection,
    regions: ReturnType<typeof placeRegions>,
  ): (readonly (readonly [number, number, number])[])[] {
    return [
      ...scene.cubes
        .filter((c) =>
          selection.components.has(
            this.dictionary.idOf(c.instance, c.component),
          ),
        )
        .map((c) => c.corners),
      ...regions
        .filter((r) => selection.regions.has(r.id))
        .map((r) => r.vertices),
    ];
  }

  /** Physical facts and metric maps of one spatial time, under every orientation. */
  physical(
    writer: PackageWriter,
    timeIndex: number,
    scene: EvaluatedScene,
  ): void {
    const placed = placeRegions(this.plan, scene);
    for (const o of this.profile.orientations) {
      const m = (p: Vec3): Vec3 => mulVec(o.matrix, p);
      const cubes: SolidCube[] = scene.cubes.map((c) => ({
        ...c,
        corners: c.corners.map((p) => m(p)),
      }));
      const regions = placed.map((r) => ({
        ...r,
        frame: turnFrame(o.matrix, r.frame),
        vertices: r.vertices.map((p) => m(p)),
      }));
      const points = new Map<number, [number, number, number][]>();
      const parent = new Map(
        this.dictionary.components.map((c) => [c.id, c.parentId]),
      );
      for (const c of cubes) {
        let id: number | null = this.dictionary.idOf(c.instance, c.component);
        const bounds = boundsOf(c.corners);
        if (!bounds) continue;
        // the subtree bounds of every ancestor include this cuboid's extremes
        while (id !== null) {
          let list = points.get(id);
          if (!list) {
            list = [];
            points.set(id, list);
          }
          list.push([...bounds.min], [...bounds.max]);
          id = parent.get(id) ?? null;
        }
      }
      const sample: ManifestSpatial["samples"][number] = {
        timeIndex,
        orientationIndex: o.index,
        instances: scene.instances.map((i) => ({
          instanceId: i.name,
          root: transformOf(turnFrame(o.matrix, i.root)),
          anchors: i.anchors.map((a) => ({
            name: a.name,
            ...transformOf(turnFrame(o.matrix, a.frame)),
          })),
        })),
        components: this.dictionary.components.map((c) => ({
          componentId: c.id,
          bounds: boundsOf(points.get(c.id) ?? []),
        })),
        regions: regions.map((r) => ({
          regionId: r.id,
          ...transformOf(r.frame),
          vertices: r.vertices.map(tidyVec),
          bounds: boundsOf(r.vertices),
        })),
      };
      this.check(sample);
      this.samples.push(sample);
      const view = { ...scene, cubes };
      this.selections.forEach((s, n) => {
        if (s.map.space !== "ground") return;
        const cell = s.map.cellSize as number;
        const entry = {
          timeIndex,
          orientationIndex: o.index,
          ...this.image(
            writer,
            `maps/ground-${pad(n)}-${pad(timeIndex)}-${pad(o.index)}.png`,
            s.map.name,
            this.selected(view, s, regions).map((v) => groundShape(v, cell)),
            1 / cell,
          ),
        };
        this.check(entry);
        this.ground[n]?.push(entry);
      });
    }
  }

  /** Projected regions and sprite-lattice maps of one visual frame. */
  visual(
    writer: PackageWriter,
    frameIndex: number,
    scene: EvaluatedScene,
    bases: readonly CameraBasis[],
  ): void {
    const placed = placeRegions(this.plan, scene);
    const ppu = this.profile.pixelsPerUnit;
    for (const o of this.profile.orientations) {
      const m = (p: Vec3): Vec3 => mulVec(o.matrix, p);
      const view = {
        ...scene,
        cubes: scene.cubes.map((c) => ({
          ...c,
          corners: c.corners.map((p) => m(p)),
        })),
      };
      const regions = placed.map((r) => ({
        ...r,
        frame: turnFrame(o.matrix, r.frame),
        vertices: r.vertices.map((p) => m(p)),
      }));
      bases.forEach((basis, directionIndex) => {
        const at = {
          frameIndex,
          orientationIndex: o.index,
          directionIndex,
        };
        if (regions.length > 0) {
          const entry = {
            ...at,
            regions: regions.map((r) => ({
              regionId: r.id,
              origin: projectedPerDirection(r.frame.t, [basis], ppu)[0] as [
                number,
                number,
              ],
              axes: spriteAxes(r.frame, basis, ppu),
              outline: spriteOutline(r.vertices, basis, ppu),
            })),
          };
          this.check(entry);
          this.projected.push(entry);
        }
        this.selections.forEach((s, n) => {
          if (s.map.space !== "sprite") return;
          const entry = {
            ...at,
            ...this.image(
              writer,
              `maps/sprite-${pad(n)}-${pad(frameIndex)}-${pad(o.index)}-${pad(directionIndex)}.png`,
              s.map.name,
              this.selected(view, s, regions).map((v) =>
                spriteShape(v, basis, ppu),
              ),
              ppu,
            ),
          };
          this.check(entry);
          this.sprite[n]?.push(entry);
        });
      });
    }
  }

  private selectionRecord(s: MapSelection) {
    return {
      name: s.map.name,
      componentIds: [...s.components].sort((a, b) => a - b),
      regionIds: [...s.regions].sort(),
    };
  }

  spatial(times: readonly number[]): ManifestSpatial {
    return {
      units: "meters",
      times: times.map((timeSeconds, index) => ({ index, timeSeconds })),
      samples: this.samples,
      maps: this.selections.flatMap((s, n) =>
        s.map.space === "ground"
          ? [
              {
                ...this.selectionRecord(s),
                cellSizeMeters: s.map.cellSize as number,
                axes: { column: "+x" as const, row: "+z" as const },
                entries: this.ground[n] ?? [],
              },
            ]
          : [],
      ),
    };
  }

  visualSection(): ManifestVisual {
    return {
      regions: this.projected,
      maps: this.selections.flatMap((s, n) =>
        s.map.space === "sprite"
          ? [{ ...this.selectionRecord(s), entries: this.sprite[n] ?? [] }]
          : [],
      ),
    };
  }
}

// ---- manifest ----------------------------------------------------------------------------------------

export function manifestOf(input: {
  readonly plan: RealizationPlan;
  readonly profile: ResolvedProduction;
  readonly schedule: Schedule;
  readonly sprites: readonly ManifestSprite[];
  readonly events: readonly ManifestEvent[];
  readonly instances: readonly ManifestInstance[];
  readonly collector: SpatialCollector;
  readonly schemaVersion: number;
}): Manifest {
  const { plan, profile: prod, schedule, collector } = input;
  return {
    schemaVersion: input.schemaVersion,
    sourceId: plan.target.id,
    target: {
      kind: plan.target.kind,
      poseId: plan.target.pose,
      animationId: plan.target.animation,
    },
    profileId: prod.id,
    profile: {
      projection: "orthographic",
      pixelsPerUnit: prod.pixelsPerUnit,
      elevationDegrees: prod.elevation,
      fps: prod.fps,
      depthMin: prod.depthRange.min,
      depthMax: prod.depthRange.max,
      ambient: prod.ambient,
      lightingSpace: prod.lightingSpace,
      lights: prod.lights.map((l) => ({
        direction: tidyVec(l.unitDirection),
        intensity: l.intensity,
      })),
      channels: prod.channels,
    },
    durationSeconds: schedule.duration,
    loop: schedule.loop,
    directions: prod.views.map((v) => ({
      index: v.index,
      name: v.name,
      azimuthDegrees: v.azimuth,
    })),
    orientations: prod.orientations.map((o) => ({
      index: o.index,
      name: o.name,
      rotationDegrees: o.rotationDegrees,
      orientation: o.quaternion.map(tidy) as [number, number, number, number],
    })),
    frames: schedule.frames,
    layers: layersOf(plan).map((l) => ({
      id: l.id,
      instanceId: l.instance,
      name: l.name,
      sublayer: l.sublayer,
      priority: l.priority,
    })),
    sprites: input.sprites,
    events: input.events,
    instances: input.instances,
    identity: prod.channels.includes("identity")
      ? { encoding: "rgb24", background: 0 }
      : null,
    recolor:
      prod.channels.includes("color") && recolorMaterialsOf(plan).length > 0
        ? {
            encoding: "rgb24",
            background: 0,
            materials: recolorMaterialsOf(plan),
          }
        : null,
    components: collector.dictionary.components,
    regions: collector.dictionary.regions,
    spatial: collector.spatial(schedule.spatialTimes),
    visual: collector.visualSection(),
  };
}
