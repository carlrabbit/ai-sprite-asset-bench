/**
 * Windows process/listener inspection and owned-process termination for owned editor hosts.
 *
 * Ownership is proven, not guessed: a process is ours only if it is the spawned root (same pid
 * AND same creation time, so a reused pid never matches), carries the run's exact disposable
 * profile as a complete argument, or descends from an owned process. Command-line text that
 * merely contains the profile path never counts. Every inspection either returns a verified
 * result or throws; an inspection failure is never read as "nothing there".
 */
import { win32 } from "node:path";

export interface Identity {
  pid: number;
  /** ISO-8601 UTC creation time (fixed width, so it compares lexicographically). */
  created: string;
}

export interface ProcInfo extends Identity {
  parentPid: number;
  name: string;
  commandLine: string;
}

export interface Listener {
  pid: number;
  address: string;
  port: number;
}

/** Pure: split a Windows command line into arguments (CommandLineToArgvW rules). */
export function splitWindowsCommandLine(commandLine: string): string[] {
  const s = commandLine.trim();
  const args: string[] = [];
  let i = 0;
  // The program name has its own, simpler rule: quoted to the next quote, else to whitespace.
  if (s.startsWith('"')) {
    const end = s.indexOf('"', 1);
    args.push(s.slice(1, end === -1 ? undefined : end));
    i = end === -1 ? s.length : end + 1;
  } else {
    const m = /^\S*/.exec(s);
    args.push(m?.[0] ?? "");
    i = m?.[0].length ?? 0;
  }
  while (i < s.length) {
    while (i < s.length && /\s/.test(s[i] ?? "")) i++;
    if (i >= s.length) break;
    let arg = "";
    let inQuotes = false;
    while (i < s.length && (inQuotes || !/\s/.test(s[i] ?? ""))) {
      let backslashes = 0;
      while (s[i] === "\\") {
        backslashes++;
        i++;
      }
      if (s[i] === '"') {
        arg += "\\".repeat(Math.floor(backslashes / 2));
        if (backslashes % 2 === 1) {
          arg += '"';
        } else if (inQuotes && s[i + 1] === '"') {
          arg += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
        i++;
      } else {
        arg += "\\".repeat(backslashes);
        if (i < s.length && (inQuotes || !/\s/.test(s[i] ?? ""))) {
          arg += s[i];
          i++;
        }
      }
    }
    args.push(arg);
  }
  return args;
}

/** Pure: canonical form for comparing Windows paths (slash style, case, `.`/`..`, trailing slash). */
export function normalizePath(p: string): string {
  return win32.resolve(p).toLowerCase();
}

const PROFILE_FLAGS = ["--userData", "--user-data-dir"];

/** Pure: does this command line pass exactly `profileDir` as the user-data directory? */
export function commandLineOwnsProfile(
  commandLine: string,
  profileDir: string,
): boolean {
  const want = normalizePath(profileDir);
  const argv = splitWindowsCommandLine(commandLine).slice(1);
  return argv.some((arg, i) => {
    for (const flag of PROFILE_FLAGS) {
      if (arg === flag) {
        const value = argv[i + 1];
        if (value !== undefined && normalizePath(value) === want) return true;
      } else if (arg.startsWith(`${flag}=`)) {
        const value = arg.slice(flag.length + 1);
        if (value !== "" && normalizePath(value) === want) return true;
      }
    }
    return false;
  });
}

/**
 * Pure: the processes proven to belong to one run. Seeds are the known identities (pid + creation
 * time; the spawned root and every process verified earlier, so a descendant stays owned after its
 * parent has gone) and any process carrying the exact profile argument; owned descendants follow.
 */
export function selectOwned(
  procs: ProcInfo[],
  known: Identity[],
  profileDir: string,
): ProcInfo[] {
  const owned = new Map<number, ProcInfo>();
  for (const p of procs) {
    const isKnown = known.some(
      (k) => k.pid === p.pid && k.created === p.created,
    );
    if (isKnown || commandLineOwnsProfile(p.commandLine, profileDir))
      owned.set(p.pid, p);
  }
  for (let grew = true; grew; ) {
    grew = false;
    for (const p of procs) {
      const parent = owned.get(p.parentPid);
      if (!owned.has(p.pid) && parent && p.created >= parent.created) {
        owned.set(p.pid, p);
        grew = true;
      }
    }
  }
  return [...owned.values()].sort((a, b) => a.pid - b.pid);
}

/** Finite default for one inspection or termination subprocess. */
export const INSPECT_TIMEOUT_MS = 8_000;
/** How long a killed, timed-out subprocess gets to be reaped before we report it unstoppable. */
const REAP_TIMEOUT_MS = 2_000;

/** Test seam: how an inspection script is run (so a missing or stalled shell can be simulated). */
export const shell = {
  command: (script: string): string[] => [
    "powershell",
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    script,
  ],
};

/**
 * Await `work` for at most `ms`. A late result or rejection after the deadline is absorbed, so an
 * abandoned operation can never raise an unhandled rejection.
 */
export function withDeadline<T>(
  work: () => Promise<T> | T,
  ms: number,
  what: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`timed out after ${Math.round(ms)} ms: ${what}`)),
      Math.max(0, ms),
    );
    Promise.resolve()
      .then(work)
      .then(
        (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        (e) => {
          clearTimeout(timer);
          reject(e);
        },
      );
  });
}

