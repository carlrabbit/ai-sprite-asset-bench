// Sprite production inside the editor: independent per-partition color/depth capture of the owned
// native project, individual lossless PNG files and the manifest, published directly through the
// plugin-scoped native filesystem. Pure scheduling/encoding/manifest shape lives in
// ../preview/production; the lane, project selection and state restoration live in ./operations.
//
// Everything here is synchronous (scoped fs sync variants): no await can interleave another
// selected-project mutation with a capture section, and failure cleanup is straightforward.

import type { ResolvedModel, ResolvedProduction } from "../domain";
import { type Mat3, mulVec } from "../domain/math";
import { type CameraBasis, cameraBasis } from "../preview/camera";
import { orientTransform } from "../preview/orientation";
import {
  depthSpan,
  encodePngBytes,
  type FramePlan,
  layerId,
  MANIFEST_FILE,
  type ManifestInstance,
  type ManifestInstanceSample,
  type ManifestSprite,
  type PathWidths,
  projectedPerDirection,
  spritePath,
  tidy,
  tidyVec,
} from "../preview/production";
import { layoutInstance } from "../realize/layout";
import type { RealizationPlan } from "../realize/plan";
import type { SampledInstance } from "./motion";
import {
  gatherScene,
  lightingOf,
  PreviewError,
  renderView,
  type SceneCube,
} from "./preview";
import type { Owned } from "./realizer";

export class ProductionError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly extra: {
      readonly incomplete?: string;
      readonly leftover?: readonly string[];
    } = {},
  ) {
    super(message);
    this.name = "ProductionError";
  }
}

// ---- filesystem ---------------------------------------------------------------------------------------

interface ScopedFs {
  mkdirSync(path: string, options?: { recursive?: boolean }): unknown;
  writeFileSync(
    path: string,
    data: Uint8Array | string,
    options?: { flag?: string },
  ): void;
  renameSync(from: string, to: string): void;
  unlinkSync(path: string): void;
  rmdirSync(path: string): void;
  statSync(path: string): { isDirectory(): boolean };
}
interface PathApi {
  isAbsolute(p: string): boolean;
  resolve(...p: string[]): string;
  dirname(p: string): string;
  basename(p: string): string;
  join(...p: string[]): string;
}
type RequireNative = (
  name: string,
  options?: {
    scope?: string;
    message?: string;
    optional?: boolean;
    show_permission_dialog?: boolean;
  },
) => unknown;

// Plugin-scoped by the host's plugin loader (not a global), like the bridge's net access.
declare const requireNativeModule: RequireNative | undefined;
const nativeRequire = (): RequireNative | undefined =>
  typeof requireNativeModule === "function" ? requireNativeModule : undefined;

const code = (e: unknown): string | undefined =>
  typeof e === "object" && e !== null
    ? (e as { code?: string }).code
    : undefined;
const why = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

/** Setup instructions returned with every refusal of the filesystem permission. */
export const PERMISSION_HELP =
  "Production writes only inside a folder the plugin was allowed to use. In the editor choose File > 'Allow sprite production output folder...' and pick the PARENT folder of the package (answer 'Always allow for this plugin' to keep it); afterwards call production again. Nothing was written";

/** Ask for (interactively) or check the plugin's file permission for one folder. */
export function requestOutputAccess(
  folder: string,
  interactive: boolean,
): { granted: boolean; folder: string; reason?: string } {
  const req = nativeRequire();
  if (!req)
    return {
      granted: false,
      folder,
      reason:
        "this runtime does not provide the plugin-scoped requireNativeModule (Blockbench Desktop 5.2.x)",
    };
  const path = req("path") as PathApi;
  const scope = path.resolve(folder);
  try {
    const fs = req("fs", {
      scope,
      optional: true,
      show_permission_dialog: interactive,
      message: `AI Sprite Asset Bench writes sprite packages (PNG files and a manifest) as new sub-folders of "${scope}". It never replaces or deletes existing files.`,
    });
    return fs
      ? { granted: true, folder: scope }
      : { granted: false, folder: scope, reason: "permission not granted" };
  } catch (e) {
    return { granted: false, folder: scope, reason: why(e) };
  }
}

/** A prepared, not yet created package destination. */
export interface Destination {
  readonly dir: string;
  readonly parent: string;
  readonly fs: ScopedFs;
  readonly path: PathApi;
}

/**
 * Validate the caller-selected package directory and acquire the scoped filesystem for its parent.
 * Nothing is created: the destination must be a new name under an existing parent.
 */
