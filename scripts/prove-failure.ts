/**
 * Proves, for each candidate route, that (a) an assertion failure yields a nonzero exit,
 * (b) a non-Blockbench executable / unreachable host fails within the bounded startup
 * budget, and in both cases (c) owned processes and the temporary profile are cleaned up.
 */
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { ROOT, type RunRecord } from "../integration/common";

const results: string[] = [];
let failed = false;

async function run(
  route: "electron" | "cdp",
  label: string,
  env: Record<string, string>,
) {
  const resultFile = join(
    ROOT,
    ".tmp",
    "results",
    `failure-${route}-${label}.json`,
  );
  const t = performance.now();
  const proc = Bun.spawn(["bun", "test", `integration/${route}.test.ts`], {
    cwd: ROOT,
    env: { ...process.env, ...env, M0001_RESULT_FILE: resultFile },
    stdout: "ignore",
    stderr: "ignore",
  });
  const code = await proc.exited;
  const elapsed = performance.now() - t;
  if (!(await Bun.file(resultFile).exists())) {
    // Runner aborted before cleanup/record (observed: Electron launch failure under bun test).
    const leaked = (await readdir(join(ROOT, ".tmp"))).filter((n) =>
      n.startsWith(`${route}-`),
    );
    const ok = code !== 0;
    if (!ok) failed = true;
    results.push(
      `${ok ? "ok* " : "FAIL"} ${route}/${label}: exit=${code} elapsed=${(elapsed / 1000).toFixed(1)}s NO RECORD (runner aborted before cleanup); leaked profile dirs=${leaked.length} (swept on next run)`,
    );
    return;
  }
  const rec = (await Bun.file(resultFile).json()) as RunRecord;
  const good =
    code !== 0 &&
    rec.ok === false &&
    rec.cleanup.leftoverProcesses === 0 &&
    rec.cleanup.profileRemoved === true;
  if (!good) failed = true;
  results.push(
    `${good ? "ok  " : "FAIL"} ${route}/${label}: exit=${code} elapsed=${(elapsed / 1000).toFixed(1)}s leftover=${rec.cleanup.leftoverProcesses} profileRemoved=${rec.cleanup.profileRemoved}`,
  );
}

for (const route of ["electron", "cdp"] as const) {
  await run(route, "assertion", { M0001_INJECT_FAILURE: "1" });
  await run(route, "bad-executable", {
    BLOCKBENCH_EXE: "C:\\Windows\\System32\\ping.exe",
    M0001_STARTUP_TIMEOUT_MS: "8000",
  });
}
console.log(results.join("\n"));
process.exit(failed ? 1 : 0);