/**
 * Run a command with a hard time limit. On timeout the subprocess itself is killed and reaped
 * (or reported as unstoppable); it is never merely abandoned.
 */
export async function runBounded(
  cmd: string[],
  timeoutMs: number,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const proc = Bun.spawn(cmd, {
    stdout: "pipe",
    stderr: "pipe",
    stdin: "ignore",
    // Its own console: an interrupt aimed at the CLI must cancel the run, not break into the
    // inspection that verifies its cleanup.
    windowsHide: true,
  });
  const finished = Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]).then(([stdout, stderr, code]) => ({ code, stdout, stderr }));
  finished.catch(() => {}); // absorb a late failure after a timeout
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
  });
  const first = await Promise.race([finished, expired]);
  clearTimeout(timer);
  if (first !== "timeout") return first;
  proc.kill();
  const reaped = await Promise.race([
    proc.exited.then(() => true),
    Bun.sleep(REAP_TIMEOUT_MS).then(() => false),
  ]);
  throw new Error(
    `${cmd[0]} timed out after ${timeoutMs} ms (${reaped ? "killed and reaped" : `could NOT be stopped, pid ${proc.pid}`})`,
  );
}

/** Run a PowerShell script; a nonzero exit or a timeout is an error (never an empty result). */
export async function runPowerShell(
  script: string,
  timeoutMs = INSPECT_TIMEOUT_MS,
): Promise<string> {
  const { code, stdout, stderr } = await runBounded(
    shell.command(`$ErrorActionPreference='Stop'; ${script}`),
    timeoutMs,
  );
  if (code !== 0) {
    throw new Error(
      `PowerShell inspection failed (exit ${code}): ${stderr.trim().slice(0, 500) || "(no stderr)"}`,
    );
  }
  return stdout;
}

/** Pure: parse a JSON array of row objects; anything else is malformed output, not "empty". */
export function parseRows(stdout: string, what: string): unknown[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new Error(
      `${what}: malformed output (not JSON): ${stdout.trim().slice(0, 200)}`,
    );
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`${what}: malformed output (expected a JSON array)`);
  }
  return parsed;
}

function field<T>(row: unknown, key: string, type: "number" | "string"): T {
  const v = (row as Record<string, unknown> | null)?.[key];
  if (typeof v !== type) {
    throw new Error(`malformed inspection row: "${key}" is not a ${type}`);
  }
  return v as T;
}