export function prepareDestination(
  outputDir: string,
  interactive: boolean,
): Destination {
  const req = nativeRequire();
  if (!req)
    throw new ProductionError(
      "production.no-native-require",
      "this runtime does not provide the plugin-scoped requireNativeModule (needs Blockbench Desktop 5.2.x loading the plugin as a desktop plugin); nothing was written",
    );
  const path = req("path") as PathApi;
  if (typeof outputDir !== "string" || !path.isAbsolute(outputDir))
    throw new ProductionError(
      "production.bad-output",
      `outputDir must be an absolute path to a NEW package directory (got '${String(outputDir)}'); nothing was written`,
    );
  const dir = path.resolve(outputDir);
  const parent = path.dirname(dir);
  const name = path.basename(dir);
  if (name === "" || name === "." || name === ".." || parent === dir)
    throw new ProductionError(
      "production.bad-output",
      `outputDir '${outputDir}' does not name a new directory under an existing parent folder; nothing was written`,
    );
  let fs: ScopedFs | undefined;
  try {
    // One request: interactive callers (an explicit editor action) may be asked; the bridge never.
    fs = req("fs", {
      scope: path.resolve(parent),
      optional: true,
      show_permission_dialog: interactive,
      message: `AI Sprite Asset Bench writes a sprite package as a new sub-folder of "${path.resolve(parent)}" (PNG files and a manifest; nothing existing is replaced or deleted).`,
    }) as ScopedFs | undefined;
  } catch (e) {
    throw new ProductionError(
      "production.permission-denied",
      `the filesystem module is not available to this plugin: ${why(e)}. ${PERMISSION_HELP}`,
    );
  }
  if (!fs)
    throw new ProductionError(
      "production.permission-denied",
      `the plugin has no permission to write in '${parent}'. ${PERMISSION_HELP}`,
    );
  try {
    if (!fs.statSync(parent).isDirectory()) throw new Error("not a directory");
  } catch (e) {
    throw new ProductionError(
      "production.parent-missing",
      `the parent folder '${parent}' of the package does not exist or is not a directory (${why(e)}); create it first. Nothing was written`,
    );
  }
  try {
    fs.statSync(dir);
    throw new ProductionError(
      "production.output-exists",
      `'${dir}' already exists; production never replaces or merges into an existing path. Choose a new directory name. Nothing was written`,
    );
  } catch (e) {
    if (e instanceof ProductionError) throw e;
    if (code(e) !== "ENOENT")
      throw new ProductionError(
        "production.output-unavailable",
        `cannot establish whether '${dir}' exists (${why(e)}); nothing was written`,
      );
  }
  return { dir, parent, fs, path };
}

/**
 * Exclusive creation and publication of one package. Every file and directory this instance
 * created is remembered; `abort` removes exactly those (files first, then empty directories,
 * never recursively) and reports anything it could not remove.
 */
export class PackageWriter {
  private readonly files: string[] = [];
  private readonly dirs: string[] = [];
  bytes = 0;

  constructor(private readonly dest: Destination) {}

  private abs(rel: string): string {
    return this.dest.path.join(this.dest.dir, ...rel.split("/"));
  }

  begin(subdirs: readonly string[]): void {
    const { fs, dir } = this.dest;
    try {
      // Not recursive: an existing path is an error, never merged into.
      fs.mkdirSync(dir);
    } catch (e) {
      throw new ProductionError(
        code(e) === "EEXIST"
          ? "production.output-exists"
          : "production.write-failed",
        `could not create the package directory '${dir}': ${why(e)}. Nothing was written`,
      );
    }
    this.dirs.push(dir);
    for (const d of subdirs) {
      const p = this.abs(d);
      fs.mkdirSync(p);
      this.dirs.push(p);
    }
  }

  /**
   * Exclusive create + write. If the write fails after the file came into being (partial content),
   * the file is this call's own: it is remembered so `abort` removes it or reports it as left over.
   * EEXIST means the file was someone else's and is never tracked.
   */
  private create(p: string, data: Uint8Array | string): void {
    try {
      this.dest.fs.writeFileSync(p, data, { flag: "wx" });
    } catch (e) {
      if (code(e) !== "EEXIST" && this.exists(p)) this.files.push(p);
      throw e;
    }
    this.files.push(p);
  }

  private exists(p: string): boolean {
    try {
      this.dest.fs.statSync(p);
      return true;
    } catch {
      return false;
    }
  }

  write(rel: string, bytes: Uint8Array): void {
    this.create(this.abs(rel), bytes);
    this.bytes += bytes.length;
  }

  /** Manifest last: written to a temporary name, then renamed (a reader never sees a partial one). */
  publish(json: string): string {
    const { fs } = this.dest;
    const final = this.abs(MANIFEST_FILE);
    const tmp = `${final}.partial`;
    this.create(tmp, json);
    fs.renameSync(tmp, final);
    this.files[this.files.length - 1] = final;
    this.bytes += json.length;
    return final;
  }

