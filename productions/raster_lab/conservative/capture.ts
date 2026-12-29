// Capture the lab's assets natively with conservative coverage, in one owned disposable editor.
//
//   bun productions/raster_lab/conservative/capture.ts --lab <A2 lab productions> --out <new dir>
//     [--only <asset name regular expression>]
//
// Each asset is realized once and drawn for every variant. A variant directory holds packages in
// the existing schema 3 shape: for unrotated variants the manifest is the A2 production manifest of
// the same profile with the captured colour, depth, size and offset (boundary.png is the extra
// diagnostic image). `--lab` is the output of productions/raster_lab/batch.ts.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { localChannel } from "../../../src/cli/channel";
import {
  realizeOperation,
  releaseOperation,
} from "../../../src/cli/operations";
import { evaluateSelection } from "../../../src/cli/worker";
import {
  attachEditor,
  editorLost,
  grantPluginPermissions,
  HOST_ARGS,
  loadProductPlugin,
  verifyOwnedEditor,
} from "../../../src/host/editor";
import { findBlockbenchExecutable, withHost } from "../../../src/host/host";
import { writePng } from "../../landscape/png";
import { CANDIDATES } from "../lattice";
import { PLAN, REFERENCES } from "../plan";
import { buildLabPlugin } from "./build";
import type { Captured, CaptureView } from "./native";

export const PROFILES = ["base", "tf50", "hv05"] as const;
/** The common sampling offset of the hv05 control, in pixels. */
export const SHIFT = [0.17, 0.11] as const;
export const YAW = 17;

const candidate = (key: string) => {
  const c = CANDIDATES.find((x) => x.key === key);
  if (!c) throw new Error(key);
  return c;
};

/** Variant key `<profile>-<mode>`; `hv05-shift`, `base-yaw-<mode>` are the controls. */
function viewsFor(asset: string): CaptureView[] {
  const view = (
    profile: string,
    name: string,
    mode: CaptureView["mode"],
    more: Partial<CaptureView> = {},
  ): CaptureView => ({
    name,
    pixelsPerUnit: candidate(profile).pixelsPerUnit,
    elevation: candidate(profile).elevation,
    mode,
    ...more,
  });
  const out: CaptureView[] = [];
  // references exist per profile; parts are shared by all of them
  const only = REFERENCES.find((r) => r.asset === asset)?.profile.key;
  for (const p of PROFILES) {
    if (only && only !== p) continue;
    // `centre` validates this renderer against the production packages
    out.push(view(p, `${p}-centre`, "centre"));
    out.push(view(p, `${p}-cp`, "cp"));
    out.push(view(p, `${p}-near`, "near"));
  }
  if (!only || only === "hv05")
    out.push(view("hv05", "hv05-shift", "centre", { shift: SHIFT }));
  if (/^(part_raised_|real_cliff_a$|real_tree)/.test(asset))
    for (const mode of ["centre", "cp", "near"] as const)
      out.push(view("base", `base-yaw-${mode}`, mode, { yaw: YAW }));
  return out;
}

if (import.meta.main) {
  const arg = (name: string): string => {
    const i = process.argv.indexOf(`--${name}`);
    const value = i < 0 ? undefined : process.argv[i + 1];
    if (!value) throw new Error(`--${name} is required`);
    return resolve(value);
  };
  const lab = arg("lab");
  const out = arg("out");
  mkdirSync(out);
  const repoRoot = resolve(import.meta.dir, "../../..");

  const wanted = new Set<string>();
  for (const scene of PLAN) for (const p of scene.parts) wanted.add(p.asset);
  for (const r of REFERENCES)
    if ((PROFILES as readonly string[]).includes(r.profile.key))
      wanted.add(r.asset);
  const only = process.argv.indexOf("--only");
  const pattern = new RegExp(
    only < 0 ? "" : (process.argv[only + 1] as string),
  );
  const assets = [...wanted].filter((a) => pattern.test(a));
  const timings: Record<string, unknown>[] = [];
  const began = performance.now();

  let bundle = "";
  let exchange = "";
  await withHost(
    {
      exe: findBlockbenchExecutable(process.env),
      // the host removes only profiles with a label it knows as disposable
      label: "run",
      args: HOST_ARGS,
      prepare: async (profile) => {
        bundle = await buildLabPlugin(join(profile, "lab-plugin"));
        exchange = join(profile, "lab-data");
        await mkdir(exchange);
        await grantPluginPermissions(profile, [exchange]);
      },
    },
    async (host) => {
      const attached = await attachEditor(host);
      await verifyOwnedEditor(attached.page, host.profile);
      await loadProductPlugin(attached.page, bundle);
      const client = localChannel(
        attached.page,
        exchange,
        editorLost(host, attached),
      );
      const signal = new AbortController().signal;
      for (const [n, asset] of assets.entries()) {
        const resolved = await evaluateSelection({
          command: "produce",
          cwd: repoRoot,
          repoRoot,
          args: [
            "--source",
            "productions/raster_lab/assets.ts",
            "--asset",
            asset,
            "--workspace",
            "productions",
            "--profile-source",
            "productions/raster_lab/profiles.ts",
            "--profile",
            "base",
            "--out",
            join(out, "unused"),
          ],
        });
        if (!resolved.ok || "particles" in resolved)
          throw new Error(`${asset}: ${JSON.stringify(resolved)}`);
        const key = `lab:${asset}`;
        const t0 = performance.now();
        await realizeOperation(client, { ...resolved.realize, key }, signal);
        const realizeMs = performance.now() - t0;
        const result = (await attached.page.evaluate(
          ([k, views]) =>
            (
              globalThis as unknown as {
                ConservativeLab: {
                  capture(k: string, v: unknown): unknown;
                };
              }
            ).ConservativeLab.capture(k as string, views),
          [key, viewsFor(asset)] as const,
        )) as { cubes: number; heap: number | null; views: Captured[] };
        await releaseOperation(client, key, signal);
        for (const v of result.views) {
          const dir = join(out, v.name, asset);
          mkdirSync(dir, { recursive: true });
          const images: Record<string, string> = {
            "color.png": v.color,
            "depth.png": v.depth,
            "boundary.png": v.boundary,
          };
          for (const [file, data] of Object.entries(images))
            writePng(join(dir, file), {
              width: v.width,
              height: v.height,
              data: new Uint8Array(Buffer.from(data, "base64")),
            });
          const profile = v.name.split("-")[0] as string;
          const manifest = JSON.parse(
            readFileSync(join(lab, profile, asset, "manifest.json"), "utf8"),
          );
          manifest.sprites = [
            {
              ...manifest.sprites[0],
              colorPath: "color.png",
              depthPath: "depth.png",
              width: v.width,
              height: v.height,
              offset: v.offset,
            },
          ];
          writeFileSync(
            join(dir, "manifest.json"),
            `${JSON.stringify(manifest)}\n`,
          );
          timings.push({
            asset,
            variant: v.name,
            cubes: result.cubes,
            width: v.width,
            height: v.height,
            milliseconds: v.milliseconds,
            realizeMs,
            heap: result.heap,
          });
        }
        if (n % 10 === 0) console.log(`${n + 1}/${assets.length} ${asset}`);
      }
      // before shutdown, so a cleanup failure cannot lose them
      writeFileSync(
        join(out, "timings.json"),
        `${JSON.stringify({ totalMs: performance.now() - began, assets: assets.length, timings })}\n`,
      );
    },
  );
  console.log(`captured ${assets.length} assets`);
}
