// The command line's particle side: which particle visual or effect a source selection names, the
// data its native operations take, and their published files. Selection and resolution are pure;
// an effect's physical context is compiled here and realized once by the managed run.

import { resolve } from "node:path";
import {
  type ResolvedParticles,
  resolveParticles,
} from "../author/particle-resolve";
import { assembleScene } from "../authoring/scene";
import { wireForTarget } from "../authoring/wire";
import { createEvaluator } from "../particles/evaluate";
import { particleFrameCount } from "../particles/timing";
import type { ParticleBundle } from "../particles/types";
import type { RealizeRequest } from "../plugin/operations";
import { has, many, one, type Parsed, UsageError } from "./args";
import { type Caller, OperationError, type Reply } from "./channel";
import { writeOutputs } from "./outputs";
import {
  checkEvaluateParticles,
  checkPreviewParticles,
  checkProduceParticles,
  type ParticleImages,
} from "./results";
import { loadReg, number, numbers, type SelectIo } from "./select";

export const isParticle = (p: Parsed): boolean =>
  has(p, "particle") || has(p, "effect");

export type ParticleCommand =
  "resolve" | "inspect" | "produce" | "preview" | "evaluate";

/** What a particle target's native operation needs; plain data. */
export interface ParticleSelection {
  readonly bundle: ParticleBundle;
  readonly target: ParticleBundle["target"];
  /** The effect's physical context, to be realized once (without the ownership key). */
  readonly contextRealize?: Omit<RealizeRequest, "key">;
  /**
   * `previewParticles` arguments besides the closure and the context; a production takes only
   * their `animate`, which makes it a baked one.
   */
  readonly preview?: Record<string, unknown>;
}

const COMMON = [
  "source",
  "particle",
  "effect",
  "profile",
  "workspace",
  "library",
];
const ALLOWED: Readonly<Record<ParticleCommand, readonly string[]>> = {
  resolve: [...COMMON, "detail", "bundle-out"],
  inspect: [...COMMON, "bundle-out"],
  produce: [...COMMON, "out", "animate", "from", "to", "fps", "loop"],
  evaluate: [...COMMON, "out", "times"],
  preview: [
    ...COMMON,
    "out",
    "overwrite",
    "mode",
    "views",
    "orientations",
    "time",
    "animate",
    "from",
    "to",
    "fps",
    "loop",
  ],
};
const ANIMATION = ["from", "to", "fps", "loop"];

const list = (p: Parsed, flag: string): string[] | undefined => {
  const names = one(p, flag)?.split(",");
  if (names?.some((n) => n === ""))
    throw new UsageError(`--${flag} expects a comma separated list of names`);
  return names;
};
const seconds = (p: Parsed, flag: string): number | undefined => {
  const v = number(p, flag);
  if (v !== undefined && v < 0)
    throw new UsageError(`--${flag}: times must not be negative`);
  return v;
};

export function particleTimes(p: Parsed): number[] {
  const text = one(p, "times");
  if (text === undefined) throw new UsageError("evaluate needs --times t,...");
  const times = numbers(text, "times");
  if (times.some((t) => t < 0))
    throw new UsageError("--times: times must not be negative");
  return times;
}

/** Everything that can be refused about a particle command without evaluating any source. */
export function checkParticleArgs(command: ParticleCommand, p: Parsed): void {
  for (const flag of p.flags.keys()) {
    if (flag === "help" || ALLOWED[command].includes(flag)) continue;
    const why =
      command === "preview" && ["times", "sheet", "no-views"].includes(flag)
        ? "particle previews show one --time or one --animate interval, one image per view and orientation (no multi-time rows or sheets)"
        : "it belongs to physical targets or another command";
    throw new UsageError(
      `'--${flag}' is not an option of ${command} for a particle target: ${why}`,
    );
  }
  if (has(p, "particle") && has(p, "effect"))
    throw new UsageError("choose one of --particle and --effect");
  const name = one(p, "particle") ?? one(p, "effect");
  if (!name)
    throw new UsageError("--particle and --effect take an export name");
  const sources = many(p, "source");
  if (sources.length !== 1 || (sources[0] as string).includes("#"))
    throw new UsageError(
      "a particle target needs exactly one --source <module.ts>; --particle or --effect names its export",
    );
  one(p, "profile");
  one(p, "workspace");
  const visual = has(p, "particle");
  if (command === "resolve" || command === "inspect") return;
  if (command === "evaluate") {
    if (visual)
      throw new UsageError("a particle visual has no time; evaluate an effect");
    one(p, "out");
    particleTimes(p);
    return;
  }
  if (!one(p, "out"))
    throw new UsageError(
      command === "produce"
        ? "produce needs --out <new directory>"
        : "preview needs --out <file.png>",
    );
  if (command === "produce") {
    checkTimingArgs(p, visual);
    return;
  }
  const mode = one(p, "mode");
  if (mode !== undefined && mode !== "profile")
    throw new UsageError(
      "particle previews use their particle profile; --mode accepts only profile",
    );
  list(p, "views");
  list(p, "orientations");
  checkTimingArgs(p, visual);
}

