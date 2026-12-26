// What each operation's result must hold before the command line consumes it or reports success.
// Only the fields the command line relies on or passes on are required; a result without them is
// the outcome of an operation that ran but cannot be confirmed.

import type { LocalOperation } from "../handoff";
import { BAKED_KIND } from "../particles/baked";
import { particleFrameCount } from "../particles/timing";
import { ORIENTATION_VIEWS } from "../preview/camera";
import { HandoffError } from "./channel";

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): boolean => typeof v === "string" && v !== "";
const isNumber = (v: unknown): boolean => Number.isFinite(v);
const isPair = (v: unknown): boolean =>
  Array.isArray(v) && v.length === 2 && v.every(isNumber);

/** Throws, naming the first member that is not as required. */
type Require = (holds: boolean, member: string) => asserts holds;

const requireFor =
  (operation: LocalOperation): Require =>
  (holds, member) => {
    if (!holds)
      throw new HandoffError(
        "operation.result-invalid",
        `the editor ran '${operation}' but its result is incomplete: '${member}' is missing or malformed`,
        true,
      );
  };

/** The result as an object that either succeeded or says why not. */
function outcome(need: Require, value: unknown): Obj {
  need(isObj(value), "result");
  need(typeof value.ok === "boolean", "ok");
  if (!value.ok) {
    const { failure } = value;
    need(isObj(failure), "failure");
    need(isText(failure.code), "failure.code");
    need(isText(failure.message), "failure.message");
  }
  return value;
}

export interface Failed {
  readonly ok: false;
  readonly failure: { readonly code: string; readonly message: string };
}
export type Checked<T> = ({ readonly ok: true } & T) | Failed;

export function checkRealize(value: unknown): Checked<object> {
  const need: Require = requireFor("realize");
  const result = outcome(need, value);
  if (result.ok) {
    need(isObj(result.summary), "summary");
    need(isObj(result.motion), "motion");
    need(Array.isArray(result.warnings), "warnings");
    need(Array.isArray(result.ik), "ik");
  }
  return result as unknown as Checked<object>;
}

export function checkRelease(value: unknown): Checked<object> {
  const need: Require = requireFor("release");
  return outcome(need, value) as unknown as Checked<object>;
}

/** `request`: the evaluate arguments, which fix what a complete answer contains. */
export function checkEvaluate(value: unknown, request: Obj): Checked<Obj> {
  const need: Require = requireFor("evaluate");
  const result = outcome(need, value);
  if (result.ok) {
    need(isObj(result.motion), "motion");
    const times = request.times as readonly number[];
    const { samples } = result;
    need(Array.isArray(samples) && samples.length === times.length, "samples");
    for (const [i, s] of samples.entries()) {
      need(isObj(s) && s.time === times[i], `samples[${i}].time`);
      for (const member of ["instances", "ik", "constraints"])
        need(Array.isArray(s[member]), `samples[${i}].${member}`);
    }
    if (request.inspect !== undefined) need(Array.isArray(result.rigs), "rigs");
    if (request.events !== undefined) {
      const { events } = result;
      need(isObj(events), "events");
      need(isNumber(events.from) && isNumber(events.to), "events interval");
      need(Array.isArray(events.occurrences), "events.occurrences");
    }
  }
  return result as unknown as Checked<Obj>;
}

export interface PreviewImages {
  readonly profile?: {
    readonly views: readonly string[];
    readonly orientations: readonly { name: string }[];
  };
  readonly sheet?: { pngFile: string; width: number; height: number };
  readonly views: readonly {
    name: string;
    orientation: string;
    timeIndex: number;
    time: number | null;
    width: number;
    height: number;
    pngFile?: string;
    coveredPixels: number;
    offset: readonly number[];
  }[];
  readonly animations?: readonly {
    name: string;
    orientation: string;
    width: number;
    height: number;
    offset: readonly number[];
    timing: object;
    apngFile: string;
  }[];
}

/** The views and orientation samples a complete preview shows: those asked for, else all. */
function selection(
  need: Require,
  preview: Obj,
  request: Obj,
): { views: readonly string[]; orientations: readonly string[] } {
  const asked = (member: string) =>
    request[member] as readonly string[] | undefined;
  if (request.mode === "orientation")
    return {
      views: asked("views") ?? ORIENTATION_VIEWS.map((v) => v.name),
      orientations: ["identity"],
    };
  const { profile } = preview;
  need(isObj(profile), "preview.profile");
  const { views, orientations } = profile;
  need(
    Array.isArray(views) && views.length > 0 && views.every(isText),
    "preview.profile.views",
  );
  need(
    Array.isArray(orientations) &&
      orientations.length > 0 &&
      orientations.every((o) => isObj(o) && isText(o.name)),
    "preview.profile.orientations",
  );
  return {
    views: asked("views") ?? (views as string[]),
    orientations:
      asked("orientations") ??
      (orientations as Obj[]).map((o) => o.name as string),
  };
}

