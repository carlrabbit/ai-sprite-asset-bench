/**
 * Isolation probe: a stand-in "user session" (separate disposable profile, no debug port) runs
 * while the integration suite starts, drives and stops its own instance. The stand-in's process
 * set must be identical afterwards. A real user profile is never involved.
 * Usage: bun run prove:isolation
 */
import { join } from "node:path";
import {
  findBlockbenchExecutable,
  launchHost,
  ROOT,
  stopHost,
  waitFor,
} from "../integration/host";
import { selectOwned, snapshotProcesses } from "../integration/process";

const standIn = await launchHost(findBlockbenchExecutable(), "standin");
const ownedPids = async () =>
  selectOwned(await snapshotProcesses(), standIn.root, standIn.profile).map(
    (p) => p.pid,
  );
let ok = true;
try {
  await waitFor(
    "stand-in profile lock",
    async () => await Bun.file(join(standIn.profile, "lockfile")).exists(),
    30_000,
  );
  await Bun.sleep(3000);
  const before = await ownedPids();
  console.log(
    `stand-in up: ${before.length} processes (main pid ${standIn.child.pid})`,
  );
  const suite = Bun.spawn(["bun", "run", "test:integration"], {
    cwd: ROOT,
    stdout: "ignore",
    stderr: "ignore",
  });
  const code = await suite.exited;
  const after = await ownedPids();
  const same = JSON.stringify(before) === JSON.stringify(after);
  console.log(
    `suite exit=${code}; stand-in processes before=${before.length} after=${after.length} identical=${same}`,
  );
  ok = code === 0 && same && before.length > 0;
} finally {
  const stop = await stopHost(standIn);
  console.log(
    `stand-in stopped (${stop.mode}); cleanup failures: ${stop.failures.length}`,
  );
  for (const f of stop.failures) console.log(`  ${f}`);
  if (stop.failures.length) ok = false;
}
console.log(
  ok ? "ok: the suite did not disturb the concurrent instance" : "FAIL",
);
process.exit(ok ? 0 : 1);
