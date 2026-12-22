/**
 * Launch, supervise and clean up one owned Blockbench instance with a disposable profile.
 * Shared by the CLI's managed invocations and the real-host suite; deliberately not a general
 * process framework.
 *
 * Lifecycle: `withHost` spawns the process and from that moment owns it. Every later failure
 * (identity lookup, debug endpoint, scenarios, deadline) goes through `stopHost`, which stops the
 * owned tree within bounded phases, verifies it is gone, and only then removes the run's profile.
 */
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import {
  forceTerminateOwned,
  type Identity,
  INSPECT_TIMEOUT_MS,
  identify,
  type ProcInfo,
  selectOwned,
  snapshotListeners,
  snapshotProcesses,
  withDeadline,
} from "./process";

export const ROOT = resolve(import.meta.dir, "../..");
export const TMP_ROOT = join(ROOT, ".tmp");

/**
 * Hang supervision, not performance budgets. There is no deadline over a whole run: the number of
 * operations and the speed of the machine are not correctness. The identity lookup and each
 * startup/attach step is bounded by STARTUP_TIMEOUT_MS (`supervise`; the test suite also bounds
 * each scenario), so startup that stops making progress fails and reaches `stopHost`. Cleanup (`stopHost`) works to
 * absolute deadlines laid out from its start: initial inspection, graceful phase, forced phase,
 * then a reserve for final verification; inspection/termination commands receive the remaining
 * phase time. Client release (2 s) and profile-removal allowance (2 s) follow. CLEANUP_BUDGET_MS
 * is a nominal operational budget, not a hard wall-clock bound: subprocess reaping and filesystem
 * removal can overrun their allowances. Product operations have no deadline of their own.
 */
export const STARTUP_TIMEOUT_MS = 30_000;
/** Supervised work that stopped making progress: the run ends and the host is stopped. */
export class HangError extends Error {
  override readonly name = "HangError";
}
export function supervise<T>(
  what: string,
  ms: number,
  work: () => Promise<T>,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(new HangError(`hung: no completion after ${ms} ms: ${what}`)),
      ms,
    );
    Promise.resolve()
      .then(work)
      .then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}
export interface StopBudgets {
  /** Per-operation cap, and the window for the initial inspection. */
  inspectMs: number;
  gracefulMs: number;
  forceMs: number;
  /** Reserve after the forced phase for final verification (processes, listener, child handle). */
  verifyMs: number;
}
export const STOP_BUDGETS: StopBudgets = {
  inspectMs: INSPECT_TIMEOUT_MS,
  gracefulMs: 5_000,
  forceMs: 5_000,
  verifyMs: 8_000,
};
const RELEASE_TIMEOUT_MS = 2_000;
const REMOVAL_ALLOWANCE_MS = 2_000;
/** An operation is not started with less time than this left. */
const MIN_OP_MS = 200;
export const CLEANUP_BUDGET_MS =
  STOP_BUDGETS.inspectMs +
  STOP_BUDGETS.gracefulMs +
  STOP_BUDGETS.forceMs +
  STOP_BUDGETS.verifyMs +
  RELEASE_TIMEOUT_MS +
  REMOVAL_ALLOWANCE_MS;

const LOOPBACK = new Set(["127.0.0.1", "::1"]);

/** Pure: extract the port from Chromium's DevToolsActivePort file content. */
export function parseDevToolsActivePort(content: string): number | undefined {
  const first = content.split(/\r?\n/)[0]?.trim();
  if (!first || !/^\d+$/.test(first)) return undefined;
  const port = Number(first);
  return port > 0 && port < 65536 ? port : undefined;
}