/** The timing options of preview and baked production; `--time` is a preview's alone. */
function checkTimingArgs(p: Parsed, visual: boolean): void {
  const given = (flags: readonly string[]) => flags.filter((f) => has(p, f));
  const timed = given(["time", "animate", ...ANIMATION]);
  if (visual && timed.length)
    throw new UsageError(
      `a particle visual has no time: --${timed.join(", --")} need an effect`,
    );
  const animated = has(p, "animate");
  if (animated && has(p, "time"))
    throw new UsageError("--time cannot be combined with --animate");
  const range = given(ANIMATION);
  if (!animated && range.length)
    throw new UsageError(`--${range.join(", --")} need --animate`);
  seconds(p, "time");
  const from = seconds(p, "from");
  const to = seconds(p, "to");
  if (to !== undefined && to < (from ?? 0))
    throw new UsageError("--to must not be before --from");
  const fps = number(p, "fps");
  if (fps !== undefined && !(fps > 0))
    throw new UsageError("--fps must be positive");
  const loop = one(p, "loop");
  if (loop !== undefined && loop !== "true" && loop !== "false")
    throw new UsageError("--loop expects true or false");
}

/** Resolve the named export and profile of the source; no editor is involved. */
export function resolveSelection(io: SelectIo, p: Parsed): ResolvedParticles {
  const name = (one(p, "particle") ?? one(p, "effect")) as string;
  const profile = one(p, "profile");
  const resolved = resolveParticles({
    workspace: resolve(io.cwd, one(p, "workspace") ?? io.cwd),
    source: `${one(p, "source")}#${name}`,
    ...(profile === undefined ? {} : { profile }),
    cwd: io.cwd,
    library: resolve(
      io.cwd,
      one(p, "library") ?? resolve(io.repoRoot, "library"),
    ),
  });
  const kind = has(p, "particle") ? "particle_visual" : "particle_effect";
  if (resolved.bundle.target.kind !== kind)
    throw new OperationError(
      "particle.bad-target",
      `'${name}' is a ${resolved.bundle.target.kind.replace("_", " ")}; select it with --${kind === "particle_visual" ? "effect" : "particle"}`,
    );
  return resolved;
}

const horizonOf = (bundle: ParticleBundle): number | null =>
  createEvaluator(bundle, bundle.target.variantId).horizon;

/** The preview arguments, checked against the resolved profile and effect. */
function previewArgs(
  p: Parsed,
  bundle: ParticleBundle,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [flag, declared] of [
    ["views", bundle.profile.views],
    ["orientations", bundle.profile.orientations],
  ] as const) {
    const names = list(p, flag);
    if (!names) continue;
    const known = declared.map((d) => d.name);
    const unknown = names.filter((n) => !known.includes(n));
    if (unknown.length || new Set(names).size !== names.length)
      throw new UsageError(
        `--${flag}: give distinct names of the profile (${known.join(", ")}); got ${names.join(",")}`,
      );
    out[flag] = names;
  }
  if (!has(p, "animate")) {
    const time = seconds(p, "time");
    return time === undefined ? out : { ...out, time };
  }
  const from = seconds(p, "from") ?? 0;
  const to = seconds(p, "to") ?? horizonOf(bundle);
  if (to === null)
    throw new UsageError(
      "this effect never ends; give the animation a finite --to",
    );
  const fps = number(p, "fps");
  const loop = one(p, "loop");
  // the resolved interval, refused here before any editor is started
  try {
    particleFrameCount(from, to, fps ?? bundle.profile.fps, loop === "true");
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  return {
    ...out,
    animate: {
      from,
      to,
      ...(fps === undefined ? {} : { fps }),
      ...(loop === undefined ? {} : { loop: loop === "true" }),
    },
  };
}

/** The selection of a managed job: the resolved closure and, if named, its compiled context. */
export async function particleSelection(
  io: SelectIo,
  p: Parsed,
): Promise<ParticleSelection> {
  const { bundle, context } = resolveSelection(io, p);
  // decided for every command line: a preview is the one with a preview's options
  const preview =
    has(p, "out") && !has(p, "times") ? previewArgs(p, bundle) : undefined;
  const base = {
    bundle,
    target: bundle.target,
    ...(preview ? { preview } : {}),
  };
  if (!context) return base;
  const scene = assembleScene(await loadReg(io, p), {
    bundles: [...context.bundles],
    physical: [...context.physical],
    locate: context.locate,
  });
  const wire =
    scene.wire && wireForTarget(scene.wire, scene.bundle, context.target);
  return {
    ...base,
    contextRealize: {
      bundle: scene.bundle,
      target: context.target,
      ...(wire ? { authoring: wire } : {}),
    },
  };
}