  /** Remove what this invocation created. Returns what could not be removed (never conceals). */
  abort(): { removed: number; leftover: string[] } {
    const { fs } = this.dest;
    const leftover: string[] = [];
    let removed = 0;
    for (const f of this.files.splice(0).reverse()) {
      try {
        fs.unlinkSync(f);
        removed++;
      } catch (e) {
        if (code(e) !== "ENOENT") leftover.push(`${f} (${why(e)})`);
      }
    }
    for (const d of this.dirs.splice(0).reverse()) {
      try {
        fs.rmdirSync(d);
        removed++;
      } catch (e) {
        if (code(e) !== "ENOENT") leftover.push(`${d} (${why(e)})`);
      }
    }
    return { removed, leftover };
  }

  get created(): { files: number; dirs: number } {
    return { files: this.files.length, dirs: this.dirs.length };
  }
}

let zlibDeflate: ((raw: Uint8Array) => Uint8Array) | null | undefined;
/** The host's zlib (a safe, permission-free module) for compact PNGs; stored blocks if unavailable. */
export function deflater(): ((raw: Uint8Array) => Uint8Array) | undefined {
  if (zlibDeflate === undefined) {
    zlibDeflate = null;
    try {
      const z = nativeRequire()?.("zlib") as
        | { deflateSync(b: Uint8Array): Uint8Array }
        | undefined;
      if (z) zlibDeflate = (raw) => new Uint8Array(z.deflateSync(raw));
    } catch {}
  }
  return zlibDeflate ?? undefined;
}

// ---- layers --------------------------------------------------------------------------------------------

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

// ---- capture -----------------------------------------------------------------------------------------

export interface CaptureContext {
  readonly owned: Owned;
  readonly profile: ResolvedProduction;
  readonly layers: readonly ProductionLayer[];
  readonly bases: readonly CameraBasis[];
  readonly widths: PathWidths;
  readonly writer: PackageWriter;
  /** Raw-memory budget for ONE sprite's simultaneous buffers, PNG encoding included (written as captured). */
  readonly maxImageBytes: number;
}

export const basesOf = (profile: ResolvedProduction): CameraBasis[] =>
  profile.views.map((v) => cameraBasis(v.azimuth, profile.elevation));

/** The meshes the plan promises exist; a missing one is a failure, an empty partition is not. */
function checkMeshes(owned: Owned, scene: readonly SceneCube[]): void {
  const have = new Map<string, number>();
  for (const c of scene) have.set(c.instance, (have.get(c.instance) ?? 0) + 1);
  for (const inst of owned.plan.instances) {
    const want = layoutInstance(inst).cubes.length;
    const got = have.get(inst.name) ?? 0;
    if (got !== want)
      throw new ProductionError(
        "production.missing-geometry",
        `instance '${inst.name}' should have ${want} native cuboids but ${got} could be read; the generated project was modified or is incomplete (realize it again with replace)`,
      );
  }
}

/**
 * Capture every partition of the current native state in every orientation and view: one color PNG
 * and, when the profile requests depth, one depth PNG per nonempty sprite, written as soon as it
 * exists. The native state is evaluated and gathered once; orientations only rotate copies.
 * Returns the frame's sprite entries in layer order within each direction of each orientation.
 */