/** Snapshot of all processes. Throws if the inspection fails or returns malformed data. */
export async function snapshotProcesses(
  timeoutMs = INSPECT_TIMEOUT_MS,
): Promise<ProcInfo[]> {
  const out = await runPowerShell(
    "ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process | ForEach-Object { [pscustomobject]@{ pid = [int]$_.ProcessId; parentPid = [int]$_.ParentProcessId; created = $_.CreationDate.ToUniversalTime().ToString('o'); name = [string]$_.Name; commandLine = [string]$_.CommandLine } })",
    timeoutMs,
  );
  const rows = parseRows(out, "process snapshot");
  if (rows.length === 0) {
    throw new Error(
      "process snapshot: empty (this process must at least exist)",
    );
  }
  return rows.map((r) => ({
    pid: field<number>(r, "pid", "number"),
    parentPid: field<number>(r, "parentPid", "number"),
    created: field<string>(r, "created", "string"),
    name: field<string>(r, "name", "string"),
    commandLine: field<string>(r, "commandLine", "string"),
  }));
}

/** All TCP listeners. "No listeners at all" is a valid empty result; any other failure throws. */
export async function snapshotListeners(
  timeoutMs = INSPECT_TIMEOUT_MS,
): Promise<Listener[]> {
  const out = await runPowerShell(
    "$r = @(); try { $r = @(Get-NetTCPConnection -State Listen | ForEach-Object { [pscustomobject]@{ pid = [int]$_.OwningProcess; address = [string]$_.LocalAddress; port = [int]$_.LocalPort } }) } catch { if ($_.CategoryInfo.Category -ne 'ObjectNotFound') { throw } }; ConvertTo-Json -Compress -InputObject @($r)",
    timeoutMs,
  );
  return parseRows(out, "listener snapshot").map((r) => ({
    pid: field<number>(r, "pid", "number"),
    address: field<string>(r, "address", "string"),
    port: field<number>(r, "port", "number"),
  }));
}

/** Identity of a process we just spawned, or undefined if it already exited. */
export async function identify(pid: number): Promise<Identity | undefined> {
  const p = (await snapshotProcesses()).find((x) => x.pid === pid);
  return p && { pid: p.pid, created: p.created };
}

/**
 * Force-terminate already-verified owned processes, children before parents. One bounded
 * PowerShell run re-checks each target's identity (pid + creation time) immediately before its
 * own kill, so a reused pid or unrelated process is never signalled. Returns the pids killed;
 * the caller still verifies the final state.
 */
export async function forceTerminateOwned(
  targets: ProcInfo[],
  timeoutMs = INSPECT_TIMEOUT_MS,
): Promise<number[]> {
  const depth = (p: ProcInfo, seen = 0): number => {
    const parent = targets.find(
      (t) => t.pid === p.parentPid && t.created <= p.created,
    );
    return parent && seen < 64 ? 1 + depth(parent, seen + 1) : 0;
  };
  const ordered = [...targets].sort((a, b) => depth(b) - depth(a));
  if (ordered.length === 0) return [];
  for (const t of ordered) {
    if (!Number.isInteger(t.pid) || !/^[0-9T:.\-Z]+$/.test(t.created))
      throw new Error(
        `refusing to signal malformed identity ${t.pid}/${t.created}`,
      );
  }
  const list = ordered.map((t) => `@{p=${t.pid};c='${t.created}'}`).join(",");
  const out = await runPowerShell(
    `$killed = @(); foreach ($t in @(${list})) { try { $cur = Get-CimInstance Win32_Process -Filter "ProcessId=$($t.p)"; if ($cur -and $cur.CreationDate.ToUniversalTime().ToString('o') -eq $t.c) { Stop-Process -Id $t.p -Force; $killed += $t.p } } catch {} }; ConvertTo-Json -Compress -InputObject @($killed)`,
    timeoutMs,
  );
  return parseRows(out, "termination result").filter(
    (x): x is number => typeof x === "number",
  );
}
