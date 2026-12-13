/**
 * Disposable helpers shared by the two Phase A candidate routes.
 * Not a general-purpose test framework; superseded after route selection.
 */
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";

export const FIXTURE_ID = "m0001_fixture";
export const ROOT = resolve(import.meta.dir, "..");
export const FIXTURE_BUNDLE = join(ROOT, "dist", `${FIXTURE_ID}.js`);

/** Pure: extract the port from Chromium's DevToolsActivePort file content. */
export function parseDevToolsActivePort(content: string): number | undefined {
  const first = content.split(/\r?\n/)[0]?.trim();
  if (!first || !/^\d+$/.test(first)) return undefined;
  const port = Number(first);
  return port > 0 && port < 65536 ? port : undefined;
}

/** Pure: does a process command line carry exactly this profile as its userData? */
export function commandLineUsesProfile(
  commandLine: string,
  profileDir: string,
): boolean {
  const norm = (s: string) => s.replaceAll("/", "\\").toLowerCase();
  return norm(commandLine).includes(norm(profileDir));
}

/** Pure: format milliseconds for reports. */
export function formatMs(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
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

/** Create an empty, uniquely named profile directory under the repo-local .tmp directory. */
export async function makeTempProfile(label: string): Promise<string> {
  const base = join(ROOT, ".tmp");
  await mkdir(base, { recursive: true });
  await sweepStaleProfiles(base);
  return await mkdtemp(join(base, `${label}-`));
}

export async function removeProfile(dir: string): Promise<void> {
  await rm(dir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
}

export interface ProcInfo {
  pid: number;
  commandLine: string;
}

/** List Blockbench-family processes (any role) whose command line references the profile. */
export async function listOwnedProcesses(
  profileDir: string,
): Promise<ProcInfo[]> {
  const ps = Bun.spawn(
    [
      "powershell",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "Get-CimInstance Win32_Process -Filter \"Name='Blockbench.exe'\" | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress",
    ],
    { stdout: "pipe", stderr: "pipe" },
  );
  const out = (await new Response(ps.stdout).text()).trim();
  await ps.exited;
  if (!out) return [];
  const parsed = JSON.parse(out) as
    | { ProcessId: number; CommandLine: string | null }
    | { ProcessId: number; CommandLine: string | null }[];
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  return rows
    .filter(
      (r) => r.CommandLine && commandLineUsesProfile(r.CommandLine, profileDir),
    )
    .map((r) => ({ pid: r.ProcessId, commandLine: r.CommandLine ?? "" }));
}

/** Kill a process tree we own (pid obtained from our own spawn). */
export async function killTree(pid: number): Promise<void> {
  const k = Bun.spawn(["taskkill", "/PID", String(pid), "/T", "/F"], {
    stdout: "ignore",
    stderr: "ignore",
  });
  await k.exited;
}

/** Poll until predicate yields a value or the deadline passes. */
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

export interface Timings {
  [phase: string]: number;
}

export function stopwatch() {
  const t0 = performance.now();
  let last = t0;
  const marks: Timings = {};
  return {
    mark(name: string) {
      const now = performance.now();
      marks[name] = now - last;
      last = now;
    },
    total: () => performance.now() - t0,
    marks,
  };
}

export interface Listener {
  pid: number;
  address: string;
  port: number;
}

/** TCP listeners owned by the given pids (observed fact for the loopback/exposure assessment). */
export async function listListeners(pids: number[]): Promise<Listener[]> {
  if (pids.length === 0) return [];
  const ps = Bun.spawn(
    [
      "powershell",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { @(${pids.join(",")}) -contains $_.OwningProcess } | Select-Object OwningProcess,LocalAddress,LocalPort | ConvertTo-Json -Compress`,
    ],
    { stdout: "pipe", stderr: "pipe" },
  );
  const out = (await new Response(ps.stdout).text()).trim();
  await ps.exited;
  if (!out) return [];
  const parsed = JSON.parse(out);
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  return rows.map(
    (r: {
      OwningProcess: number;
      LocalAddress: string;
      LocalPort: number;
    }) => ({
      pid: r.OwningProcess,
      address: r.LocalAddress,
      port: r.LocalPort,
    }),
  );
}

export interface RunRecord {
  route: string;
  ok: boolean;
  error?: string;
  host?: unknown;
  timings: Timings;
  totalMs: number;
  listeners: Listener[];
  cleanup: { leftoverProcesses: number; profileRemoved: boolean };
}

/** Persist a run record for the comparison runner (path from M0001_RESULT_FILE, if set). */
export async function writeRecord(record: RunRecord): Promise<void> {
  const file = process.env.M0001_RESULT_FILE;
  if (!file) return;
  await mkdir(join(file, ".."), { recursive: true });
  await Bun.write(file, JSON.stringify(record, null, 2));
}

/** Bounded startup/connect budget; override to prove bounded failure behavior. */
export const STARTUP_TIMEOUT_MS = Number(
  process.env.M0001_STARTUP_TIMEOUT_MS ?? 30_000,
);

/**
 * Remove leftover profile directories from earlier aborted runs (candidates run sequentially,
 * so a directory with no owning Blockbench process is stale). Needed because `bun test` can
 * terminate before cleanup runs when Playwright's Electron launch fails (see the report).
 */
export async function sweepStaleProfiles(base: string): Promise<number> {
  let swept = 0;
  for (const entry of await readdir(base, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^(electron|cdp|standin)-/.test(entry.name))
      continue;
    const dir = join(base, entry.name);
    if ((await listOwnedProcesses(dir)).length === 0) {
      await removeProfile(dir);
      swept++;
    }
  }
  return swept;
}
