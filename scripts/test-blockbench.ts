/**
 * Real-host suite entry: `bun run test:integration:blockbench [group ...]`.
 * Validates the selection first (an unknown name fails before any editor is launched), builds the
 * bundles once, then runs the single Bun test file with BLOCKBENCH_GROUPS set; that test starts
 * one owned editor for all selected groups.
 */
import { parseSelection } from "../integration/selection";

let selected: string[];
try {
  selected = parseSelection(
    process.argv.slice(2),
    process.env.BLOCKBENCH_GROUPS,
  );
} catch (e) {
  console.error(String(e instanceof Error ? e.message : e));
  process.exit(2);
}
const run = (cmd: string[], env: Record<string, string> = {}) =>
  Bun.spawnSync(cmd, {
    stdout: "inherit",
    stderr: "inherit",
    env: { ...process.env, ...env },
  }).exitCode;

if (run(["bun", "run", "build"]) !== 0) process.exit(1);
console.log(`Blockbench groups: ${selected.join(", ")}`);
process.exit(
  run(["bun", "test", "tests/integration/blockbench"], {
    BLOCKBENCH_GROUPS: selected.join(","),
  }),
);