export function captureFrame(
  c: CaptureContext,
  frame: FramePlan,
): ManifestSprite[] {
  const { profile } = c;
  const scene = gatherScene(c.owned);
  checkMeshes(c.owned, scene);
  const groups = new Map<string, SceneCube[]>();
  for (const cube of scene) {
    const k = layerId(cube.instance, cube.partition);
    const list = groups.get(k);
    if (list) list.push(cube);
    else groups.set(k, [cube]);
  }
  const lighting = lightingOf(profile);
  const depth = profile.depthCompatible
    ? { min: profile.depthRange.min, max: profile.depthRange.max }
    : undefined;
  const sprites: ManifestSprite[] = [];
  const samples = profile.orientations.flatMap((orientation) =>
    profile.views.map((view, dirIndex) => ({ orientation, view, dirIndex })),
  );
  samples.forEach(({ orientation, view, dirIndex }) => {
    const turn = orientation.index;
    c.layers.forEach((layer, layerIndex) => {
      const empty = (): ManifestSprite => ({
        layerId: layer.id,
        frameIndex: frame.index,
        orientationIndex: turn,
        directionIndex: dirIndex,
        colorPath: null,
        depthPath: null,
        width: 0,
        height: 0,
        offset: [0, 0],
      });
      const cubes = groups.get(layer.id);
      if (!cubes || cubes.length === 0) {
        sprites.push(empty());
        return;
      }
      let r: ReturnType<typeof renderView>;
      try {
        r = renderView(
          c.owned,
          cubes,
          { azimuth: view.azimuth, elevation: profile.elevation },
          profile.pixelsPerUnit,
          lighting,
          0,
          c.maxImageBytes,
          depth,
          orientation.matrix,
        );
      } catch (e) {
        if (e instanceof PreviewError)
          throw new ProductionError(
            e.code.replace("preview.", "production."),
            `${layer.id} frame ${frame.index} orientation '${orientation.name}' view '${view.name}': ${e.message}`,
          );
        throw e;
      }
      if (r.covered === 0) {
        sprites.push(empty());
        return;
      }
      if (depth) {
        if ((r.depthOutOfRange ?? 0) > 0) {
          const span = depthSpan(
            cubes.flatMap((q) =>
              q.corners.map((p) => mulVec(orientation.matrix, p)),
            ),
            [0, 0, 0],
            c.bases[dirIndex] as CameraBasis,
          );
          throw new ProductionError(
            "production.depth-out-of-range",
            `${layer.id} at frame ${frame.index} (t=${frame.timeSeconds}) orientation '${orientation.name}' view '${view.name}': ${r.depthOutOfRange} covered pixel(s) have a nearest visible depth outside the profile's depth_range [${depth.min}, ${depth.max}]${span ? `; this partition spans depths ${tidy(span.min)}..${tidy(span.max)} along that view` : ""}. Widen depth_range in the production profile (no value is clamped or normalized)`,
          );
        }
        if (r.depthCovered !== r.covered)
          throw new ProductionError(
            "production.coverage-mismatch",
            `${layer.id} frame ${frame.index} orientation '${orientation.name}' view '${view.name}': color covers ${r.covered} pixels but depth ${r.depthCovered}; refusing an inconsistent sprite`,
          );
      }
      const colorPath = spritePath(
        "color",
        frame.index,
        turn,
        dirIndex,
        layerIndex,
        c.widths,
      );
      c.writer.write(
        colorPath,
        encodePngBytes(r.width, r.height, r.rgba, deflater()),
      );
      let depthPath: string | null = null;
      if (depth && r.depthRgba) {
        depthPath = spritePath(
          "depth",
          frame.index,
          turn,
          dirIndex,
          layerIndex,
          c.widths,
        );
        c.writer.write(
          depthPath,
          encodePngBytes(r.width, r.height, r.depthRgba, deflater()),
        );
      }
      sprites.push({
        layerId: layer.id,
        frameIndex: frame.index,
        orientationIndex: turn,
        directionIndex: dirIndex,
        colorPath,
        depthPath,
        width: r.width,
        height: r.height,
        offset: [r.offset[0], r.offset[1]],
      });
    });
  });
  return sprites;
}

// ---- instance metadata ------------------------------------------------------------------------------------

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
    return {
      id: inst.name,
      assetId: inst.asset,
      rigId: inst.rig,
      appearanceId: inst.appearance,
      poseId: inst.pose,
      bounds: box(asset?.bounds ?? null),
      footprint: box(asset?.footprint ?? null),
      samples: [],
    };
  });
}

/** Append one frame's root/anchor transforms (read from the native frames) and their projections. */
export function addSamples(
  instances: readonly ManifestInstance[],
  sampled: readonly SampledInstance[],
  frameIndex: number,
  bases: readonly CameraBasis[],
  pixelsPerUnit: number,
  orientations: readonly {
    readonly index: number;
    readonly matrix: Mat3;
    readonly quaternion: readonly [number, number, number, number];
  }[],
): void {
  for (const s of sampled) {
    const target = instances.find((i) => i.id === s.name);
    if (!target) continue;
    const proj = (p: readonly [number, number, number]) =>
      projectedPerDirection(p, bases, pixelsPerUnit);
    const q = (r: readonly number[]) =>
      r.map(tidy) as [number, number, number, number];
    for (const o of orientations) {
      const root = orientTransform(o, s.root.position, s.root.rotation);
      const sample: ManifestInstanceSample = {
        frameIndex,
        orientationIndex: o.index,
        root: {
          position: tidyVec(root.position),
          orientation: q(root.rotation),
          projected: proj(root.position),
        },
        anchors: s.anchors.map((a) => {
          const at = orientTransform(o, a.position, a.rotation);
          return {
            name: a.name,
            position: tidyVec(at.position),
            orientation: q(at.rotation),
            projected: proj(at.position),
          };
        }),
      };
      (target.samples as ManifestInstanceSample[]).push(sample);
    }
  }
}
