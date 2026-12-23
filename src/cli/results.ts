// What each operation's result must hold before the command line consumes it or reports success.
// Only the fields the command line relies on or passes on are required; a result without them is
// the outcome of an operation that ran but cannot be confirmed.

import type { LocalOperation } from "../handoff";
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
  readonly sheet?: { pngFile: string; width: number; height: number };
  readonly views: readonly {
    name: string;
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
    width: number;
    height: number;
    offset: readonly number[];
    timing: object;
    apngFile: string;
  }[];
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
    const wanted = request.views as readonly string[] | undefined;
    const image = (v: unknown, at: string): Obj => {
      need(isObj(v), at);
      need(isNumber(v.width) && isNumber(v.height), `${at} size`);
      return v;
    };
    const named = (list: unknown, at: string): Obj[] => {
      need(Array.isArray(list) && list.length > 0, at);
      return list.map((entry, i) => {
        const v = image(entry, `${at}[${i}]`);
        need(isText(v.name), `${at}[${i}].name`);
        need(isPair(v.offset), `${at}[${i}].offset`);
        return v;
      });
    };
    const covers = (list: Obj[], at: string): void => {
      for (const name of wanted ?? [])
        need(
          list.some((v) => v.name === name),
          `${at} '${name}'`,
        );
    };
    if (request.animate !== undefined) {
      const animations = named(preview.animations, "preview.animations");
      covers(animations, "preview.animations");
      for (const a of animations) {
        need(isObj(a.timing), "preview.animations timing");
        need(isText(a.apngFile), "preview.animations apngFile");
      }
    } else {
      need(preview.animations === undefined, "preview.views");
      const views = named(preview.views, "preview.views");
      covers(views, "preview.views");
      const times = (request.times as number[] | undefined)?.length ?? 1;
      need(
        new Set(views.map((v) => v.timeIndex)).size === times,
        "preview.views for every requested time",
      );
      for (const v of views) {
        need(isNumber(v.timeIndex), "preview.views timeIndex");
        need(v.time === null || isNumber(v.time), "preview.views time");
        need(isNumber(v.coveredPixels), "preview.views coveredPixels");
        if (request.includeViews !== false)
          need(isText(v.pngFile), "preview.views pngFile");
      }
      // the sheet the editor adds by itself for several images, or the one asked for
      if (request.sheet ?? views.length > 1) {
        const sheet = image(preview.sheet, "preview.sheet");
        need(isText(sheet.pngFile), "preview.sheet.pngFile");
      }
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
    for (const member of ["frames", "directions", "sprites", "bytesWritten"])
      need(isNumber(counts[member]), `production.counts.${member}`);
    need(Array.isArray(warnings), "warnings");
  }
  return result as unknown as Checked<{
    production: Obj;
    warnings: unknown[];
  }>;
}