/** Locate the installed Blockbench executable (env override first, then the per-user install). */
export function findBlockbenchExecutable(
  env = process.env,
  exists: (path: string) => boolean = existsSync,
): string {
  const candidates = [
    env.BLOCKBENCH_EXE,
    env.LOCALAPPDATA &&
      join(env.LOCALAPPDATA, "Programs", "Blockbench", "Blockbench.exe"),
  ].filter((c): c is string => Boolean(c));
  const found = candidates.find((c) => exists(c));
  if (!found) {
    throw new Error(
      `Blockbench executable not found. Tried: ${candidates.join(", ") || "(none)"}`,
    );
  }
  return found;
}

/**
 * Poll until `fn` yields a value or the deadline passes. Each call to `fn` is itself bounded by
 * the time remaining, so a predicate that never settles cannot outlive the deadline.
 */
export async function waitFor<T>(
  what: string,
  fn: () => Promise<T | undefined | false> | T | undefined | false,
  timeoutMs: number,
  intervalMs = 100,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    try {
      const v = await withDeadline(fn, remaining, what);
      if (v) return v;
    } catch (e) {
      lastError = e;
    }
    await Bun.sleep(Math.min(intervalMs, Math.max(0, deadline - Date.now())));
  }
  throw new Error(
    `Timed out after ${timeoutMs} ms waiting for ${what}${lastError ? ` (last error: ${String(lastError)})` : ""}`,
  );
}

/** Pure: report the original failure and/or cleanup failures; undefined only if both are clean. */
export function combineFailures(
  primary: { failed: boolean; error?: unknown },
  cleanupFailures: string[],
): unknown | undefined {
  if (cleanupFailures.length === 0)
    return primary.failed ? primary.error : undefined;
  const cleanup = new Error(`cleanup failed: ${cleanupFailures.join("; ")}`);
  if (!primary.failed) return cleanup;
  return new AggregateError(
    [primary.error, cleanup],
    `run failed and cleanup failed: ${cleanupFailures.join("; ")}`,
  );
}

export interface Host {
  /** The disposable profile directory created for this run (and the only one it may remove). */
  profile: string;
  /** The actual spawned child handle; signalling through it can never hit a reused pid. */
  child: ReturnType<typeof Bun.spawn>;
  /** Pid + creation time of the spawned process, once looked up. */
  root?: Identity;
  /** Every process verified as owned so far, so descendants stay owned after their parent is gone. */
  known: Map<string, Identity>;
  /** Debug port, once discovered. */
  port?: number;
  /** Further loopback ports the owned tree was told to listen on (the product bridge). */
  ports?: number[];
  /** Optional request for a graceful quit (set by the body once it can make one). */
  graceful?: () => Promise<void>;
  /** Optional release of client resources, run after the host has stopped. */
  release?: () => Promise<void>;
  stderrTail: () => string;
}

/**
 * Create a unique profile under `.tmp/` and spawn the process. No inspection happens here, so the
 * returned host is always immediately cleanable. A spawn failure leaves no process, so the new
 * (empty) profile is removed directly. `leadingArgs` exist only for unit-test stand-ins.
 */
export async function launchHost(
  exe: string,
  label: string,
  extraArgs: string[] = [],
  leadingArgs: string[] = [],
  prepare?: (profile: string) => Promise<void>,
): Promise<Host> {
  await mkdir(TMP_ROOT, { recursive: true });
  const profile = await mkdtemp(join(TMP_ROOT, `${label}-`));
  let child: ReturnType<typeof Bun.spawn>;
  try {
    // Test-owned profile preparation before the editor starts (for example a pre-seeded plugin
    // permission file, which the editor reads only at startup). Never applied to another profile.
    if (prepare) await prepare(profile);
    child = Bun.spawn(
      [exe, ...leadingArgs, "--userData", profile, ...extraArgs],
      { stdout: "ignore", stderr: "pipe" },
    );
  } catch (error) {
    await rm(profile, { recursive: true, force: true });
    throw error;
  }
  let tail = "";
  void (async () => {
    const decoder = new TextDecoder();
    try {
      for await (const chunk of child.stderr as ReadableStream<Uint8Array>) {
        tail = (tail + decoder.decode(chunk)).slice(-2000);
      }
    } catch {}
  })();
  return { profile, child, known: new Map(), stderrTail: () => tail };
}

