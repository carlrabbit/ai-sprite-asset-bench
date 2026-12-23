/**
 * Focused failure probes for the real-host suite (no permanent failure-injection framework):
 *  1. A deliberately failing integration assertion makes the aggregate `bun run check` exit nonzero.
 *  2. An executable that exits immediately fails `bun run test:integration:blockbench` promptly with a
 *     diagnostic. In both cases no new disposable profile and no new Blockbench-family process
 *     may remain, judged from the filesystem and a process snapshot, not from any result file.
 * Usage: bun run prove:integration-failure
 */
import { existsSync, readdirSync } from "node:fs";
import { ROOT, TMP_ROOT } from "../src/host/host";
import { snapshotProcesses } from "../src/host/process";

const profiles = () =>
  existsSync(TMP_ROOT)
    ? readdirSync(TMP_ROOT).filter((n) => /^(cdp|run|standin)-/.test(n))
    : [];
const blockbenchPids = async () =>
  (await snapshotProcesses())
    .filter((p) => p.name.toLowerCase() === "blockbench.exe")
    .map((p) => p.pid);

let failed = false;

async function probe(
  name: string,
  cmd: string[],
  env: Record<string, string>,
  expectOutput: RegExp,
  /** A promptness bound, only where failing fast is the property under test. */
  maxSeconds?: number,
) {
  const profilesBefore = new Set(profiles());
  const pidsBefore = new Set(await blockbenchPids());
  const t0 = performance.now();
  const proc = Bun.spawn(cmd, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  const seconds = (performance.now() - t0) / 1000;
  const newProfiles = profiles().filter((p) => !profilesBefore.has(p));
  const newPids = (await blockbenchPids()).filter((p) => !pidsBefore.has(p));
  const problems: string[] = [];
  if (code === 0) problems.push("exit code was 0");
  if (!expectOutput.test(out + err))
    problems.push(`output lacks ${expectOutput}`);
  if (maxSeconds !== undefined && seconds > maxSeconds)
    problems.push(`took ${seconds.toFixed(1)}s (> ${maxSeconds}s)`);
  if (newProfiles.length)
    problems.push(`left profiles: ${newProfiles.join(", ")}`);
  if (newPids.length)
    problems.push(`left Blockbench pids: ${newPids.join(", ")}`);
  if (problems.length) failed = true;
  console.log(
    `${problems.length ? "FAIL" : "ok  "} ${name}: exit=${code} ${seconds.toFixed(1)}s${problems.length ? ` -- ${problems.join("; ")}` : ""}`,
  );
}

await probe(
  "aggregate check propagates an integration assertion failure",
  ["bun", "run", "check"],
  { M0001_INJECT_FAILURE: "1" },
  /injected failure/,
);
await probe(
  "early child exit fails promptly with a diagnostic",
  ["bun", "run", "test:integration:blockbench"],
  { BLOCKBENCH_EXE: "C:\\Windows\\System32\\ping.exe" },
  /exited early/,
  20,
);
process.exit(failed ? 1 : 0);
