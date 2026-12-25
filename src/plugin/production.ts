// Sprite production inside the editor: independent per-partition color/depth capture of the owned
// native project, individual lossless PNG files and the manifest, published directly through the
// plugin-scoped native filesystem. Pure scheduling/encoding/manifest shape lives in
// ../preview/production; the lane, project selection and state restoration live in ./operations.
//
// Everything here is synchronous (scoped fs sync variants): no await can interleave another
// selected-project mutation with a capture section, and failure cleanup is straightforward.

import type { ResolvedProduction } from "../domain";
import { type Mat3, mulVec } from "../domain/math";
import { type CameraBasis, cameraBasis } from "../preview/camera";
import { orientTransform } from "../preview/orientation";
import {
  depthSpan,
  encodePngBytes,
  type FramePlan,
  layerId,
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
import {
  checkDestination,
  type Destination,
  type PackageWriter,
  type PathApi,
  ProductionError,
  type ScopedFs,
  why,
} from "../spatial/package";
import type { ProductionLayer } from "../spatial/produce";
import type { Dictionary, EvaluatedScene } from "../spatial/scene";
import type { SampledInstance } from "./motion";
import type { NativeLocator } from "./native";
import {
  gatherScene,
  lightingOf,
  PreviewError,
  renderView,
  type SceneCube,
} from "./preview";
import type { Owned } from "./realizer";
import { worldFrame } from "./solve";

export {
  type Destination,
  PackageWriter,
  ProductionError,
} from "../spatial/package";
export {
  layersOf,
  newInstances,
  type ProductionLayer,
} from "../spatial/produce";

type RequireNative = (
  name: string,
  options?: {
    scope?: string;
    message?: string;
    optional?: boolean;
    show_permission_dialog?: boolean;
  },
) => unknown;

// Plugin-scoped by the host's plugin loader (not a global).
declare const requireNativeModule: RequireNative | undefined;
const nativeRequire = (): RequireNative | undefined =>
  typeof requireNativeModule === "function" ? requireNativeModule : undefined;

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
    // One request: interactive callers (an explicit editor action) may be asked; the CLI never.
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
  return checkDestination({ dir, parent, fs, path });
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
  /** Component identities, when the profile requests the identity channel. */
  readonly dictionary: Dictionary | null;
  /** Recolor identity per recolorable material id; empty when the target has none. */
  readonly recolor: ReadonlyMap<string, number>;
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
        identityPath: null,
        recolorPath: null,
        width: 0,
        height: 0,
        offset: [0, 0],
      });
      const cubes = groups.get(layer.id);
      if (!cubes || cubes.length === 0) {
        sprites.push(empty());
        return;
      }
      // a partition without recolorable material gets no raster: nothing in it is tintable
      const tintable = cubes.some((q) => c.recolor.has(q.material));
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
          c.dictionary
            ? (cube) =>
                (c.dictionary as Dictionary).idOf(cube.instance, cube.component)
            : undefined,
          tintable ? (cube) => c.recolor.get(cube.material) ?? 0 : undefined,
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
      let identityPath: string | null = null;
      if (c.dictionary && r.identityRgba) {
        // one lattice and one winner: identity covers exactly the pixels color covers
        for (let i = 3; i < r.rgba.length; i += 4)
          if ((r.rgba[i] !== 0) !== (r.identityRgba[i] !== 0))
            throw new ProductionError(
              "production.coverage-mismatch",
              `${layer.id} frame ${frame.index} orientation '${orientation.name}' view '${view.name}': identity and color coverage differ; refusing an inconsistent sprite`,
            );
        identityPath = spritePath(
          "identity",
          frame.index,
          turn,
          dirIndex,
          layerIndex,
          c.widths,
        );
        c.writer.write(
          identityPath,
          encodePngBytes(r.width, r.height, r.identityRgba, deflater()),
        );
      }
      let recolorPath: string | null = null;
      if (r.recolorRgba) {
        for (let i = 3; i < r.rgba.length; i += 4)
          if ((r.rgba[i] !== 0) !== (r.recolorRgba[i] !== 0))
            throw new ProductionError(
              "production.coverage-mismatch",
              `${layer.id} frame ${frame.index} orientation '${orientation.name}' view '${view.name}': recolor and color coverage differ; refusing an inconsistent sprite`,
            );
        recolorPath = spritePath(
          "recolor",
          frame.index,
          turn,
          dirIndex,
          layerIndex,
          c.widths,
        );
        c.writer.write(
          recolorPath,
          encodePngBytes(r.width, r.height, r.recolorRgba, deflater()),
        );
      }
      sprites.push({
        layerId: layer.id,
        frameIndex: frame.index,
        orientationIndex: turn,
        directionIndex: dirIndex,
        colorPath,
        depthPath,
        identityPath,
        recolorPath,
        width: r.width,
        height: r.height,
        offset: [r.offset[0], r.offset[1]],
      });
    });
  });
  return sprites;
}

// ---- evaluated physical scene ---------------------------------------------------------------------

/** Cuboids, roots, anchors and bone frames of the current native state, in meters. */
export function nativeScene(owned: Owned): EvaluatedScene {
  const cubes = gatherScene(owned);
  checkMeshes(owned, cubes);
  return {
    cubes: cubes.map((q) => ({
      instance: q.instance,
      component: q.component,
      corners: q.exactCorners,
    })),
    instances: owned.plan.instances.map((inst) => {
      const nat = owned.instances.get(inst.name);
      if (!nat)
        throw new ProductionError(
          "production.missing-geometry",
          `instance '${inst.name}' is not part of this project`,
        );
      const bones = new Map(
        [...nat.bones].map(([name, group]) => [name, worldFrame(group.mesh)]),
      );
      const root = inst.bones.find((b) => b.parent === null);
      return {
        name: inst.name,
        root: (root && bones.get(root.name)) || inst.placementFrame,
        anchors: inst.anchors.map((a) => ({
          name: a.name,
          frame: worldFrame((nat.anchors.get(a.name) as NativeLocator).mesh),
        })),
        bones,
      };
    }),
  };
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
