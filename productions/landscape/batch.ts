// Writes the batch job file producing every delivered package into a new staging directory.
//
//   bun productions/landscape/batch.ts --out <staging dir> --jobs <jobs.json> [--only id,id]
//   bun run asset -- batch --file <jobs.json>
//
// `--control` writes the jobs of the disposable raster control (`seams_control.ts`) instead.

import { mkdirSync, writeFileSync } from "node:fs";
import { ENTRIES } from "./catalogue";

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : process.argv[i + 1];
};
const out = arg("out");
const jobs = arg("jobs");
if (!out || !jobs) throw new Error("--out and --jobs are required");
const only = arg("only")?.split(",");
mkdirSync(out, { recursive: true });
const control = process.argv.includes("--control");
const wanted = control
  ? ["a", "b", "c", "d"].map((v) => ({ id: `control_${v}`, family: "ground" }))
  : ENTRIES;
const source = control ? "seams_control.ts" : "assets.ts";
writeFileSync(
  jobs,
  `${JSON.stringify(
    {
      jobs: wanted
        .filter((e) => !only || only.includes(e.id))
        .map((e) => ({
          id: e.id,
          args: [
            "--source",
            `productions/landscape/${source}`,
            "--asset",
            e.id,
            "--workspace",
            "productions",
            "--profile-source",
            "productions/landscape/profiles.ts",
            "--profile",
            e.family,
            "--out",
            `${out}/${e.id}`,
          ],
        })),
    },
    null,
    1,
  )}\n`,
);