/** `request`: the preview arguments, which fix which images a complete answer holds. */
export function checkPreview(
  value: unknown,
  request: Obj,
): Checked<{ preview: PreviewImages }> {
  const need: Require = requireFor("preview");
  const result = outcome(need, value);
  if (result.ok) {
    const { preview } = result;
    need(isObj(preview), "preview");
    const wanted = selection(need, preview, request);
    const animated = request.animate !== undefined;
    // the requested times by index; a preview of the current state has one, unnamed
    const times =
      (request.times as number[] | undefined) ??
      (request.time === undefined ? [undefined] : [request.time as number]);

    const id = (timeIndex: unknown, orientation: unknown, name: unknown) =>
      `${animated ? "" : `time ${timeIndex}, `}orientation '${orientation}', view '${name}'`;
    const missing = new Set<string>();
    for (const orientation of wanted.orientations)
      for (const name of wanted.views)
        if (animated) missing.add(id(0, orientation, name));
        else
          for (const i of times.keys()) missing.add(id(i, orientation, name));

    const member = animated ? "preview.animations" : "preview.views";
    need(animated || preview.animations === undefined, "preview.views");
    const records = animated ? preview.animations : preview.views;
    need(Array.isArray(records), member);
    for (const [i, record] of records.entries()) {
      const at = `${member}[${i}]`;
      need(isObj(record), at);
      need(isNumber(record.width) && isNumber(record.height), `${at} size`);
      need(isText(record.name), `${at}.name`);
      need(isText(record.orientation), `${at}.orientation`);
      need(isPair(record.offset), `${at}.offset`);
      if (animated) {
        need(isObj(record.timing), `${at}.timing`);
        need(isText(record.apngFile), `${at}.apngFile`);
      } else {
        const index = record.timeIndex as number;
        need(
          Number.isInteger(index) && index >= 0 && index < times.length,
          `${at}.timeIndex`,
        );
        const time = times[index];
        need(
          time === undefined
            ? record.time === null || isNumber(record.time)
            : record.time === time,
          `${at}.time`,
        );
        need(isNumber(record.coveredPixels), `${at}.coveredPixels`);
        if (request.includeViews !== false)
          need(isText(record.pngFile), `${at}.pngFile`);
      }
      // each combination exactly once: a repeat or a stranger is not an answer to this request
      need(
        missing.delete(id(record.timeIndex, record.orientation, record.name)),
        `${at} (repeated or not requested)`,
      );
    }
    const [absent] = missing;
    need(absent === undefined, `${member} for ${absent}`);

    // the sheet the editor adds by itself for several images, or the one asked for
    if (!animated && (request.sheet ?? records.length > 1)) {
      const { sheet } = preview;
      need(isObj(sheet), "preview.sheet");
      need(
        isNumber(sheet.width) && isNumber(sheet.height),
        "preview.sheet size",
      );
      need(isText(sheet.pngFile), "preview.sheet.pngFile");
    }
  }
  return result as unknown as Checked<{ preview: PreviewImages }>;
}

export function checkProduce(
  value: unknown,
): Checked<{ production: Obj; warnings: unknown[] }> {
  const need: Require = requireFor("produce");
  const result = outcome(need, value);
  if (result.ok) {
    const { production, warnings } = result;
    need(isObj(production), "production");
    for (const member of [
      "key",
      "outputDir",
      "manifestPath",
      "sourceId",
      "profileId",
    ])
      need(isText(production[member]), `production.${member}`);
    need(isNumber(production.schemaVersion), "production.schemaVersion");
    need(isObj(production.target), "production.target");
    need(Array.isArray(production.channels), "production.channels");
    const { counts } = production;
    need(isObj(counts), "production.counts");
    for (const member of [
      "frames",
      "orientations",
      "directions",
      "sprites",
      "bytesWritten",
    ])
      need(isNumber(counts[member]), `production.counts.${member}`);
    need(Array.isArray(warnings), "warnings");
  }
  return result as unknown as Checked<{
    production: Obj;
    warnings: unknown[];
  }>;
}

// ---- particles --------------------------------------------------------------------------------

