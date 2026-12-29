// Writes the batch job file of the raster investigation and creates its output folders.
//
//   bun productions/raster_lab/batch.ts --out <new dir> --jobs <jobs.json>
//   bun run asset -- batch --file <jobs.json>

import { mkdirSync, writeFileSync } from "node:fs";
import { PLAN, profilesOf, REFERENCES } from "./plan";

const arg = (name: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  const value = i < 0 ? undefined : process.argv[i + 1];
  if (!value) throw new Error(`--${name} is required`);
  return value;
};
const out = arg("out");
const jobs = new Map<string, { asset: string; profile: string }>();
const add = (profile: string, asset: string) =>
  jobs.set(`${profile}/${asset}`, { asset, profile });
for (const scene of PLAN)
  for (const profile of profilesOf(scene))
    for (const p of scene.parts) add(profile.key, p.asset);
for (const r of REFERENCES) add(r.profile.key, r.asset);

for (const { profile } of jobs.values())
  mkdirSync(`${out}/${profile}`, { recursive: true });
writeFileSync(
  arg("jobs"),
  `${JSON.stringify(
    {
      jobs: [...jobs].map(([id, j]) => ({
        id: id.replace("/", "-"),
        args: [
          "--source",
          "productions/raster_lab/assets.ts",
          "--asset",
          j.asset,
          "--workspace",
          "productions",
          "--profile-source",
          "productions/raster_lab/profiles.ts",
          "--profile",
          j.profile,
          "--out",
          `${out}/${id}`,
        ],
      })),
    },
    null,
    1,
  )}\n`,
);
console.log(`${jobs.size} jobs`);