/** Look up the spawned root's pid + creation time (may throw; the caller's cleanup still works). */
export async function identifyRoot(
  host: Host,
  lookup: typeof identify = identify,
): Promise<void> {
  host.root = await lookup(host.child.pid);
}

/** True once the spawned child has exited, normally or by a signal/termination (exitCode is then null). */
export const hasExited = (child: Host["child"]): boolean =>
  child.exitCode !== null || child.signalCode !== null;

const idKey = (i: Identity) => `${i.pid}:${i.created}`;

/** Currently running owned processes; remembers each one's identity for later verification. */
export async function ownedNow(
  host: Host,
  timeoutMs = INSPECT_TIMEOUT_MS,
): Promise<ProcInfo[]> {
  const roots = [...host.known.values(), ...(host.root ? [host.root] : [])];
  const owned = selectOwned(
    await snapshotProcesses(timeoutMs),
    roots,
    host.profile,
  );
  for (const p of owned)
    host.known.set(idKey(p), { pid: p.pid, created: p.created });
  return owned;
}

/**
 * Wait for the Chromium-assigned debug port, failing promptly if the process exits first, and
 * verify the endpoint is loopback-only and listened on by the owned host. Sets `host.port`.
 */
export async function awaitDebugEndpoint(host: Host): Promise<number> {
  const portFile = join(host.profile, "DevToolsActivePort");
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  let port: number | undefined;
  while (port === undefined) {
    if (hasExited(host.child)) {
      const err = host.stderrTail().trim();
      throw new Error(
        `Blockbench exited early (code ${host.child.exitCode}) before opening a debug endpoint${err ? `; stderr: ${err}` : ""}`,
      );
    }
    if (existsSync(portFile))
      port = parseDevToolsActivePort(await Bun.file(portFile).text());
    if (port === undefined) {
      if (Date.now() >= deadline)
        throw new Error(
          `Timed out after ${STARTUP_TIMEOUT_MS} ms waiting for DevToolsActivePort`,
        );
      await Bun.sleep(100);
    }
  }
  host.port = port;
  const ownedPids = new Set((await ownedNow(host)).map((p) => p.pid));
  const listeners = await waitFor(
    `debug listener on port ${port}`,
    async () => {
      const l = (await snapshotListeners()).filter((x) => x.port === port);
      return l.length > 0 ? l : undefined;
    },
    STARTUP_TIMEOUT_MS,
  );
  for (const l of listeners) {
    if (!LOOPBACK.has(l.address))
      throw new Error(
        `debug endpoint is not loopback-only: ${l.address}:${l.port}`,
      );
    if (!ownedPids.has(l.pid))
      throw new Error(
        `debug port ${port} is listened on by pid ${l.pid}, which is not the owned host`,
      );
  }
  return port;
}

/**
 * Poll until no owned process remains (true) or the absolute `end` passes (false). A snapshot
 * that is cut short by the phase deadline means "phase exhausted", not an inspection failure;
 * a failure with time left is still thrown.
 */
async function waitNoOwned(
  host: Host,
  end: number,
  inspectMs: number,
): Promise<boolean> {
  for (;;) {
    const timeout = Math.min(inspectMs, end - Date.now());
    if (timeout < MIN_OP_MS) return false;
    try {
      if ((await ownedNow(host, timeout)).length === 0) return true;
    } catch (e) {
      if (Date.now() >= end - 50) return false;
      throw e;
    }
    await Bun.sleep(Math.max(0, Math.min(100, end - Date.now())));
  }
}

/** The profile may be removed only if it is a direct `<label>-<random>` child of `.tmp/`. */
function isDisposableProfile(profile: string): boolean {
  const abs = resolve(profile);
  return (
    dirname(abs).toLowerCase() === resolve(TMP_ROOT).toLowerCase() &&
    /^(cdp|run|standin)-[A-Za-z0-9]+$/.test(basename(abs))
  );
}

