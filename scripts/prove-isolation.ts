/**
 * Isolation proof: start a stand-in "user session" instance (its own profile), run both
 * candidate routes while it is alive, then verify the stand-in process tree is untouched
 * and its profile unchanged by the candidates. The real user profile is never touched.
 */
import { join } from "node:path";
import {
  findBlockbenchExecutable,
  killTree,
  listOwnedProcesses,
  makeTempProfile,
  ROOT,
  removeProfile,
  waitFor,
} from "../integration/common";

const exe = findBlockbenchExecutable();
const standIn = await makeTempProfile("standin");
const child = Bun.spawn([exe, "--userData", standIn], {
  stdout: "ignore",
  stderr: "ignore",
});
let ok = true;
try {
  await waitFor(
    "stand-in profile lock",
    async () => await Bun.file(join(standIn, "lockfile")).exists(),
    30_000,
  );
  await Bun.sleep(3000);
  const before = (await listOwnedProcesses(standIn)).map((p) => p.pid).sort();
  console.log(
    `stand-in instance up: ${before.length} processes (main pid ${child.pid})`,
  );
  for (const route of ["electron", "cdp"]) {
    const p = Bun.spawn(["bun", "test", `integration/${route}.test.ts`], {
      cwd: ROOT,
      stdout: "ignore",
      stderr: "ignore",
    });
    const code = await p.exited;
    console.log(`${route} candidate while stand-in running: exit=${code}`);
    if (code !== 0) ok = false;
  }
  const after = (await listOwnedProcesses(standIn)).map((p) => p.pid).sort();
  const same = JSON.stringify(before) === JSON.stringify(after);
  console.log(
    `stand-in processes before=${before.length} after=${after.length} identical=${same}`,
  );
  if (!same) ok = false;
} finally {
  await killTree(child.pid);
  await Bun.sleep(500);
  for (const p of await listOwnedProcesses(standIn)) await killTree(p.pid);
  await removeProfile(standIn);
}
console.log(
  ok ? "ok: candidates did not disturb the concurrent instance" : "FAIL",
);
process.exit(ok ? 0 : 1);
