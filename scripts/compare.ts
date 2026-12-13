/**
 * Runs each candidate route N times sequentially from a clean starting state (fresh profile
 * per run) and prints a comparison table. Usage: bun run compare [runs=3]
 */
import { join } from "node:path";
import { formatMs, ROOT, type RunRecord } from "../integration/common";

const runs = Number(process.argv[2] ?? 3);
const out: Record<string, RunRecord[]> = { electron: [], cdp: [] };

for (const route of ["electron", "cdp"] as const) {
  for (let i = 1; i <= runs; i++) {
    const file = join(ROOT, ".tmp", "results", `compare-${route}-${i}.json`);
    const proc = Bun.spawn(["bun", "test", `integration/${route}.test.ts`], {
      cwd: ROOT,
      env: { ...process.env, M0001_RESULT_FILE: file },
      stdout: "ignore",
      stderr: "ignore",
    });
    const code = await proc.exited;
    const rec = (await Bun.file(file).json()) as RunRecord;
    rec.ok = rec.ok && code === 0;
    out[route]?.push(rec);
  }
}

const rows: string[] = [
  "route | run | ok | startup→ready | load | reload | api op | cleanup | total | leftover",
];
for (const [route, recs] of Object.entries(out)) {
  recs.forEach((r, i) => {
    const t = r.timings;
    const start =
      (t.launchAndWindow ?? t.spawnToPortFile ?? 0) +
      (t.attach ?? 0) +
      (t.editorReady ?? 0);
    rows.push(
      [
        route,
        i + 1,
        r.ok,
        formatMs(start),
        formatMs(t.pluginLoad ?? 0),
        formatMs(t.pluginReload ?? 0),
        formatMs(t.apiOperation ?? 0),
        formatMs(t.cleanup ?? 0),
        formatMs(r.totalMs),
        `${r.cleanup.leftoverProcesses}/${r.cleanup.profileRemoved ? "profile removed" : "PROFILE KEPT"}`,
      ].join(" | "),
    );
  });
}
console.log(rows.join("\n"));
await Bun.write(
  join(ROOT, ".tmp", "results", "summary.json"),
  JSON.stringify(out, null, 2),
);
process.exit(
  Object.values(out)
    .flat()
    .every((r) => r.ok)
    ? 0
    : 1,
);
