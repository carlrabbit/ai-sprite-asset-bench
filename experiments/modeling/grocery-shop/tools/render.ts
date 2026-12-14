/**
 * Experiment-local runner: one owned, disposable Blockbench launch (integration/host.ts), the product plugin
 * loaded programmatically (integration/context.ts), then direct plugin calls realize / describe / preview.
 * PNG bytes from the returned preview result are written to disk; request settings and result metadata are
 * logged next to them. No MCP, no UI automation, no screenshots.
 *
 * Usage (from the repository root):  bun experiments/modeling/grocery-shop/tools/render.ts <jobs.json>
 *
 * jobs.json: { "outDir": "...", "models": "experiments/.../models",
 *              "runs": [ { "target": {kind,id}, "key": "...", "entries": [...],
 *                          "previews": [ { "name": "...", "request": { mode|profile, views?, sheet?, ... } } ] } ] }
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium, type Page } from "playwright-core";
import { makeContext, op, realize } from "../../../../integration/context";
import {
  awaitDebugEndpoint,
  findBlockbenchExecutable,
  STARTUP_TIMEOUT_MS,
  waitFor,
  withHost,
} from "../../../../integration/host";
import type {
  PreviewResult,
  RealizeResult,
} from "../../../../src/plugin/operations";

interface Job {
  outDir: string;
  models: string;
  runs: {
    target: { kind: string; id: string };
    key: string;
    entries: string[];
    previews: { name: string; request: Record<string, unknown> }[];
  }[];
}

const jobFile = process.argv[2];
if (!jobFile) throw new Error("usage: bun render.ts <jobs.json>");
const job: Job = JSON.parse(await readFile(jobFile, "utf8"));
const modelsDir = resolve(job.models);
const outDir = resolve(job.outDir);
await mkdir(outDir, { recursive: true });

const snapshot: Record<string, string> = {};
for (const f of await readdir(modelsDir))
  if (f.endsWith(".voxel"))
    snapshot[f] = await readFile(join(modelsDir, f), "utf8");

const log: unknown[] = [];

await withHost(
  {
    exe: findBlockbenchExecutable(),
    label: "cdp",
    runBudgetMs: 1_800_000,
    prepare: async (profile) => {
      await writeFile(
        join(profile, "plugin_permissions.json"),
        JSON.stringify({ ai_sprite_asset_bench: { allowed: { net: true } } }),
      );
    },
    args: [
      "--remote-debugging-port=0",
      "--remote-debugging-address=127.0.0.1",
    ],
  },
  async (host) => {
    const port = await awaitDebugEndpoint(host);
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
      timeout: STARTUP_TIMEOUT_MS,
    });
    host.release = () => browser.close();
    host.graceful = async () => {
      const s = await browser.newBrowserCDPSession();
      await s.send("Browser.close");
    };
    const page: Page = await waitFor(
      "editor renderer page",
      async () => {
        for (const c of browser.contexts())
          for (const p of c.pages())
            if (await p.evaluate(() => typeof Blockbench !== "undefined").catch(() => false))
              return p;
        return undefined;
      },
      STARTUP_TIMEOUT_MS,
    );
    const ctx = await makeContext(page, host.profile);
    await ctx.ensureProduct();

    for (const run of job.runs) {
      const t0 = performance.now();
      const r = (await realize(page, {
        snapshot,
        entries: run.entries,
        target: run.target as never,
        key: run.key,
        replace: true,
      })) as RealizeResult;
      const entry: Record<string, unknown> = {
        key: run.key,
        target: run.target,
        realizeMs: Math.round(performance.now() - t0),
        realize: r.ok ? r.summary : r.failure,
      };
      log.push(entry);
      if (!r.ok) {
        console.error(`realize FAILED ${run.key}: ${JSON.stringify(r.failure).slice(0, 2000)}`);
        continue;
      }
      console.log(`realized ${run.key} in ${entry.realizeMs} ms`);
      entry.describe = await op(page, "describe", run.key);
      const pv: unknown[] = [];
      entry.previews = pv;
      for (const p of run.previews) {
        const t1 = performance.now();
        const res = (await op<PreviewResult>(page, "preview", {
          key: run.key,
          ...p.request,
        })) as PreviewResult;
        const rec: Record<string, unknown> = {
          name: p.name,
          request: p.request,
          ms: Math.round(performance.now() - t1),
        };
        pv.push(rec);
        if (!res.ok) {
          rec.failure = res.failure;
          console.error(`preview FAILED ${p.name}: ${JSON.stringify(res.failure).slice(0, 600)}`);
          continue;
        }
        const d = res.preview;
        const files: string[] = [];
        if (d.sheet?.png) {
          const f = `${p.name}.png`;
          await writeFile(join(outDir, f), Buffer.from(d.sheet.png, "base64"));
          files.push(f);
        }
        for (const v of d.views) {
          if (!v.png) continue;
          const f = `${p.name}--${v.name}.png`;
          if (!d.sheet?.png && d.views.length === 1) {
            await writeFile(join(outDir, `${p.name}.png`), Buffer.from(v.png, "base64"));
            files.push(`${p.name}.png`);
          } else {
            await writeFile(join(outDir, f), Buffer.from(v.png, "base64"));
            files.push(f);
          }
        }
        rec.files = files;
        rec.meta = {
          mode: d.mode,
          profile: d.profile,
          origin: d.origin,
          views: d.views.map((v) => ({
            name: v.name, azimuth: v.azimuth, elevation: v.elevation,
            pixelsPerUnit: v.pixelsPerUnit, width: v.width, height: v.height,
            offset: v.offset, coveredPixels: v.coveredPixels,
          })),
          sheet: d.sheet && { width: d.sheet.width, height: d.sheet.height, sheetScale: d.sheet.sheetScale },
        };
        console.log(`  preview ${p.name}: ${files.join(", ")} (${rec.ms} ms)`);
      }
    }
    await writeFile(join(outDir, "render-log.json"), JSON.stringify(log, null, 1));
    return log.length;
  },
);
console.log("done; log written to", join(outDir, "render-log.json"));
