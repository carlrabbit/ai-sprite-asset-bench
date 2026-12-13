/**
 * Launch, supervise and clean up one owned Blockbench instance with a disposable profile.
 * Local to the real-host suite; deliberately not a general process framework.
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

export const FIXTURE_ID = "m0001_fixture";
export const ROOT = resolve(import.meta.dir, "..");
export const TMP_ROOT = join(ROOT, ".tmp");
export const FIXTURE_BUNDLE = join(ROOT, "dist", `${FIXTURE_ID}.js`);

/**
 * Finite budgets. Startup/attach waits are each bounded by STARTUP_TIMEOUT_MS and the whole
 * startup + scenarios body by RUN_BUDGET_MS; cleanup phases by the two budgets below. The test
 * runner timeout is derived from them so it can never fire before owned cleanup has finished.
 */
export const STARTUP_TIMEOUT_MS = 30_000;
export const RUN_BUDGET_MS = 90_000;
export const GRACEFUL_TIMEOUT_MS = 5_000;
export const FORCE_TIMEOUT_MS = 5_000;
/** Worst case of stopHost: inspections (each <= INSPECT_TIMEOUT_MS), both phases, listener check, removal. */
export const CLEANUP_BUDGET_MS = 45_000;
export const TEST_TIMEOUT_MS = RUN_BUDGET_MS + CLEANUP_BUDGET_MS + 15_000;

const LOOPBACK = new Set(["127.0.0.1", "::1"]);

/** Pure: extract the port from Chromium's DevToolsActivePort file content. */
export function parseDevToolsActivePort(content: string): number | undefined {
  const first = content.split(/\r?\n/)[0]?.trim();
  if (!first || !/^\d+$/.test(first)) return undefined;
  const port = Number(first);
  return port > 0 && port < 65536 ? port : undefined;
}

/** Locate the installed Blockbench executable (env override first, then the per-user install). */
export function findBlockbenchExecutable(env = process.env): string {
  const candidates = [
    env.BLOCKBENCH_EXE,
    env.LOCALAPPDATA &&
      join(env.LOCALAPPDATA, "Programs", "Blockbench", "Blockbench.exe"),
  ].filter((c): c is string => Boolean(c));
  const found = candidates.find((c) => existsSync(c));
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
    `test failed and cleanup failed: ${cleanupFailures.join("; ")}`,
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
): Promise<Host> {
  await mkdir(TMP_ROOT, { recursive: true });
  const profile = await mkdtemp(join(TMP_ROOT, `${label}-`));
  let child: ReturnType<typeof Bun.spawn>;
  try {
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
    if (host.child.exitCode !== null) {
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

/** Poll until no owned process remains, or the absolute deadline passes (false). May throw if inspection fails. */
async function waitNoOwned(host: Host, deadline: number): Promise<boolean> {
  for (;;) {
    const remaining = deadline - Date.now();
    const timeout = Math.min(INSPECT_TIMEOUT_MS, Math.max(1_000, remaining));
    if ((await ownedNow(host, timeout)).length === 0) return true;
    if (Date.now() >= deadline) return false;
    await Bun.sleep(100);
  }
}

/** The profile may be removed only if it is a direct `<label>-<random>` child of `.tmp/`. */
function isDisposableProfile(profile: string): boolean {
  const abs = resolve(profile);
  return (
    dirname(abs).toLowerCase() === resolve(TMP_ROOT).toLowerCase() &&
    /^(cdp|standin)-[A-Za-z0-9]+$/.test(basename(abs))
  );
}

export type ShutdownMode = "graceful" | "forced" | "already-exited";

export interface StopResult {
  mode: ShutdownMode;
  elapsedMs: number;
  /** Empty only if the owned tree is gone, no debug listener remains and the profile is removed. */
  failures: string[];
}

/**
 * Bounded shutdown and verified cleanup. Graceful first (when `host.graceful` is set; the request
 * itself counts against the graceful budget and a stalled one cannot block the fallback), then
 * forced termination of verified owned processes. Never throws; every problem, including
 * inability to inspect, is returned as a failure so the caller cannot go green. The profile is
 * removed only once the owned tree (including previously verified descendants) is confirmed gone.
 */
export async function stopHost(
  host: Host,
  budgets = { gracefulMs: GRACEFUL_TIMEOUT_MS, forceMs: FORCE_TIMEOUT_MS },
): Promise<StopResult> {
  const t0 = performance.now();
  const failures: string[] = [];
  let mode: ShutdownMode = "graceful";
  let gone = false;
  try {
    if ((await ownedNow(host)).length === 0) {
      mode = "already-exited";
      gone = true;
    } else {
      if (host.graceful) {
        const deadline = Date.now() + budgets.gracefulMs;
        // The connection closing under the request is expected; a stalled request is abandoned.
        await withDeadline(
          host.graceful,
          budgets.gracefulMs,
          "graceful quit request",
        ).catch(() => {});
        gone = await waitNoOwned(host, deadline);
      }
      if (!gone) {
        mode = "forced";
        const deadline = Date.now() + budgets.forceMs;
        await forceTerminateOwned(await ownedNow(host), INSPECT_TIMEOUT_MS);
        gone = await waitNoOwned(host, deadline);
      }
      if (!gone) {
        const left = (await ownedNow(host)).map((p) => p.pid);
        failures.push(
          `owned processes still running after forced termination: ${left.join(", ")}`,
        );
      }
    }
  } catch (e) {
    gone = false;
    failures.push(`could not verify owned processes exited: ${String(e)}`);
    if (host.child.exitCode === null) {
      // Best effort through the spawned handle (cannot hit a reused pid); the tree stays unverified.
      host.child.kill();
      await Promise.race([host.child.exited, Bun.sleep(2_000)]);
    }
  }
  if (host.port !== undefined) {
    try {
      const left = (await snapshotListeners()).filter(
        (l) => l.port === host.port,
      );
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
  if (!gone) {
    failures.push(
      `profile retained (owned tree not confirmed exited): ${host.profile}`,
    );
  } else if (!isDisposableProfile(host.profile)) {
    failures.push(
      `refusing to remove a directory that is not a disposable test profile: ${host.profile}`,
    );
  } else {
    try {
      await rm(host.profile, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 200,
      });
      if (existsSync(host.profile))
        failures.push(`profile still exists after removal: ${host.profile}`);
    } catch (e) {
      failures.push(`profile removal failed: ${String(e)}`);
    }
  }
  return { mode, elapsedMs: performance.now() - t0, failures };
}

export interface HostOptions {
  exe: string;
  label: string;
  args?: string[];
  /** Test seams: stand-in leading arguments, root identity lookup, and shortened budgets. */
  leadingArgs?: string[];
  lookup?: typeof identify;
  runBudgetMs?: number;
  stopBudgets?: { gracefulMs: number; forceMs: number };
}

/**
 * Run `body` against one owned host. The host is owned from spawn onward: an exception at any
 * point after the spawn (including the root identity lookup) or an exhausted run budget still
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
  );
  let value: T | undefined;
  let failed = false;
  let error: unknown;
  try {
    await identifyRoot(host, opts.lookup);
    value = await withDeadline(
      () => body(host),
      opts.runBudgetMs ?? RUN_BUDGET_MS,
      "startup and scenarios",
    );
  } catch (e) {
    failed = true;
    error = e;
  }
  const stop = await stopHost(host, opts.stopBudgets);
  if (host.release) {
    await withDeadline(host.release, 2_000, "client release").catch(() => {});
  }
  const result = combineFailures({ failed, error }, stop.failures);
  if (result) throw result;
  return { value: value as T, stop };
}
