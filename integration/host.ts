/**
 * Launch, supervise and clean up one owned Blockbench instance with a disposable profile.
 * Local to the real-host suite; deliberately not a general process framework.
 */
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import {
  forceTerminateOwned,
  type Identity,
  identify,
  type Listener,
  selectOwned,
  snapshotListeners,
  snapshotProcesses,
} from "./process";

export const FIXTURE_ID = "m0001_fixture";
export const ROOT = resolve(import.meta.dir, "..");
export const TMP_ROOT = join(ROOT, ".tmp");
export const FIXTURE_BUNDLE = join(ROOT, "dist", `${FIXTURE_ID}.js`);

/** Bounds for startup/attach and shutdown. Not tuned to hide failures. */
export const STARTUP_TIMEOUT_MS = 30_000;
export const GRACEFUL_TIMEOUT_MS = 5_000;
export const FORCE_TIMEOUT_MS = 5_000;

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

/** Poll until `fn` yields a value or the deadline passes. */
export async function waitFor<T>(
  what: string,
  fn: () => Promise<T | undefined | false> | T | undefined | false,
  timeoutMs: number,
  intervalMs = 100,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) {
      lastError = e;
    }
    await Bun.sleep(intervalMs);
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
  child: ReturnType<typeof Bun.spawn>;
  /** Pid + creation time of the spawned process; undefined if it was already gone when inspected. */
  root: Identity | undefined;
  /** Debug port, once discovered. */
  port?: number;
  stderrTail: () => string;
}

/**
 * Spawn Blockbench on a new unique profile under `.tmp/`. Flags follow `--userData` so no path is
 * read as a file to open; `leadingArgs` exist only so unit tests can run a harmless stand-in.
 */
export async function launchHost(
  exe: string,
  label: string,
  extraArgs: string[] = [],
  leadingArgs: string[] = [],
): Promise<Host> {
  await mkdir(TMP_ROOT, { recursive: true });
  const profile = await mkdtemp(join(TMP_ROOT, `${label}-`));
  try {
    const child = Bun.spawn(
      [exe, ...leadingArgs, "--userData", profile, ...extraArgs],
      {
        stdout: "ignore",
        stderr: "pipe",
      },
    );
    let tail = "";
    void (async () => {
      const decoder = new TextDecoder();
      try {
        for await (const chunk of child.stderr as ReadableStream<Uint8Array>) {
          tail = (tail + decoder.decode(chunk)).slice(-2000);
        }
      } catch {}
    })();
    const root = await identify(child.pid);
    return { profile, child, root, stderrTail: () => tail };
  } catch (error) {
    await rm(profile, { recursive: true, force: true });
    throw error;
  }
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
  const owned = await ownedProcesses(host);
  const listeners = await waitFor(
    `debug listener on port ${port}`,
    async () => {
      const l = (await snapshotListeners()).filter((x) => x.port === port);
      return l.length > 0 ? l : undefined;
    },
    STARTUP_TIMEOUT_MS,
  );
  const ownedPids = new Set(owned.map((p) => p.pid));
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

async function ownedProcesses(host: Host) {
  return selectOwned(await snapshotProcesses(), host.root, host.profile);
}

async function waitNoOwned(host: Host, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if ((await ownedProcesses(host)).length === 0) return true;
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
 * Bounded shutdown and verified cleanup. Graceful first (when a `graceful` request is given),
 * force-terminating verified owned processes only as a fallback. Never throws; every problem,
 * including inability to inspect, is returned as a failure so the caller cannot go green.
 */
export async function stopHost(
  host: Host,
  graceful?: () => Promise<void>,
): Promise<StopResult> {
  const t0 = performance.now();
  const failures: string[] = [];
  let mode: ShutdownMode = "graceful";
  let gone = false;
  try {
    if ((await ownedProcesses(host)).length === 0) {
      mode = "already-exited";
      gone = true;
    } else {
      if (graceful) {
        await graceful().catch(() => {}); // the connection closing under the request is expected
        gone = await waitNoOwned(host, GRACEFUL_TIMEOUT_MS);
      }
      if (!gone) {
        mode = "forced";
        await forceTerminateOwned(host.root, host.profile);
        gone = await waitNoOwned(host, FORCE_TIMEOUT_MS);
      }
      if (!gone) {
        const left = (await ownedProcesses(host)).map((p) => p.pid);
        failures.push(
          `owned processes still running after forced termination: ${left.join(", ")}`,
        );
      }
    }
  } catch (e) {
    gone = false;
    failures.push(`could not verify owned processes exited: ${String(e)}`);
  }
  if (host.port !== undefined) {
    try {
      const left: Listener[] = (await snapshotListeners()).filter(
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
        maxRetries: 10,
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