export type ShutdownMode = "graceful" | "forced" | "already-exited";

export interface StopResult {
  mode: ShutdownMode;
  elapsedMs: number;
  /** Empty only if the owned tree is gone, no debug listener remains and the profile is removed. */
  failures: string[];
}

type ChildExit = "exited" | "killed" | "running";

/**
 * Confirm the spawned child handle itself reports exit, whatever the process snapshots say.
 * It gets a short grace to report a natural exit, then is stopped through its own handle (which
 * cannot hit a reused pid). Never waits past `end`.
 */
async function confirmChildExit(host: Host, end: number): Promise<ChildExit> {
  const wait = async (ms: number) => {
    await Promise.race([
      host.child.exited,
      Bun.sleep(Math.max(0, Math.min(ms, end - Date.now()))),
    ]);
  };
  if (hasExited(host.child)) return "exited";
  await wait(500);
  if (hasExited(host.child)) return "exited";
  host.child.kill();
  await wait(2_000);
  return hasExited(host.child) ? "killed" : "running";
}

/**
 * Bounded shutdown and verified cleanup, to the composed deadlines described at the budgets.
 * Graceful first (when `host.graceful` is set; the request counts against its phase and a
 * stalled one cannot block the fallback), then forced termination of verified owned processes.
 * Cleanup counts as confirmed only when the owned tree is gone by inspection AND the spawned
 * child handle reports exit. Never throws; every problem, including inability to inspect or an
 * exhausted budget, is returned as a failure so the caller cannot go green. The profile is
 * removed only once exit is confirmed.
 */