export function checkEvaluateParticles(
  value: unknown,
  request: Obj,
): Checked<{ evaluation: Obj }> {
  const need: Require = requireFor("evaluateParticles");
  const result = outcome(need, value);
  if (result.ok) {
    const { evaluation } = result;
    need(isObj(evaluation), "evaluation");
    need(isText(evaluation.target), "evaluation.target");
    need(isText(evaluation.occurrenceId), "evaluation.occurrenceId");
    need(Array.isArray(evaluation.frames), "evaluation.frames");
    const times = request.times as readonly number[];
    const { samples } = evaluation;
    need(
      Array.isArray(samples) && samples.length === times.length,
      "evaluation.samples",
    );
    for (const [i, s] of samples.entries()) {
      need(isObj(s) && s.time === times[i], `evaluation.samples[${i}].time`);
      need(Array.isArray(s.particles), `evaluation.samples[${i}].particles`);
    }
  }
  return result as unknown as Checked<{ evaluation: Obj }>;
}

export interface ParticleImageRecord {
  readonly view: string;
  readonly orientation: string;
  readonly width: number;
  readonly height: number;
  readonly offset: readonly number[];
  readonly pngFile?: string;
  readonly apngFile?: string;
  readonly frames?: number;
  readonly playSeconds?: number;
}
export interface ParticleImages {
  readonly samples: readonly { time: number; particles: number }[];
  readonly views: readonly ParticleImageRecord[];
  readonly animations: readonly ParticleImageRecord[];
}

/** `request`: the preview arguments; the bundle's profile fixes what an unselected list means. */
export function checkPreviewParticles(
  value: unknown,
  request: Obj,
): Checked<{ preview: ParticleImages }> {
  const need: Require = requireFor("previewParticles");
  const result = outcome(need, value);
  if (result.ok) {
    const { preview } = result;
    need(isObj(preview), "preview");
    need(Array.isArray(preview.samples), "preview.samples");
    const { profile } = request.bundle as {
      profile: Record<"views" | "orientations", { name: string }[]>;
    };
    const names = (k: "views" | "orientations"): readonly string[] =>
      (request[k] as string[] | undefined) ?? profile[k].map((x) => x.name);
    const animated = request.animate !== undefined;
    const missing = new Set(
      names("orientations").flatMap((o) =>
        names("views").map((v) => JSON.stringify([o, v])),
      ),
    );
    const member = animated ? "animations" : "views";
    const other = preview[animated ? "views" : "animations"];
    need(Array.isArray(other) && other.length === 0, "preview images");
    const records = preview[member];
    need(Array.isArray(records), `preview.${member}`);
    for (const [i, r] of records.entries()) {
      const at = `preview.${member}[${i}]`;
      need(isObj(r), at);
      need(isNumber(r.width) && isNumber(r.height), `${at} size`);
      need(isPair(r.offset), `${at}.offset`);
      if (animated) {
        need(isText(r.apngFile), `${at}.apngFile`);
        need(isNumber(r.frames) && isNumber(r.playSeconds), `${at} timing`);
      } else need(isText(r.pngFile), `${at}.pngFile`);
      need(
        missing.delete(JSON.stringify([r.orientation, r.view])),
        `${at} (repeated or not requested)`,
      );
    }
    need(
      missing.size === 0,
      `preview.${member} for every view and orientation`,
    );
  }
  return result as unknown as Checked<{ preview: ParticleImages }>;
}

export function checkProduceParticles(
  value: unknown,
  request: Obj,
): Checked<{ production: Obj }> {
  const need: Require = requireFor("produceParticles");
  const result = outcome(need, value);
  if (result.ok) {
    const { production } = result;
    need(isObj(production), "production");
    for (const member of ["outputDir", "manifestPath", "target"])
      need(isText(production[member]), `production.${member}`);
    for (const member of ["schemaVersion", "bytesWritten"])
      need(isNumber(production[member]), `production.${member}`);
    const animate = request.animate as
      | { from: number; to: number; fps?: number; loop?: boolean }
      | undefined;
    if (animate === undefined) {
      need(
        production.kind === undefined,
        "production.kind (not a resource one)",
      );
      need(isNumber(production.resources), "production.resources");
      need(typeof production.effectData === "boolean", "production.effectData");
    } else {
      const { profile } = request.bundle as {
        profile: { fps: number; views: unknown[]; orientations: unknown[] };
      };
      need(production.kind === BAKED_KIND, "production.kind (not a baked one)");
      need(
        production.sequences ===
          profile.views.length * profile.orientations.length,
        "production.sequences for every view and orientation",
      );
      need(
        production.frames ===
          particleFrameCount(
            animate.from,
            animate.to,
            animate.fps ?? profile.fps,
            animate.loop ?? false,
          ),
        "production.frames of the requested interval",
      );
      need(isNumber(production.playSeconds), "production.playSeconds");
    }
    need(
      production.outputDir === request.outputDir,
      "production.outputDir (not the requested one)",
    );
  }
  return result as unknown as Checked<{ production: Obj }>;
}
