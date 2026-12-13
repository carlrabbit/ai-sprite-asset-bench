/**
 * Start the installed Blockbench Desktop with the dedicated interactive development profile
 * (outside the repository). Arguments are passed individually; no PATH or global changes.
 * Usage: bun run dev:launch
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { findBlockbenchExecutable } from "../integration/common";

const localAppData = process.env.LOCALAPPDATA;
if (!localAppData) throw new Error("LOCALAPPDATA is not set");
const profile = join(localAppData, "AiSpriteAssetBench", "BlockbenchDev");
await mkdir(profile, { recursive: true });
const exe = findBlockbenchExecutable();
// A direct child of this short-lived script is torn down when the script exits on Windows, so
// hand the launch to the shell (`start`), which creates an independent process.
const starter = Bun.spawn(
  ["cmd.exe", "/c", "start", "", exe, "--userData", profile],
  {
    stdout: "ignore",
    stderr: "ignore",
    stdin: "ignore",
  },
);
await starter.exited;
console.log(`started Blockbench with profile ${profile}`);
console.log(
  `plugin bundle to load: ${join(process.cwd(), "dist", "m0001_fixture.js")}`,
);
