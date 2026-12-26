// Managed invocations: source-based produce/preview/evaluate jobs, validated before anything
// starts, run one at a time against one editor this invocation owns. The jobs go through the
// ordinary selection code and the ordinary product operations; this module only orders, guards and
// reports them.

import { randomUUID } from "node:crypto";
import { lstatSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { dirname, join, parse, resolve, sep } from "node:path";
import { AuthoringError } from "../authoring/types";
import {
  attachEditor,
  editorLost,
  grantPluginPermissions,
  HOST_ARGS,
  isWithin,
  loadProductPlugin,
  verifyOwnedEditor,
} from "../host/editor";
import { findBlockbenchExecutable, withHost } from "../host/host";
import { buildProductPlugin } from "../host/plugin-build";
import { has, many, one, type Parsed, UsageError } from "./args";
import {
  type Caller,
  HandoffError,
  localChannel,
  OperationError,
} from "./channel";
import { flagsOf } from "./commands";
import {
  evaluateOperation,
  previewOperation,
  previewRequest,
  produceOperation,
  realizeOperation,
  releaseOperation,
} from "./operations";
import { writeNewFile } from "./outputs";
import {
  checkParticleArgs,
  evaluateParticlesOperation,
  isParticle,
  type ParticleSelection,
  particleTimes,
  previewParticlesOperation,
  produceParticlesOperation,
} from "./particles";
import { number, numbers } from "./select";
import { hostFreeProduction, produceHostFree } from "./spatial";
import { evaluateSelection } from "./worker";
import type { Evaluation } from "./worker-entry";

export type ManagedCommand = "produce" | "preview" | "evaluate";

/** Options of the former session workflow. */
export const REMOVED_FLAGS: Readonly<Record<string, string>> = {
  key: "--key was removed: there are no editor sessions; give a source selection (the command runs its own editor)",
  replace:
    "--replace was removed: every invocation realizes into its own new editor",
};

export interface ManagedJob {
  readonly id: string;
  readonly command: ManagedCommand;
  /** The command's arguments (without the command name). */
  readonly args: readonly string[];
  readonly parsed: Parsed;
}

export interface ManagedIo {
  readonly cwd: string;
  readonly repoRoot: string;
  readonly env: Record<string, string | undefined>;
}

export interface ErrorInfo {
  readonly code: string;
  readonly message: string;
  readonly [fact: string]: unknown;
}

export interface JobOutcome {
  readonly id: string;
  status: "done" | "failed" | "not_started";
  result?: Record<string, unknown>;
  error?: ErrorInfo;
}

export interface RunReport {
  readonly ok: boolean;
  readonly jobs: JobOutcome[];
  /** Why the invocation as a whole failed (the failing job's error, or startup / release). */
  readonly error?: ErrorInfo;
  /** Present when the owned host's shutdown could not be verified. */
  readonly cleanup?: { readonly ok: false; readonly failures: string[] };
}

export interface HostPlan {
  /** Directories the plugin may write packages into (parents of the job destinations). */
  readonly grants: readonly string[];
  readonly env: Record<string, string | undefined>;
}

/**
 * Run `body` against the plugin of one owned editor and shut that editor down. Never throws:
 * failures to start and failures to verify the shutdown are reported separately.
 */
export type HostedRun = (
  plan: HostPlan,
  signal: AbortSignal,
  body: (client: Caller) => Promise<void>,
) => Promise<{ startError?: unknown; cleanupFailures: string[] }>;

// ---- static validation ------------------------------------------------------------------------

export function checkRemovedFlags(p: Parsed): void {
  for (const [flag, why] of Object.entries(REMOVED_FLAGS))
    if (has(p, flag)) throw new UsageError(why);
}

/** Everything that can be refused about a source-based command without evaluating any source. */
export function checkManagedArgs(command: ManagedCommand, p: Parsed): void {
  checkRemovedFlags(p);
  const allowed = flagsOf(command);
  for (const flag of p.flags.keys())
    if (flag !== "help" && !allowed.has(flag))
      throw new UsageError(
        `'--${flag}' is not an option of ${command}; see '${command} --help'`,
      );
  if (isParticle(p)) {
    checkParticleArgs(command, p);
    return;
  }
  const use = one(p, "use");
  const spec = one(p, "spec");
  const sources = many(p, "source");
  const asset = one(p, "asset");
  const composition = one(p, "composition");
  if (use !== undefined && (spec !== undefined || sources.length))
    throw new UsageError(
      "--use selects a library model; it takes no --spec or --source",
    );
  if (sources.length) {
    if ([asset, composition, spec].filter((x) => x !== undefined).length !== 1)
      throw new UsageError(
        "with --source choose exactly one target: --asset <key>, --composition <name> or --spec <physical asset>",
      );
  } else {
    if (asset !== undefined || composition !== undefined)
      throw new UsageError("--asset and --composition need --source");
    if (use === undefined && spec === undefined)
      throw new UsageError(
        "give a source selection: --use <id>, --spec <source.ts#export> or --source with a target",
      );
  }
  for (const kv of many(p, "param"))
    if (kv.indexOf("=") < 1)
      throw new UsageError(`--param expects name=value; got '${kv}'`);
  number(p, "ppu");
  one(p, "animation");
  one(p, "pose");
  if (command === "evaluate") {
    if (has(p, "profile"))
      throw new UsageError(
        "'--profile' is not an option of evaluate for a physical target",
      );
    one(p, "out");
    evaluateRequest(p);
    return;
  }
  if (!one(p, "out"))
    throw new UsageError(
      command === "produce"
        ? "produce needs --out <new directory>"
        : "preview needs --out <file.png>",
    );
  if (command === "produce") {
    const timed = ["animate", "from", "to", "fps", "loop"].filter((f) =>
      has(p, f),
    );
    if (timed.length)
      throw new UsageError(
        `--${timed.join(", --")} bake a particle effect (--effect); a physical production takes its times from its profile`,
      );
    if (composition !== undefined && !one(p, "profile"))
      throw new UsageError(
        "producing a composition needs --profile <production id>",
      );
    one(p, "profile");
    return;
  }
  previewRequest(p);
  const mode = one(p, "mode");
  if (mode !== undefined && mode !== "orientation" && mode !== "profile")
    throw new UsageError("--mode expects orientation or profile");
  const animated = has(p, "animate");
  const conflict = (flags: readonly string[], why: string): void => {
    const given = flags.filter((f) => has(p, f));
    if (given.length) throw new UsageError(`--${given.join(", --")} ${why}`);
  };
  if (animated) {
    conflict(
      ["time", "times", "sheet", "no-views"],
      "cannot be combined with --animate",
    );
    if (mode === "orientation")
      throw new UsageError("--animate needs profile mode");
  } else conflict(["from", "to", "fps", "loop"], "need --animate");
  conflict(
    has(p, "time") && has(p, "times") ? ["time", "times"] : [],
    "are alternatives; give one",
  );
  if (previewRequest(p).args.mode === "orientation")
    conflict(
      ["profile", "orientations"],
      "needs profile mode (--mode profile)",
    );
}

/** The `evaluate` operation's arguments of the command line (everything but the key). */
export function evaluateRequest(p: Parsed): Record<string, unknown> {
  const times = one(p, "times");
  if (times === undefined) throw new UsageError("evaluate needs --times t,...");
  const nonNegative = (values: number[], flag: string): number[] => {
    if (values.some((t) => t < 0))
      throw new UsageError(`--${flag}: times must not be negative`);
    return values;
  };
  const names = (flag: string): string[] | undefined => {
    const text = one(p, flag);
    const list = text?.split(",");
    if (list?.some((n) => n === ""))
      throw new UsageError(`--${flag} expects a comma separated list of names`);
    return list;
  };
  const events = one(p, "events");
  const range =
    events === undefined
      ? undefined
      : nonNegative(numbers(events, "events"), "events");
  if (
    range &&
    (range.length !== 2 || (range[0] as number) > (range[1] as number))
  )
    throw new UsageError("--events expects from,to with from <= to");
  const instances = names("instances");
  const joints = names("joints");
  return {
    times: nonNegative(numbers(times, "times"), "times"),
    ...(range ? { events: { from: range[0], to: range[1] } } : {}),
    ...(instances || joints
      ? {
          inspect: {
            ...(instances ? { instances } : {}),
            ...(joints
              ? { joints: one(p, "joints") === "all" ? "all" : joints }
              : {}),
          },
        }
      : {}),
  };
}

// ---- destinations -----------------------------------------------------------------------------

const lstatOrNull = (path: string) => {
  try {
    return lstatSync(path);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    throw new OperationError(
      "output.unreadable",
      `cannot inspect '${path}': ${(e as Error).message}`,
    );
  }
};

/** The package parent must be an existing real directory, reached through no link or junction. */
function checkParent(parent: string): void {
  const { root } = parse(parent);
  let current = root;
  for (const part of parent.slice(root.length).split(sep).filter(Boolean)) {
    current = join(current, part);
    const stat = lstatOrNull(current);
    if (!stat)
      throw new OperationError(
        "output.parent-missing",
        `the output's parent folder '${parent}' does not exist ('${current}' is missing); create it first`,
      );
    if (stat.isSymbolicLink())
      throw new OperationError(
        "output.redirected",
        `'${current}' is a symbolic link or junction, so the output would be redirected; name the real folder`,
      );
    if (!stat.isDirectory())
      throw new OperationError(
        "output.parent-not-directory",
        `'${current}' on the output path is not a directory`,
      );
  }
}

/**
 * Check every destination that must be new before anything starts and return the folders the
 * plugin needs. Read-only; exclusive creation remains the actual guarantee.
 */
export function checkDestinations(
  cwd: string,
  jobs: readonly ManagedJob[],
): string[] {
  const taken: { id: string; dir: string }[] = [];
  const parents = new Map<string, string>();
  for (const job of jobs) {
    if (job.command === "evaluate") {
      const out = one(job.parsed, "out");
      if (out !== undefined && lstatOrNull(resolve(cwd, out)))
        throw new OperationError(
          "evaluate.output-exists",
          `'${resolve(cwd, out)}' already exists; evaluate writes only a new file`,
        );
    }
    if (job.command !== "produce") continue;
    const dir = resolve(cwd, one(job.parsed, "out") as string);
    const clash = taken.find(
      (t) =>
        t.dir.toLowerCase() === dir.toLowerCase() ||
        isWithin(dir, t.dir) ||
        isWithin(t.dir, dir),
    );
    if (clash)
      throw new OperationError(
        "output.overlap",
        `the destinations of jobs '${clash.id}' and '${job.id}' overlap ('${clash.dir}', '${dir}')`,
      );
    taken.push({ id: job.id, dir });
    const parent = dirname(dir);
    checkParent(parent);
    if (lstatOrNull(dir))
      throw new OperationError(
        "output.exists",
        `'${dir}' already exists; production writes only a new directory and replaces nothing`,
      );
    parents.set(parent.toLowerCase(), parent);
  }
  return [...parents.values()];
}

// ---- execution --------------------------------------------------------------------------------

export function errorInfo(e: unknown, signal?: AbortSignal): ErrorInfo {
  if (e instanceof OperationError)
    return { code: e.code, message: e.message, ...e.extra };
  if (e instanceof AuthoringError)
    return {
      code: e.code,
      message: e.message,
      ...(e.path ? { path: e.path } : {}),
      ...(e.details === undefined ? {} : { details: e.details }),
    };
  if (signal?.aborted)
    return { code: "cancelled", message: "the invocation was cancelled" };
  return {
    code: "internal",
    message: e instanceof Error ? e.message : String(e),
  };
}

type Resolved = Extract<Evaluation, { ok: true }>;
type Physical = Extract<Resolved, { realize: unknown }>;
export type Resolve = (
  job: ManagedJob,
  signal: AbortSignal,
) => Promise<Evaluation>;

/** A production whose outcome never arrived leaves its destination in doubt. */
const uncertain = (e: unknown, output: string): unknown =>
  e instanceof HandoffError && e.dispatched
    ? new OperationError(e.code, e.message, { uncertain: true, output })
    : e;

/**
 * One job against the owned editor. `outcome.result` is set as soon as the output is confirmed,
 * so a later failure never hides what was published.
 */
async function execute(
  client: Caller,
  job: ManagedJob,
  resolved: Resolved,
  io: ManagedIo,
  outcome: JobOutcome,
  signal: AbortSignal,
): Promise<void> {
  if ("particles" in resolved)
    return executeParticles(
      client,
      job,
      resolved.particles,
      io,
      outcome,
      signal,
    );
  const physical: Physical = resolved;
  const p = job.parsed;
  const profile = one(p, "profile") ?? physical.defaultProfile;
  const out = one(p, "out");
  if (job.command === "produce" && !profile)
    throw new OperationError(
      "produce.profile-required",
      "this target has no default production profile; give --profile",
    );
  const key = `cli:${randomUUID()}`;
  const target = physical.realize.target;
  signal.throwIfAborted();
  await realizeOperation(
    client,
    {
      ...physical.realize,
      key,
      ...(has(p, "static-inspection")
        ? { options: { staticInspection: true } }
        : {}),
    },
    signal,
  );
  signal.throwIfAborted();
  const diagnostics = (physical.authored as { diagnostics?: unknown[] })
    ?.diagnostics;
  const notes = diagnostics?.length ? { diagnostics } : {};
  const described = { target, ...notes };
  if (job.command === "produce") {
    const dir = resolve(io.cwd, out as string);
    const produced = await produceOperation(
      client,
      key,
      profile as string,
      dir,
      signal,
    ).catch((e) => {
      throw uncertain(e, dir);
    });
    outcome.result = { ...described, ...produced };
  } else if (job.command === "evaluate") {
    const evaluation = await evaluateOperation(
      client,
      { key, ...evaluateRequest(p) },
      signal,
    );
    signal.throwIfAborted();
    if (out === undefined) outcome.result = { evaluation, ...notes };
    else {
      const file = resolve(io.cwd, out);
      const w = await writeNewFile(file, `${JSON.stringify(evaluation)}\n`);
      if (!w.ok) throw new OperationError(w.code, w.message);
      outcome.result = { file, ...notes };
    }
  } else {
    const request = previewRequest(p);
    const args = { ...request.args };
    if (args.mode === "profile") {
      // --ppu already configured the generated profile; a profile preview takes its scale
      delete args.pixelsPerUnit;
      if (args.profile === undefined && profile) args.profile = profile;
    }
    const written = await previewOperation(
      client,
      key,
      { ...request, args },
      { cwd: io.cwd, out: out as string, overwrite: has(p, "overwrite") },
      signal,
    );
    outcome.result = { ...described, ...written };
  }
  outcome.status = "done";
  signal.throwIfAborted();
  await releaseOperation(client, key, signal);
}

/** The job's work without an editor, when it is a production that needs none; else null. */
function hostFree(
  job: ManagedJob,
  resolved: Resolved,
  io: ManagedIo,
  outcome: JobOutcome,
  signal: AbortSignal,
): (() => Promise<void>) | null {
  if (job.command !== "produce" || "particles" in resolved) return null;
  const p = job.parsed;
  const profile = one(p, "profile") ?? resolved.defaultProfile;
  if (!profile) return null;
  const local = hostFreeProduction(
    resolved.realize as Parameters<typeof hostFreeProduction>[0],
    profile,
    has(p, "static-inspection") ? { staticInspection: true } : {},
  );
  if (!local) return null;
  return async () => {
    const produced = await produceHostFree(
      local,
      resolve(io.cwd, one(p, "out") as string),
      signal,
    );
    const diagnostics = (resolved.authored as { diagnostics?: unknown[] })
      ?.diagnostics;
    outcome.result = {
      target: resolved.realize.target,
      ...(diagnostics?.length ? { diagnostics } : {}),
      ...produced,
    };
    outcome.status = "done";
  };
}

/** A particle job: its context, if any, is realized once around the one particle operation. */
async function executeParticles(
  client: Caller,
  job: ManagedJob,
  selection: ParticleSelection,
  io: ManagedIo,
  outcome: JobOutcome,
  signal: AbortSignal,
): Promise<void> {
  const p = job.parsed;
  const out = one(p, "out");
  const { contextRealize, target } = selection;
  const key = contextRealize ? `cli:${randomUUID()}` : undefined;
  signal.throwIfAborted();
  if (contextRealize)
    await realizeOperation(client, { ...contextRealize, key }, signal);
  signal.throwIfAborted();
  if (job.command === "produce") {
    const dir = resolve(io.cwd, out as string);
    const produced = await produceParticlesOperation(
      client,
      selection,
      key,
      dir,
      signal,
    ).catch((e) => {
      throw uncertain(e, dir);
    });
    outcome.result = { target, ...produced };
  } else if (job.command === "evaluate") {
    const evaluation = await evaluateParticlesOperation(
      client,
      selection,
      key,
      particleTimes(p),
      signal,
    );
    signal.throwIfAborted();
    if (out === undefined) outcome.result = { evaluation };
    else {
      const file = resolve(io.cwd, out);
      const w = await writeNewFile(file, `${JSON.stringify(evaluation)}\n`);
      if (!w.ok) throw new OperationError(w.code, w.message);
      outcome.result = { file };
    }
  } else {
    const written = await previewParticlesOperation(
      client,
      selection,
      key,
      { cwd: io.cwd, out: out as string, overwrite: has(p, "overwrite") },
      signal,
    );
    outcome.result = { target, ...written };
  }
  outcome.status = "done";
  signal.throwIfAborted();
  if (key !== undefined) await releaseOperation(client, key, signal);
}

export interface RunDependencies {
  readonly resolve?: Resolve;
  readonly hosted?: HostedRun;
}

/** Run the jobs in order against one owned editor; the first failure ends the run. */
export async function runJobs(
  jobs: readonly ManagedJob[],
  grants: readonly string[],
  io: ManagedIo,
  signal: AbortSignal,
  dependencies: RunDependencies = {},
): Promise<RunReport> {
  const resolveJob: Resolve =
    dependencies.resolve ??
    ((job, s) =>
      evaluateSelection(
        {
          args: job.args,
          command: job.command,
          cwd: io.cwd,
          repoRoot: io.repoRoot,
        },
        s,
      ));
  const hosted = dependencies.hosted ?? ownedHost;
  const outcomes: JobOutcome[] = jobs.map((j) => ({
    id: j.id,
    status: "not_started",
  }));
  let failure: ErrorInfo | undefined;
  const failed = (index: number, e: unknown): void => {
    const outcome = outcomes[index] as JobOutcome;
    failure = errorInfo(e, signal);
    outcome.error = failure;
    // a job whose files are confirmed stays done; only the invocation fails
    if (outcome.status !== "done") outcome.status = "failed";
  };
  const resolved = async (index: number): Promise<Resolved> => {
    signal.throwIfAborted();
    const r = await resolveJob(jobs[index] as ManagedJob, signal);
    if (!r.ok) {
      const { ok: _, code, message, ...facts } = r;
      throw new OperationError(code, message, facts);
    }
    return r;
  };

  const local = (index: number, r: Resolved) =>
    hostFree(
      jobs[index] as ManagedJob,
      r,
      io,
      outcomes[index] as JobOutcome,
      signal,
    );

  // Jobs are resolved before launching: a source error, or a leading run of productions that need
  // no native evaluation, then needs no editor at all.
  let first: Resolved | undefined;
  let start = 0;
  while (start < jobs.length && !first) {
    try {
      const r = await resolved(start);
      const run = local(start, r);
      if (run) {
        await run();
        start++;
      } else first = r;
    } catch (e) {
      failed(start, e);
      break;
    }
  }
  let cleanupFailures: string[] = [];
  if (first) {
    const ran = await hosted(
      { grants, env: io.env },
      signal,
      async (client) => {
        for (const [index, job] of jobs.entries()) {
          if (index < start) continue;
          try {
            const r =
              index === start ? (first as Resolved) : await resolved(index);
            const run = local(index, r);
            if (run) await run();
            else
              await execute(
                client,
                job,
                r,
                io,
                outcomes[index] as JobOutcome,
                signal,
              );
          } catch (e) {
            failed(index, e);
            return;
          }
        }
      },
    );
    cleanupFailures = ran.cleanupFailures;
    if (cleanupFailures.length && !failure)
      failure = {
        code: "host.cleanup",
        message: cleanupFailures.join("; "),
      };
    if (ran.startError !== undefined) {
      const info = errorInfo(ran.startError, signal);
      failure = signal.aborted
        ? info
        : {
            ...info,
            code: info.code === "internal" ? "host.start" : info.code,
          };
    }
  }
  return {
    ok:
      !failure &&
      cleanupFailures.length === 0 &&
      outcomes.every((o) => o.status === "done"),
    jobs: outcomes,
    ...(failure ? { error: failure } : {}),
    ...(cleanupFailures.length
      ? { cleanup: { ok: false as const, failures: cleanupFailures } }
      : {}),
  };
}

// ---- the owned editor -------------------------------------------------------------------------

/** `work`, unless the signal aborts first; an abandoned step dies with the host. */
function unlessAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((done, fail) => {
    const abort = (): void =>
      fail(new OperationError("cancelled", "the invocation was cancelled"));
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    work
      .then(done, fail)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

/**
 * Build this checkout's plugin into the new disposable profile, start the editor on it with only
 * the planned permissions, run `body` over its file handoff and verify the shutdown. The handoff
 * directory lives in the profile, so it is removed only after the editor is confirmed gone.
 */
export const ownedHost: HostedRun = async (plan, signal, body) => {
  let entered = false;
  let startError: unknown;
  let cleanupFailures: string[] = [];
  try {
    signal.throwIfAborted();
    const exe = findBlockbenchExecutable(plan.env);
    let bundle = "";
    let exchange = "";
    await withHost(
      {
        exe,
        label: "run",
        args: HOST_ARGS,
        prepare: async (profile) => {
          bundle = await buildProductPlugin(
            join(profile, "asset-bench-plugin"),
          );
          exchange = join(profile, "asset-bench-data");
          await mkdir(exchange);
          await grantPluginPermissions(profile, [exchange, ...plan.grants]);
        },
      },
      async (host) => {
        entered = true;
        const start = async () => {
          const attached = await attachEditor(host);
          await verifyOwnedEditor(attached.page, host.profile);
          await loadProductPlugin(attached.page, bundle);
          return localChannel(
            attached.page,
            exchange,
            editorLost(host, attached),
          );
        };
        let client: Caller;
        try {
          signal.throwIfAborted();
          client = await unlessAborted(start(), signal);
        } catch (e) {
          startError = e;
          return;
        }
        await body(client);
      },
    );
  } catch (e) {
    if (entered) cleanupFailures = [(e as Error).message];
    else startError = e;
  }
  return {
    ...(startError !== undefined ? { startError } : {}),
    cleanupFailures,
  };
};
