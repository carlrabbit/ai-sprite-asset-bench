/**
 * Windows process/listener inspection and owned-process termination for the real-host suite.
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

/** Pure: the processes proven to belong to one run (root identity, exact profile argument, descendants). */
export function selectOwned(
  procs: ProcInfo[],
  root: Identity | undefined,
  profileDir: string,
): ProcInfo[] {
  const owned = new Map<number, ProcInfo>();
  for (const p of procs) {
    const isRoot = root && p.pid === root.pid && p.created === root.created;
    if (isRoot || commandLineOwnsProfile(p.commandLine, profileDir))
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

/** Run a PowerShell script; a nonzero exit is an error carrying stderr (never an empty result). */
export async function runPowerShell(script: string): Promise<string> {
  const ps = Bun.spawn(
    [
      "powershell",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `$ErrorActionPreference='Stop'; ${script}`,
    ],
    { stdout: "pipe", stderr: "pipe" },
  );
  const [stdout, stderr, code] = await Promise.all([
    new Response(ps.stdout).text(),
    new Response(ps.stderr).text(),
    ps.exited,
  ]);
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
export async function snapshotProcesses(): Promise<ProcInfo[]> {
  const out = await runPowerShell(
    "ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process | ForEach-Object { [pscustomobject]@{ pid = [int]$_.ProcessId; parentPid = [int]$_.ParentProcessId; created = $_.CreationDate.ToUniversalTime().ToString('o'); name = [string]$_.Name; commandLine = [string]$_.CommandLine } })",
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
export async function snapshotListeners(): Promise<Listener[]> {
  const out = await runPowerShell(
    "$r = @(); try { $r = @(Get-NetTCPConnection -State Listen | ForEach-Object { [pscustomobject]@{ pid = [int]$_.OwningProcess; address = [string]$_.LocalAddress; port = [int]$_.LocalPort } }) } catch { if ($_.CategoryInfo.Category -ne 'ObjectNotFound') { throw } }; ConvertTo-Json -Compress -InputObject @($r)",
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
 * Force-terminate owned processes. Each target is re-verified against a fresh snapshot
 * immediately before its kill, so a reused pid or an unrelated instance is never touched.
 * Returns the pids actually signalled.
 */
export async function forceTerminateOwned(
  root: Identity | undefined,
  profileDir: string,
): Promise<number[]> {
  const killed: number[] = [];
  for (const target of selectOwned(
    await snapshotProcesses(),
    root,
    profileDir,
  )) {
    const stillOwned = selectOwned(
      await snapshotProcesses(),
      root,
      profileDir,
    ).find((p) => p.pid === target.pid && p.created === target.created);
    if (!stillOwned) continue;
    const k = Bun.spawn(["taskkill", "/PID", String(target.pid), "/F"], {
      stdout: "ignore",
      stderr: "ignore",
    });
    await k.exited; // an already-gone process is fine; the final snapshot decides success
    killed.push(target.pid);
  }
  return killed;
}