export async function stopHost(
  host: Host,
  overrides: Partial<StopBudgets> = {},
): Promise<StopResult> {
  const b = { ...STOP_BUDGETS, ...overrides };
  const t0 = Date.now();
  const initEnd = t0 + b.inspectMs;
  const gracefulEnd = initEnd + b.gracefulMs;
  const forceEnd = gracefulEnd + b.forceMs;
  const hardEnd = forceEnd + b.verifyMs;
  /** Time for one inspection/termination: at most the per-operation cap, at most what is left. */
  const slice = (end: number, what: string) => {
    const ms = Math.min(b.inspectMs, end - Date.now());
    if (ms < MIN_OP_MS)
      throw new Error(`cleanup budget exhausted before ${what}`);
    return ms;
  };
  const failures: string[] = [];
  let mode: ShutdownMode = "graceful";
  let gone = false;
  try {
    if (
      (await ownedNow(host, slice(initEnd, "the initial inspection")))
        .length === 0
    ) {
      mode = "already-exited";
      gone = true;
    } else {
      if (host.graceful) {
        // The connection closing under the request is expected; a stalled request is abandoned.
        await withDeadline(
          host.graceful,
          Math.max(0, gracefulEnd - Date.now()),
          "graceful quit request",
        ).catch(() => {});
        gone = await waitNoOwned(host, gracefulEnd, b.inspectMs);
      }
      if (!gone) {
        mode = "forced";
        const targets = await ownedNow(
          host,
          slice(forceEnd, "forced termination"),
        );
        await forceTerminateOwned(
          targets,
          slice(forceEnd, "forced termination"),
        );
        gone = await waitNoOwned(host, forceEnd, b.inspectMs);
      }
    }
    if (gone) {
      const exit = await confirmChildExit(host, hardEnd);
      if (exit === "killed") mode = "forced";
      if (exit === "running") {
        gone = false;
        failures.push(
          `the spawned child still reports running although no owned process was found (pid ${host.child.pid})`,
        );
      }
    } else {
      const left = await ownedNow(
        host,
        slice(hardEnd, "the final process check"),
      ).then(
        (p) => p.map((x) => x.pid),
        () => undefined,
      );
      failures.push(
        left && left.length > 0
          ? `owned processes still running after forced termination: ${left.join(", ")}`
          : "owned processes not confirmed gone within the cleanup budget",
      );
    }
  } catch (e) {
    gone = false;
    failures.push(`could not verify owned processes exited: ${String(e)}`);
    if (!hasExited(host.child)) {
      // Best effort through the spawned handle (cannot hit a reused pid); the tree stays unverified.
      host.child.kill();
      await Promise.race([
        host.child.exited,
        Bun.sleep(Math.max(0, Math.min(2_000, hardEnd - Date.now()))),
      ]);
    }
  }
  if (host.port !== undefined) {
    try {
      const left = (
        await snapshotListeners(slice(hardEnd, "the debug listener check"))
      ).filter((l) => l.port === host.port);
      if (left.length > 0)
        failures.push(
          `debug port ${host.port} is still listening (pids ${left.map((l) => l.pid).join(", ")})`,
        );
    } catch (e) {
      failures.push(
        `could not verify the debug listener is gone: ${String(e)}`,
      );
    }
  }
  if (host.ports?.length) {
    try {
      const owned = new Set([...host.known.values()].map((i) => i.pid));
      const left = (
        await snapshotListeners(slice(hardEnd, "the owned listener check"))
      ).filter((l) => host.ports?.includes(l.port) && owned.has(l.pid));
      if (left.length > 0)
        failures.push(
          `owned port(s) still listening: ${left.map((l) => `${l.port} (pid ${l.pid})`).join(", ")}`,
        );
    } catch (e) {
      failures.push(`could not verify owned listeners are gone: ${String(e)}`);
    }
  }
  if (!gone) {
    failures.push(
      `profile retained (owned tree not confirmed exited): ${host.profile}`,
    );
  } else if (!isDisposableProfile(host.profile)) {
    failures.push(
      `refusing to remove a directory that is not a disposable owned profile: ${host.profile}`,
    );
  } else {
    try {
      await rm(host.profile, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
      if (existsSync(host.profile))
        failures.push(`profile still exists after removal: ${host.profile}`);
    } catch (e) {
      failures.push(`profile removal failed: ${String(e)}`);
    }
  }
  return { mode, elapsedMs: Date.now() - t0, failures };
}

export interface HostOptions {
  exe: string;
  label: string;
  args?: string[];
  /** Test seams: stand-in leading arguments, root identity lookup, and shortened budgets. */
  leadingArgs?: string[];
  /** Runs against the fresh disposable profile before the editor is spawned. */
  prepare?: (profile: string) => Promise<void>;
  lookup?: typeof identify;
  /** Test seam: shortened bound for the root identity lookup. */
  startupTimeoutMs?: number;
  stopBudgets?: Partial<StopBudgets>;
}

/**
 * Run `body` against one owned host. The host is owned from spawn onward: an exception at any
 * point after the spawn (including the root identity lookup) or a supervised hang still
 * reaches `stopHost`. The original failure and any cleanup failure are both reported, and a
 * cleanup failure fails the run even if `body` succeeded.
 */
export async function withHost<T>(
  opts: HostOptions,
  body: (host: Host) => Promise<T>,
): Promise<{ value: T; stop: StopResult }> {
  const host = await launchHost(
    opts.exe,
    opts.label,
    opts.args,
    opts.leadingArgs,
    opts.prepare,
  );
  let value: T | undefined;
  let failed = false;
  let error: unknown;
  try {
    await supervise(
      "root identity lookup",
      opts.startupTimeoutMs ?? STARTUP_TIMEOUT_MS,
      () => identifyRoot(host, opts.lookup),
    );
    // The body supervises its own steps.
    value = await body(host);
  } catch (e) {
    failed = true;
    error = e;
  }
  const stop = await stopHost(host, opts.stopBudgets);
  if (host.release) {
    await withDeadline(
      host.release,
      RELEASE_TIMEOUT_MS,
      "client release",
    ).catch(() => {});
  }
  const result = combineFailures({ failed, error }, stop.failures);
  if (result) throw result;
  return { value: value as T, stop };
}
