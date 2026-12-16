// M0012 Step 1 research probe: one owned disposable Blockbench (existing host route) plus the
// Bun-side half of the candidate renderer (camera framing uses the product's pure camera math).

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { type GroupContext, makeContext, op } from "../../../../../integration/context";
import {
  awaitDebugEndpoint,
  findBlockbenchExecutable,
  STARTUP_TIMEOUT_MS,
  waitFor,
  withHost,
} from "../../../../../integration/host";
import { assertEditorIsolation } from "../../../../../integration/scenarios";
import type { Authored } from "../../../../../src/authoring/asset";
import { toBase64 } from "../../../../../src/authoring/wire";
import { cameraBasis, cropBounds, depthExtent, type Vec3 } from "../../../../../src/preview/camera";
import type { PreviewResult } from "../../../../../src/plugin/operations";
import { decodePng, fromBase64 } from "../../../../../tests/support/png";
import { rgb } from "./fixtures";
import { bindings, type FaceBinding, type Layer } from "./localized";
import { installM12 } from "./page";

export const OUT = join(import.meta.dir, "../results");

export async function withEditor(
  body: (ctx: GroupContext) => Promise<void>,
): Promise<string> {
  await mkdir(OUT, { recursive: true });
  const { stop } = await withHost(
    {
      exe: findBlockbenchExecutable(),
      label: "cdp",
      prepare: async (profile) => {
        await writeFile(
          join(profile, "plugin_permissions.json"),
          JSON.stringify({
            ai_sprite_asset_bench: {
              allowed: {
                net: true,
                fs: { directories: [join(profile, "m0003-artifacts")] },
              },
            },
          }),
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
        const session = await browser.newBrowserCDPSession();
        await session.send("Browser.close");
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
      await assertEditorIsolation(page, { expectedProfile: host.profile });
      const ctx = await makeContext(page, host.profile);
      await ctx.ensureProduct();
      await installM12(page);
      await body(ctx);
      await ctx.resetProjects();
    },
  );
  if (stop.failures.length) throw new Error(stop.failures.join("; "));
  return stop.mode;
}

export interface Image {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface LocalJob {
  layers: unknown[];
  bindings: FaceBinding[];
  base: Record<string, number[]>;
}

/** Serialize the localized layers, face bindings and per-box base colors for the page. */
export function localJob(a: Authored, layers: readonly Layer[]): LocalJob {
  const colors = new Map(a.plan.materials.map((m) => [m.id, rgb(m.color)]));
  const base: Record<string, number[]> = {};
  for (const inst of a.plan.instances)
    for (const part of inst.parts)
      part.boxes.forEach((b, i) => {
        base[`${inst.name}|${part.name}|${i}`] = colors.get(b.material) as number[];
      });
  return { layers: layers.map(encodeLayer), bindings: bindings(a, layers), base };
}

export function encodeLayer(l: Layer): unknown {
  const g = l.grid;
  const data = new Uint8Array(g.width * g.height * 4);
  for (let k = 0; k < g.width * g.height; k++) {
    const o = k * 4;
    if (g.marked[k] === 1) data.set([...(g.cur[k] as readonly number[]), 255], o);
    else if (g.marked[k] === 2) {
      const d = g.delta[k] as number;
      data.set([Math.abs(d), 0, 0, d >= 0 ? 128 : 64], o);
    }
  }
  return {
    origin: l.origin,
    u: l.u,
    v: l.v,
    sizeU: l.sizeU,
    sizeV: l.sizeV,
    step: l.step,
    width: g.width,
    height: g.height,
    data: toBase64(data),
  };
}

export interface View {
  azimuth: number;
  elevation: number;
  ppu: number;
  unlit: boolean;
  ambient?: number;
  lights?: [number, number, number, number][];
}

/** Candidate renderer over the selected native project, on the product's pixel lattice. */
export async function renderLocal(
  page: Page,
  job: LocalJob,
  view: View,
): Promise<Image & { offset: [number, number]; atlas: unknown; glError: number }> {
  const scene = (await page.evaluate(() => (globalThis as any).__m12.scene())) as {
    corners: Vec3[];
  }[];
  const corners = scene.flatMap((c) => c.corners);
  const basis = cameraBasis(view.azimuth, view.elevation);
  const crop = cropBounds(corners, [0, 0, 0], basis, view.ppu, 0);
  const depth = depthExtent(
    corners.map((p) => [p[0] * 16, p[1] * 16, p[2] * 16] as Vec3),
    [0, 0, 0],
    basis,
  );
  if (!crop || !depth) throw new Error("no geometry");
  const dist = depth.max + 16;
  const r = (await page.evaluate((j) => (globalThis as any).__m12.render(j), {
    ...job,
    crop,
    basis,
    ppu: view.ppu,
    near: 8,
    far: depth.max - depth.min + 24,
    position: [basis.C[0] * dist, basis.C[1] * dist, basis.C[2] * dist],
    toCamera: basis.C,
    unlit: view.unlit,
    ambient: view.ambient ?? 1,
    lights: view.lights ?? [],
  })) as { rgba: string; width: number; height: number; atlas: unknown; glError: number };
  return {
    width: r.width,
    height: r.height,
    data: fromBase64(r.rgba),
    offset: [crop.x, crop.y],
    atlas: r.atlas,
    glError: r.glError,
  };
}

/** Product preview views (the unchanged product renderer) as decoded pixels. */
export async function productViews(
  page: Page,
  request: Record<string, unknown>,
): Promise<(Image & { name: string; time: number | null; offset: readonly [number, number] })[]> {
  const r = await op<PreviewResult>(page, "preview", request);
  if (!r.ok) throw new Error(`preview: ${r.failure.code}: ${r.failure.message}`);
  return r.preview.views.map((v) => {
    const png = decodePng(fromBase64(v.png as string));
    return { name: v.name, time: v.time, offset: v.offset, width: png.width, height: png.height, data: png.data };
  });
}

/** Pixel differences between two images of one lattice. */
export function diff(a: Image, b: Image): { size: boolean; color: number; coverage: number; covered: number } {
  if (a.width !== b.width || a.height !== b.height)
    return { size: false, color: -1, coverage: -1, covered: -1 };
  let color = 0;
  let coverage = 0;
  let covered = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const ca = (a.data[i + 3] as number) > 0;
    const cb = (b.data[i + 3] as number) > 0;
    if (ca) covered++;
    if (ca !== cb) coverage++;
    else if (ca && (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2]))
      color++;
  }
  return { size: true, color, coverage, covered };
}

export async function writeDataUrl(name: string, b64: string): Promise<void> {
  await writeFile(join(OUT, name), fromBase64(b64.replace(/^data:image\/png;base64,/, "")));
}
export const writeJson = (name: string, value: unknown) =>
  writeFile(join(OUT, name), `${JSON.stringify(value, null, 2)}\n`);