/** The logical closure of a selection, for `resolve` (summary) and `inspect` (metadata). */
export function describeSelection(
  resolved: ResolvedParticles,
  detail: boolean,
): Record<string, unknown> {
  const { bundle, context } = resolved;
  const effect = bundle.target.kind === "particle_effect";
  const common = {
    target: bundle.target,
    ...(context ? { context: context.target } : {}),
    ...(effect ? { horizonSeconds: horizonOf(bundle) } : {}),
  };
  if (detail)
    return {
      ...common,
      profile: bundle.profile,
      visuals: bundle.visuals,
      emitters: bundle.emitters,
      effects: bundle.effects,
    };
  return {
    ...common,
    profile: {
      id: bundle.profile.id,
      views: bundle.profile.views.map((v) => v.name),
      orientations: bundle.profile.orientations.map((o) => o.name),
      pixelsPerUnit: bundle.profile.pixelsPerUnit,
      fps: bundle.profile.fps,
    },
    visuals: bundle.visuals.map((v) => v.variantId),
    emitters: bundle.emitters.map((e) => e.variantId),
    ...(effect
      ? {
          instances: bundle.effects[0]?.emitters.map((i) => ({
            name: i.name,
            emitter: i.variantId,
            attachment: i.attachment,
          })),
        }
      : {}),
  };
}

// ---- native operations ------------------------------------------------------------------------

async function operate<R>(
  client: Caller,
  operation: Parameters<Caller["call"]>[0],
  args: unknown,
  signal: AbortSignal | undefined,
  use: (value: unknown, reply: Reply) => R | Promise<R>,
): Promise<R> {
  const reply = await client.call(operation, args, { signal });
  const result = await use(reply.value, reply);
  await reply.dispose();
  return result;
}

const request = (s: ParticleSelection, contextKey: string | undefined) => ({
  bundle: s.bundle,
  target: s.target,
  ...(contextKey === undefined ? {} : { contextKey }),
});

export function evaluateParticlesOperation(
  client: Caller,
  selection: ParticleSelection,
  contextKey: string | undefined,
  times: readonly number[],
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const args = { ...request(selection, contextKey), times };
  return operate(client, "evaluateParticles", args, signal, (value) => {
    const r = checkEvaluateParticles(value, args);
    if (!r.ok)
      throw new OperationError("evaluate.failed", r.failure.message, {
        result: r,
      });
    return r.evaluation;
  });
}

export function produceParticlesOperation(
  client: Caller,
  selection: ParticleSelection,
  contextKey: string | undefined,
  outputDir: string,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const animate = selection.preview?.animate;
  const args = {
    ...request(selection, contextKey),
    outputDir,
    ...(animate === undefined ? {} : { animate }),
  };
  return operate(client, "produceParticles", args, signal, (value) => {
    const r = checkProduceParticles(value, args);
    if (!r.ok)
      throw new OperationError("produce.failed", r.failure.message, {
        result: r,
      });
    return { production: r.production };
  });
}

export function previewParticlesOperation(
  client: Caller,
  selection: ParticleSelection,
  contextKey: string | undefined,
  output: {
    readonly cwd: string;
    readonly out: string;
    readonly overwrite: boolean;
  },
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const args = { ...request(selection, contextKey), ...selection.preview };
  return operate(client, "previewParticles", args, signal, async (v, reply) => {
    const r = checkPreviewParticles(v, args);
    if (!r.ok)
      throw new OperationError("preview.failed", r.failure.message, {
        result: r,
      });
    signal?.throwIfAborted();
    return publish(r.preview, selection.bundle, reply, output);
  });
}

/** Names as for physical previews: the orientation appears when the profile has several. */
async function publish(
  preview: ParticleImages,
  bundle: ParticleBundle,
  reply: Reply,
  output: {
    readonly cwd: string;
    readonly out: string;
    readonly overwrite: boolean;
  },
): Promise<Record<string, unknown>> {
  const abs = resolve(output.cwd, output.out);
  const several = bundle.profile.orientations.length > 1;
  const animated = preview.animations.length > 0;
  const images = animated ? preview.animations : preview.views;
  const ext = animated
    ? (/\.a?png$/i.exec(abs)?.[0] ?? ".apng")
    : (/\.png$/i.exec(abs)?.[0] ?? ".png");
  const stem = abs.replace(animated ? /\.a?png$/i : /\.png$/i, "");
  const files = images.map((image) => ({
    image,
    // one still has the requested name; animations always carry their view, as physical ones do
    file:
      !animated && images.length === 1
        ? abs
        : `${stem}.${several ? `${image.orientation}.` : ""}${image.view}${ext}`,
  }));
  const written = await writeOutputs(
    files.map(({ file, image }) => ({
      path: file,
      source: reply.file((image.apngFile ?? image.pngFile) as string),
    })),
    output.overwrite,
  );
  if (!written.ok)
    throw new OperationError(written.code, written.message, {
      written: written.written,
    });
  return {
    samples: preview.samples,
    [animated ? "animations" : "files"]: files.map(({ file, image }) => ({
      file,
      view: image.view,
      orientation: image.orientation,
      width: image.width,
      height: image.height,
      offset: image.offset,
      ...(animated
        ? { frames: image.frames, playSeconds: image.playSeconds }
        : {}),
    })),
  };
}
