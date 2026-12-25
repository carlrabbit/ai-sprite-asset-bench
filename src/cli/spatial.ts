// Host-free spatial production: a spatial-only profile of a static target without IK needs no
// native evaluation, so the package is computed from the plan and written by the CLI itself, with
// the same schedule, rasterization, manifest and exclusive manifest-last publication as the editor
// route. Anything that cannot be established here is left to the editor route, which reports it.

import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { deflateSync } from "node:zlib";
import {
  compileBundle,
  type ResolvedModel,
  type ResolvedProduction,
} from "../domain";
import {
  MANIFEST_SCHEMA_VERSION,
  ManifestBudget,
  ProductionRangeError,
} from "../preview/production";
import {
  planRealization,
  type RealizationPlan,
  resolveDeclarationId,
} from "../realize/plan";
import {
  checkDestination,
  PackageWriter,
  ProductionError,
} from "../spatial/package";
import {
  layersOf,
  manifestOf,
  newInstances,
  SpatialCollector,
  scheduleOf,
} from "../spatial/produce";
import { needsNativeEvaluation, staticScene } from "../spatial/static";
import { OperationError } from "./channel";

export interface HostFreeProduction {
  readonly model: ResolvedModel;
  readonly plan: RealizationPlan;
  readonly profile: ResolvedProduction;
}

/** The production of a realize request if it needs no editor, else null. */
export function hostFreeProduction(
  realize: {
    readonly bundle: Parameters<typeof compileBundle>[0];
    readonly target: Parameters<typeof planRealization>[1];
  },
  profile: string,
  options: NonNullable<Parameters<typeof planRealization>[2]>,
): HostFreeProduction | null {
  // cheap first: compiling and planning are only worth it if some profile has no views at all
  const spatialOnly = (
    realize.bundle as { declarations?: readonly Record<string, unknown>[] }
  ).declarations?.some(
    (d) => d.kind === "production" && !d.views && d.directions === undefined,
  );
  if (!spatialOnly) return null;
  const compiled = compileBundle(realize.bundle);
  if (!compiled.ok) return null;
  const id = resolveDeclarationId(compiled.model, "production", profile);
  if (!id.ok) return null;
  const prod = compiled.model.find("production", id.id);
  if (!prod || prod.visual) return null;
  const planned = planRealization(compiled.model, realize.target, options);
  if (!planned.ok) return null;
  const { plan } = planned;
  if (needsNativeEvaluation(plan)) return null;
  // a moving composition is never produced as a structure-only inspection
  if (plan.motion.clips.length > 0 || plan.motion.constraints.length > 0)
    return null;
  return { model: compiled.model, plan, profile: prod };
}

const turn = (): Promise<void> => new Promise((done) => setImmediate(done));

/** Write the package; a failure or cancellation removes what this call created. */
export async function produceHostFree(
  { model, plan, profile }: HostFreeProduction,
  outputDir: string,
  signal: AbortSignal,
): Promise<Record<string, unknown>> {
  const t0 = performance.now();
  let writer: PackageWriter | undefined;
  try {
    const schedule = scheduleOf(profile, plan.motion);
    const budget = new ManifestBudget();
    const collector = new SpatialCollector(
      plan,
      profile,
      (raw) => new Uint8Array(deflateSync(raw)),
      (fragment) => budget.add(fragment),
    );
    const instances = newInstances(model, plan);
    budget.add(instances);
    const dir = path.resolve(outputDir);
    writer = new PackageWriter(
      checkDestination({ dir, parent: path.dirname(dir), fs, path }),
    );
    const scene = staticScene(plan);
    signal.throwIfAborted();
    writer.begin(collector.hasMaps ? ["maps"] : []);
    for (const step of schedule.steps) {
      await turn();
      signal.throwIfAborted();
      if (step.spatial !== null)
        collector.physical(writer, step.spatial, scene);
    }
    const manifest = manifestOf({
      plan,
      profile,
      schedule,
      sprites: [],
      events: [],
      instances,
      collector,
      schemaVersion: MANIFEST_SCHEMA_VERSION,
    });
    const manifestPath = writer.publish(`${JSON.stringify(manifest)}\n`);
    return {
      production: {
        key: `cli:${randomUUID()}`,
        outputDir,
        manifestPath,
        schemaVersion: MANIFEST_SCHEMA_VERSION,
        sourceId: manifest.sourceId,
        profileId: profile.id,
        target: manifest.target,
        durationSeconds: schedule.duration,
        loop: schedule.loop,
        channels: profile.channels,
        counts: {
          frames: 0,
          orientations: profile.orientations.length,
          directions: 0,
          layers: layersOf(plan).length,
          instances: instances.length,
          sprites: 0,
          emptySprites: 0,
          colorFiles: 0,
          depthFiles: 0,
          identityFiles: 0,
          recolorFiles: 0,
          mapFiles: collector.mapFiles,
          spatialSamples:
            schedule.spatialTimes.length * profile.orientations.length,
          components: collector.dictionary.components.length,
          events: 0,
          bytesWritten: writer.bytes,
        },
        elapsedMs: Math.round(performance.now() - t0),
        nativeHost: false,
      },
      ...(plan.warnings.length ? { warnings: plan.warnings } : {}),
    };
  } catch (e) {
    const leftover = writer?.abort().leftover ?? [];
    const incomplete = leftover.length ? { incompleteOutput: leftover } : {};
    const message = `${e instanceof Error ? e.message : String(e)}${
      leftover.length
        ? ` The package directory '${outputDir}' is INCOMPLETE and has no manifest.json; could not remove: ${leftover.join(", ")}`
        : " No package was published."
    }`;
    if (signal.aborted)
      throw new OperationError("cancelled", message, incomplete);
    throw new OperationError(
      e instanceof ProductionError || e instanceof ProductionRangeError
        ? e.code
        : "production.failed",
      message,
      incomplete,
    );
  }
}
