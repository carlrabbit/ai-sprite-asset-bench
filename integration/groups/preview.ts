/**
 * preview: the deterministic offscreen color preview rendered inside the editor. Decoded PNG
 * pixels are compared with independent analytic oracles (tests/fixtures/preview/seed.ts), never
 * with the renderer's own output.
 */
import { expect } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ROOT } from "../../src/host/host";
import type {
  PreviewData,
  PreviewResult,
  PreviewView,
} from "../../src/plugin/operations";
import {
  BLOCK_COLORS,
  type BlockMap,
  FLAT_MAPS,
  previewSeed,
} from "../../tests/fixtures/preview/seed";
import { exampleBundle } from "../../tests/fixtures/realization/example";
import {
  type Decoded,
  decodePng,
  fromBase64,
  hexRgb,
  must,
  pixelAt,
} from "../../tests/support/png";
import { type GroupContext, op, realizeOk } from "../context";

const ASSET = { kind: "asset", id: "preview.ts#shape" } as const;
const PAIR = { kind: "composition", id: "preview.ts#rotated_pair" } as const;

export async function realizeSeed(
  ctx: GroupContext,
  target: { kind: "asset" | "composition"; id: string; pose?: string } = ASSET,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const r = await realizeOk(ctx.page, {
    bundle: previewSeed(),
    target,
    ...extra,
  } as never);
  return r.summary.key;
}

export async function previewOk(
  ctx: GroupContext,
  req: Record<string, unknown>,
): Promise<PreviewData> {
  const r = await op<PreviewResult>(ctx.page, "preview", req);
  if (!r.ok)
    throw new Error(
      `preview failed: ${r.failure.phase} ${r.failure.code}: ${r.failure.message}`,
    );
  return r.preview;
}

export const decodeView = (v: { png?: string }): Decoded => {
  if (!v.png) throw new Error("view has no png");
  return decodePng(fromBase64(v.png));
};

/** Compare a decoded view with an independent block map (4x4-pixel blocks, +-tol per channel). */
export function expectBlockMap(
  img: Decoded,
  map: BlockMap,
  block: number,
  tol = 0,
  label = "",
): void {
  expect(img.width, `${label} width`).toBe((map.rows[0]?.length ?? 0) * block);
  expect(img.height, `${label} height`).toBe(map.rows.length * block);
  map.rows.forEach((row, by) => {
    [...row].forEach((ch, bx) => {
      // Interior samples: away from block edges.
      for (const [dx, dy] of [
        [1, 1],
        [block - 2, 1],
        [1, block - 2],
        [block - 2, block - 2],
        [Math.floor(block / 2), Math.floor(block / 2)],
      ] as const) {
        const p = pixelAt(img, bx * block + dx, by * block + dy);
        if (ch === ".") {
          expect(p, `${label} block ${bx},${by} must be transparent`).toEqual([
            0, 0, 0, 0,
          ]);
        } else {
          const want = hexRgb(BLOCK_COLORS[ch] as string);
          expect(p[3], `${label} block ${bx},${by} alpha`).toBe(255);
          for (let c = 0; c < 3; c++)
            expect(
              Math.abs((p[c] as number) - (want[c] as number)),
              `${label} block ${bx},${by} channel ${c}: ${p} vs ${want}`,
            ).toBeLessThanOrEqual(tol);
        }
      }
    });
  });
  // Binary alpha, zero RGB where uncovered, over the whole image.
  for (let i = 0; i < img.width * img.height; i++) {
    const a = img.data[i * 4 + 3] as number;
    expect(a === 0 || a === 255, `${label} alpha is binary`).toBe(true);
    if (a === 0)
      expect([
        img.data[i * 4],
        img.data[i * 4 + 1],
        img.data[i * 4 + 2],
      ]).toEqual([0, 0, 0]);
  }
}

/** Page globals of the lost-context scenario. */
interface ContextSpy {
  __contexts: WebGL2RenderingContext[];
  __restoreGetContext(): void;
}

export async function preview(ctx: GroupContext): Promise<void> {
  const { page } = ctx;
  await previewLighting(ctx);
  await previewPose(ctx);

  await ctx.scenario(
    "preview",
    "flat profile views match the independent block maps exactly",
    async () => {
      const key = await realizeSeed(ctx);
      for (const profile of ["flat", "top", "bottom"]) {
        const data = await previewOk(ctx, { key, profile, sheet: false });
        expect(data.colorOnly).toBe(true);
        for (const v of data.views) {
          const map = FLAT_MAPS[`${profile}/${v.name}`];
          expect(map, `oracle for ${profile}/${v.name}`).toBeDefined();
          const img = decodeView(v);
          expect([v.width, v.height]).toEqual([img.width, img.height]);
          expect(v.offset).toEqual(map?.offset as [number, number]);
          expect(v.pixelsPerUnit).toBe(4);
          expectBlockMap(img, map as BlockMap, 4, 0, `${profile}/${v.name}`);
        }
      }
      // Representative inspection artifacts, kept (ignored by Git) for the owner's visual review.
      const artifacts = join(ROOT, ".tmp", "m0004-artifacts");
      await mkdir(artifacts, { recursive: true });
      const flat = await previewOk(ctx, {
        key,
        profile: "flat",
        sheetScale: 8,
      });
      await writeFile(
        join(artifacts, "seed-flat-sheet.png"),
        fromBase64(flat.sheet?.png as string),
      );
      const orient = await previewOk(ctx, { key, mode: "orientation" });
      await writeFile(
        join(artifacts, "seed-orientation-sheet.png"),
        fromBase64(orient.sheet?.png as string),
      );
      const lit = await previewOk(ctx, {
        key,
        profile: "world_lit",
        sheetScale: 8,
      });
      await writeFile(
        join(artifacts, "seed-world-lit-sheet.png"),
        fromBase64(lit.sheet?.png as string),
      );
    },
  );

  await ctx.scenario(
    "preview",
    "views keep declaration order, subsets never change angle or scale, depth profiles stay color only",
    async () => {
      const key = await realizeSeed(ctx);
      const sub = await previewOk(ctx, {
        key,
        profile: "flat",
        views: ["back", "front"],
        sheet: false,
      });
      expect(sub.views.map((v) => [v.index, v.name, v.azimuth])).toEqual([
        [0, "front", 0],
        [2, "back", 180],
      ]);
      expect(sub.views.every((v) => v.pixelsPerUnit === 4)).toBe(true);
      expect(sub.warnings.some((w) => w.code === "preview.color-only")).toBe(
        true,
      );
      expect(sub.profile?.channels).toEqual(["color", "depth"]);
      const lit = await previewOk(ctx, { key, profile: "top", sheet: false });
      expect(lit.warnings.some((w) => w.code === "preview.color-only")).toBe(
        false,
      );
      const bad = await op<PreviewResult>(page, "preview", {
        key,
        profile: "flat",
        views: ["front", "nope"],
      });
      expect(bad.ok).toBe(false);
      if (!bad.ok) expect(bad.failure.code).toBe("preview.unknown-view");
      const unknown = await op<PreviewResult>(page, "preview", {
        key,
        profile: "ghost",
      });
      expect(unknown.ok).toBe(false);
      if (!unknown.ok)
        expect(unknown.failure.code).toBe("preview.unknown-target");
    },
  );
}

// ---- lighting -----------------------------------------------------------------------------------

/** Expected block maps (R/G/B authored colors, K lit-to-zero) for the asymmetric shape per view. */
const SHAPE_MASK: Record<string, { rows: string[]; offset: [number, number] }> =
  {
    front: { rows: ["G.", "RB"], offset: [0, -8] },
    left: { rows: [".G", "BR"], offset: [-8, -8] },
    back: { rows: [".G", "RR"], offset: [-8, -8] },
    right: { rows: ["G.", "RB"], offset: [0, -8] },
  };
const toBlack = (rows: string[]): string[] =>
  rows.map((r) => r.replace(/[RGB]/g, "K"));

export async function previewLighting(ctx: GroupContext): Promise<void> {
  const { page } = ctx;

  await ctx.scenario(
    "preview",
    "lighting spaces: world, camera and asset lights give the documented contrasts",
    async () => {
      const key = await realizeSeed(ctx);
      const view = async (profile: string) =>
        new Map(
          (await previewOk(ctx, { key, profile, sheet: false })).views.map(
            (v) => [v.name, decodeView(v)] as const,
          ),
        );
      // world light +Z: faces seen from +Z are fully lit, the others get no directional light.
      const world = await view("world_lit");
      expectBlockMap(
        world.get("front") as Decoded,
        { ...must(SHAPE_MASK.front), rows: must(SHAPE_MASK.front).rows },
        4,
        1,
        "world front",
      );
      for (const n of ["left", "back", "right"])
        expectBlockMap(
          world.get(n) as Decoded,
          {
            rows: toBlack(must(SHAPE_MASK[n]).rows),
            offset: must(SHAPE_MASK[n]).offset,
          },
          4,
          0,
          `world ${n} (unlit faces, alpha stays 255)`,
        );
      // camera light +Z is toward the camera in every view: every view shows authored colors.
      const camera = await view("camera_lit");
      for (const n of Object.keys(SHAPE_MASK))
        expectBlockMap(
          camera.get(n) as Decoded,
          SHAPE_MASK[n] as BlockMap,
          4,
          1,
          `camera ${n}`,
        );
      // a standalone asset has identity root orientation: asset space equals world space.
      const asset = await view("asset_lit");
      expectBlockMap(
        asset.get("front") as Decoded,
        SHAPE_MASK.front as BlockMap,
        4,
        1,
        "asset front",
      );
      expectBlockMap(
        asset.get("back") as Decoded,
        {
          rows: toBlack(must(SHAPE_MASK.back).rows),
          offset: must(SHAPE_MASK.back).offset,
        },
        4,
        0,
        "asset back",
      );
    },
  );

  await ctx.scenario(
    "preview",
    "asset-space light follows each instance's evaluated root orientation in a composition",
    async () => {
      const key = await realizeSeed(ctx, PAIR);
      const front = async (profile: string) =>
        decodeView(
          (
            await previewOk(ctx, {
              key,
              profile,
              views: ["front"],
              sheet: false,
            })
          ).views[0] as { png: string },
        );
      // a occupies x 0..2, b (rotated 180 about Y at x=5) occupies x 3..5; common origin, no per-instance fit.
      const flat = await front("camera_lit");
      expectBlockMap(
        flat,
        { rows: ["G...G", "RB.RR"], offset: [0, -8] },
        4,
        1,
        "pair camera_lit",
      );
      const worldLit = await front("world_lit");
      expectBlockMap(
        worldLit,
        { rows: ["G...G", "RB.RR"], offset: [0, -8] },
        4,
        1,
        "pair world_lit",
      );
      // asset-lit: a (identity) keeps +Z light; b's root orientation turns it to -Z, so the +Z faces we see are dark.
      const assetLit = await front("asset_lit");
      expectBlockMap(
        assetLit,
        { rows: ["G...K", "RB.KK"], offset: [0, -8] },
        4,
        1,
        "pair asset_lit",
      );
      // the same b faces are lit from behind: view from the back, asset light now reaches them.
      const back = decodeView(
        (
          await previewOk(ctx, {
            key,
            profile: "asset_lit",
            views: ["back"],
            sheet: false,
          })
        ).views[0] as { png: string },
      );
      // back view mirrors x: b (x 3..5) appears on the left at columns 0..1; a on the right.
      const lit = (x: number, y: number) => pixelAt(back, x, y);
      expect(lit(2, 6)[3]).toBe(255);
      const dark: number[] = [0, 0, 0, 255];
      // a (seen from -Z faces, world light +Z, normal -Z): dark. b (light -Z): lit.
      expect([...lit(18, 6)]).toEqual(dark);
      expect(lit(2, 6)[0] + lit(2, 6)[1] + lit(2, 6)[2]).toBeGreaterThan(60);
    },
  );

  await ctx.scenario(
    "preview",
    "partial ambient and directional light follow the documented linear-light Lambert formula",
    async () => {
      const { shade } = await import("../../src/preview/lighting");
      const key = await realizeSeed(ctx);
      const dim = new Map(
        (await previewOk(ctx, { key, profile: "dim", sheet: false })).views.map(
          (v) => [v.name, decodeView(v)] as const,
        ),
      );
      // front faces: factor 0.25 + 0.5; back faces: 0.25.
      const front = pixelAt(dim.get("front") as Decoded, 2, 6);
      const want = shade(hexRgb("#C04020"), 0.75);
      for (let c = 0; c < 3; c++)
        expect(
          Math.abs((front[c] as number) - (want[c] as number)),
        ).toBeLessThanOrEqual(1);
      const back = pixelAt(dim.get("back") as Decoded, 6, 6); // red block (right column of back view, bottom row)
      const wantBack = shade(hexRgb("#C04020"), 0.25);
      for (let c = 0; c < 3; c++)
        expect(
          Math.abs((back[c] as number) - (wantBack[c] as number)),
        ).toBeLessThanOrEqual(1);
      expect(back[3]).toBe(255);
    },
  );

  await ctx.scenario(
    "preview",
    "a profile with more than eight lights uses every light (no fixed quota)",
    async () => {
      const { shade } = await import("../../src/preview/lighting");
      const key = await realizeSeed(ctx);
      const many = new Map(
        (
          await previewOk(ctx, { key, profile: "many", sheet: false })
        ).views.map((v) => [v.name, decodeView(v)] as const),
      );
      // Ten lights: eight of 0.05 toward +Z, a ninth of 0.03 (beyond a quota of eight), and one from
      // behind that cannot light the front faces. Front factor 0.1 + 0.4 + 0.03 = 0.53 (0.50 if
      // only the first eight counted); back faces see only the 0.2 light: 0.1 + 0.2 = 0.30.
      const front = pixelAt(many.get("front") as Decoded, 2, 6);
      const want = shade(hexRgb("#C04020"), 0.53);
      const eight = shade(hexRgb("#C04020"), 0.5);
      expect((want[0] as number) - (eight[0] as number)).toBeGreaterThanOrEqual(
        2,
      );
      for (let c = 0; c < 3; c++)
        expect(
          Math.abs((front[c] as number) - (want[c] as number)),
        ).toBeLessThanOrEqual(1);
      const back = pixelAt(many.get("back") as Decoded, 6, 6);
      const wantBack = shade(hexRgb("#C04020"), 0.3);
      for (let c = 0; c < 3; c++)
        expect(
          Math.abs((back[c] as number) - (wantBack[c] as number)),
        ).toBeLessThanOrEqual(1);
      expect(front[3]).toBe(255);
    },
  );

  void page;
}

// ---- pose, orientation, IK, isolation --------------------------------------------------------------

interface NativeState {
  selected: string;
  projects: [string, boolean, string, string][];
  selection: string[];
  camera: number[];
  sceneChildren: number;
  cubePositions: Record<string, number[]>;
}

// biome-ignore lint/suspicious/noExplicitAny: Blockbench host globals are navigated loosely
type HostAny = any;

async function nativeState(
  ctx: GroupContext,
  cubePrefix = "",
): Promise<NativeState> {
  return await ctx.page.evaluate((prefix) => {
    const g = globalThis as unknown as Record<string, HostAny>;
    const cubePositions: Record<string, number[]> = {};
    for (const c of g.Cube.all as HostAny[]) {
      if (!c.name.startsWith(prefix)) continue;
      g.Canvas.scene.updateMatrixWorld(true);
      const m = c.mesh.matrixWorld.elements as number[];
      cubePositions[c.name] = [
        m[12],
        m[13],
        m[14],
        m[0],
        m[5],
        m[10],
      ] as number[];
    }
    return {
      selected: g.Project?.uuid ?? "",
      projects: g.ModelProject.all.map((p: HostAny) => [
        p.uuid,
        p.saved,
        p.name,
        p.save_path,
      ]),
      selection: g.Outliner.selected.map((n: HostAny) => n.uuid),
      camera: g.Preview.selected.camera.position.toArray(),
      sceneChildren: g.Canvas.scene.children.length,
      cubePositions,
    };
  }, cubePrefix);
}

const sameState = (a: NativeState, b: NativeState): void => {
  expect(b.selected).toBe(a.selected);
  expect(b.projects).toEqual(a.projects);
  expect(b.selection).toEqual(a.selection);
  // The editor's own orbit controls re-derive the camera position every frame (float noise ~1e-14).
  for (const [i, v] of b.camera.entries())
    expect(Math.abs(v - (a.camera[i] as number))).toBeLessThan(1e-9);
  expect(b.sceneChildren).toBe(a.sceneChildren);
  expect(b.cubePositions).toEqual(a.cubePositions);
};

export async function previewPose(ctx: GroupContext): Promise<void> {
  const { page } = ctx;

  await ctx.scenario(
    "preview",
    "a named pose keeps the registration; orientation previews render rest and put the pose back",
    async () => {
      const key = await realizeSeed(ctx, { ...ASSET, pose: "shifted" });
      const posed = await previewOk(ctx, {
        key,
        profile: "flat",
        views: ["front"],
        sheet: false,
      });
      expect(posed.pose).toBe("preview.ts#shifted");
      expect(posed.rest).toBe(false);
      const v = posed.views[0] as PreviewView;
      // Same mask, x offset increased by 4 pixels (1 unit): not silently recentered.
      expect(v.offset).toEqual([4, -8]);
      expectBlockMap(
        decodeView(v),
        FLAT_MAPS["flat/front"] as BlockMap,
        4,
        0,
        "posed front",
      );

      const before = await nativeState(ctx, "shape/");
      const orient = await previewOk(ctx, {
        key,
        mode: "orientation",
        pixelsPerUnit: 4,
      });
      expect(orient.rest).toBe(true);
      expect(orient.pose).toBeNull();
      expect(orient.profile).toBeUndefined();
      expect(orient.views.map((x) => x.name)).toEqual([
        "front",
        "left",
        "back",
        "right",
      ]);
      for (const x of orient.views) {
        const map = FLAT_MAPS[`flat/${x.name}`] as BlockMap;
        expect(x.offset).toEqual(map.offset as [number, number]);
        expectBlockMap(decodeView(x), map, 4, 0, `orientation ${x.name}`);
      }
      // The pose is back, bit for bit, and nothing else changed.
      sameState(before, await nativeState(ctx, "shape/"));
      const again = await previewOk(ctx, {
        key,
        profile: "flat",
        views: ["front"],
        sheet: false,
      });
      expect((again.views[0] as PreviewView).offset).toEqual([4, -8]);
      const list = await op<{
        projects: { key: string | null; pose: string | null }[];
      }>(page, "listProjects");
      expect(list.projects.find((p) => p.key === key)?.pose).toBe(
        "preview.ts#shifted",
      );
    },
  );

  await ctx.scenario(
    "preview",
    "orientation mode is independent of profiles, defaults to 64 px/unit and refuses compositions",
    async () => {
      const key = await realizeSeed(ctx);
      const o = await previewOk(ctx, { key, mode: "orientation" });
      expect(
        o.views.map((x) => [x.width, x.height, x.offset, x.pixelsPerUnit]),
      ).toEqual([
        [128, 128, [0, -128], 64],
        [128, 128, [-128, -128], 64],
        [128, 128, [-128, -128], 64],
        [128, 128, [0, -128], 64],
      ]);
      expect(o.sheet?.sheetScale).toBe(1);
      expect(o.sheet?.cells.map((c) => c.label)).toEqual([
        "FRONT 0",
        "LEFT 90",
        "BACK 180",
        "RIGHT 270",
      ]);
      const withProfile = await op<PreviewResult>(page, "preview", {
        key,
        mode: "orientation",
        profile: "flat",
      });
      expect(withProfile.ok).toBe(false);
      const pair = await realizeSeed(ctx, PAIR);
      const refused = await op<PreviewResult>(page, "preview", {
        key: pair,
        mode: "orientation",
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok)
        expect(refused.failure.code).toBe("preview.orientation-requires-asset");
      const scaled = await previewOk(ctx, {
        key,
        mode: "orientation",
        pixelsPerUnit: 4,
        sheet: true,
        sheetScale: 3,
        views: ["right"],
      });
      expect(scaled.sheet?.sheetScale).toBe(3);
      expect(scaled.views[0]?.pixelsPerUnit).toBe(4);
      expect(scaled.views[0]?.width).toBe(8);
    },
  );

  await ctx.scenario(
    "preview",
    "oblique views project known points onto the documented pixel lattice",
    async () => {
      const { cameraBasis, project } = await import("../../src/preview/camera");
      const key = await realizeSeed(ctx);
      const data = await previewOk(ctx, {
        key,
        profile: "oblique",
        sheet: false,
      });
      expect(data.views.map((v) => [v.name, v.azimuth])).toEqual([
        ["iso", 45],
        ["quarter", 30],
      ]);
      for (const v of data.views) {
        const img = decodeView(v);
        const basis = cameraBasis(v.azimuth, 30);
        // Center of the green cube's top face (0.5, 2, 0.5): visible from above; flat authored color.
        const q = project([0.5, 2, 0.5], [0, 0, 0], basis, 8);
        const px = Math.floor(q.x - v.offset[0]);
        const py = Math.floor(q.y - v.offset[1] + 0.0);
        const p = pixelAt(img, px, py - 1);
        expect(
          p.slice(0, 3),
          `${v.name} green top face at ${px},${py}`,
        ).toEqual(hexRgb("#20A040"));
      }
    },
  );

  await ctx.scenario(
    "preview",
    "an IK-posed composition renders the solved native geometry, not the FK plan",
    async () => {
      const { ikSeed } = await import("../../tests/fixtures/realization/seeds");
      const { planRealization } = await import("../../src/realize/plan");
      const { compileBundle } = await import("../../src/domain");
      const { apply } = await import("../../src/realize/frames");
      const { cameraBasis, project } = await import("../../src/preview/camera");
      // Only the gold hand tip is kept: its minimum corner is the hand pivot, i.e. the IK end point.
      const snapshot = ikSeed();
      for (const d of snapshot.declarations)
        if (d.kind === "appearance")
          d.layers = d.layers.filter((l) => l.name !== "body");
      snapshot.declarations.push({
        kind: "production",
        id: "ik.ts#fine",
        projection: "orthographic",
        elevation: 0,
        directions: 4,
        pixelsPerUnit: 32,
        fps: 10,
        depthRange: [-8, 8],
        channels: ["color"],
      });
      const r = await realizeOk(page, {
        bundle: snapshot,
        target: { kind: "composition", id: "asset_scene" },
      });
      const out = await previewOk(ctx, {
        key: r.summary.key,
        profile: "fine",
        views: ["front"],
        sheet: false,
      });
      const view = out.views[0] as PreviewView;
      const img = decodeView(view);
      const gold = hexRgb("#D9A441");
      let minX = 1e9,
        minY = 1e9,
        maxX = -1e9,
        maxY = -1e9,
        n = 0;
      for (let y = 0; y < img.height; y++)
        for (let x = 0; x < img.width; x++) {
          const p = pixelAt(img, x, y);
          if (p[3] === 0) continue;
          expect(p.slice(0, 3)).toEqual(gold);
          n++;
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
      expect(n).toBeGreaterThan(0);
      // Independent target: asset-space IK target (1,2,1) through the instance placement (4,0,3), rot 0 0 90.
      const compiled = compileBundle(snapshot);
      if (!compiled.ok) throw new Error("seed does not compile");
      const planned = planRealization(compiled.model, {
        kind: "composition",
        id: "asset_scene",
      });
      if (!planned.ok) throw new Error("seed does not plan");
      const inst = must(planned.plan.instances[0]);
      const target = apply(inst.placementFrame, [1, 2, 1]);
      expect(target.map((c) => Math.round(c * 1e6) / 1e6)).toEqual([2, 1, 4]);
      const basis = cameraBasis(0, 0);
      const t = project(target, [0, 0, 0], basis, 32);
      const tx = (t.x - view.offset[0]) as number;
      const ty = (t.y - view.offset[1]) as number;
      // The pivot is a corner of the gold cube: it lies on the covered pixels' bounding box (1 px tolerance).
      expect(tx).toBeGreaterThanOrEqual(minX - 1);
      expect(tx).toBeLessThanOrEqual(maxX + 2);
      expect(ty).toBeGreaterThanOrEqual(minY - 1);
      expect(ty).toBeLessThanOrEqual(maxY + 2);
      // The FK (pre-IK) hand position is far from it and carries no gold.
      const fkHand = apply(
        inst.placementFrame,
        must(inst.bones.find((b) => b.name === "hand")).frame.t,
      );
      const f = project(fkHand, [0, 0, 0], basis, 32);
      const fx = Math.round((f.x - view.offset[0]) as number);
      const fy = Math.round((f.y - view.offset[1]) as number);
      expect(Math.hypot(f.x - t.x, f.y - t.y)).toBeGreaterThan(24);
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++) {
          const x = fx + dx;
          const y = fy + dy;
          if (x >= 0 && y >= 0 && x < img.width && y < img.height)
            expect(
              pixelAt(img, x, y)[3],
              `no gold at the FK pivot (${x},${y})`,
            ).toBe(0);
        }
    },
  );

  await ctx.scenario(
    "preview",
    "preview leaves viewport, selection, other projects and pose untouched and does not depend on the viewport",
    async () => {
      const key = await realizeSeed(ctx, { ...ASSET, pose: "shifted" });
      // An unrelated, selected project with a cube; the owned project is NOT the selected one.
      await page.evaluate(() => {
        newProject(Formats.free as ModelFormat);
        if (Project) Project.name = "unrelated";
        const c = new Cube({
          name: "unrelated_cube",
          from: [0, 0, 0],
          to: [4, 4, 4],
        }).init();
        c.select();
      });
      const state = () => nativeState(ctx, "");
      const before = await state();
      expect(before.selected).not.toBe("");
      const a = await previewOk(ctx, { key, profile: "flat" });
      sameState(before, await state());
      // Perturb the visible viewport and selection; the rendering must not care.
      await page.evaluate(() => {
        const cam = Preview.selected.camera;
        cam.position.set(123, 45, 67);
        cam.updateProjectionMatrix();
      });
      const perturbed = await state();
      const b = await previewOk(ctx, { key, profile: "flat" });
      sameState(perturbed, await state());
      expect(b.views.map((v) => v.png)).toEqual(a.views.map((v) => v.png));
      expect(b.sheet?.png).toBe(a.sheet?.png as string);
      // The unrelated project never appears in the image: all covered pixels are shape colors.
      const allowed = new Set(["192,64,32", "32,160,64", "32,64,192"]);
      for (const v of b.views) {
        const img = decodeView(v);
        for (let i = 0; i < img.width * img.height; i++)
          if (img.data[i * 4 + 3] === 255)
            expect(
              allowed.has(
                `${img.data[i * 4]},${img.data[i * 4 + 1]},${img.data[i * 4 + 2]}`,
              ),
            ).toBe(true);
      }
    },
  );

  await ctx.scenario(
    "preview",
    "a failure at the render boundary restores the posed project and reports no false success",
    async () => {
      const key = await realizeSeed(ctx, { ...ASSET, pose: "shifted" });
      const before = await nativeState(ctx, "shape/");
      // Orientation re-lays the project out at rest, then the renderer refuses the oversized request.
      const failed = await op<PreviewResult>(page, "preview", {
        key,
        mode: "orientation",
        pixelsPerUnit: 1e7,
      });
      expect(failed.ok).toBe(false);
      if (!failed.ok) expect(failed.failure.code).toBe("preview.too-large");
      sameState(before, await nativeState(ctx, "shape/"));
      // A failure inside the temporary rest transition itself, after the native layout was already
      // rewritten: Canvas.updateAll runs once for real and then fails (restored in finally).
      await page.evaluate(() => {
        const g = globalThis as unknown as Record<string, HostAny>;
        const original = g.Canvas.updateAll;
        (globalThis as Record<string, unknown>).__restoreUpdateAll = () => {
          g.Canvas.updateAll = original;
        };
        g.Canvas.updateAll = function (this: unknown, ...args: unknown[]) {
          g.Canvas.updateAll = original;
          original.apply(this, args);
          throw new Error("injected failure after the rest layout was applied");
        };
      });
      let partial: PreviewResult;
      try {
        partial = await op<PreviewResult>(page, "preview", {
          key,
          mode: "orientation",
          pixelsPerUnit: 4,
        });
      } finally {
        await page.evaluate(() =>
          (
            globalThis as unknown as { __restoreUpdateAll?: () => void }
          ).__restoreUpdateAll?.(),
        );
      }
      expect(partial.ok).toBe(false);
      if (!partial.ok) {
        expect(partial.failure.code).toBe("preview.failed");
        expect(partial.failure.message).toContain("injected failure");
      }
      sameState(before, await nativeState(ctx, "shape/"));
      const bad = await op<PreviewResult>(page, "preview", {
        key: "asset:nope",
      });
      expect(bad.ok).toBe(false);
      if (!bad.ok) expect(bad.failure.code).toBe("lifecycle.unknown-key");
      const ok = await previewOk(ctx, {
        key,
        profile: "flat",
        views: ["front"],
        sheet: false,
      });
      expect((ok.views[0] as PreviewView).offset).toEqual([4, -8]);
    },
  );

  await ctx.scenario(
    "preview",
    "a lost graphics context is reported as such and the next request renders again",
    async () => {
      // Start without a renderer, then remember the context the plugin creates for its own one.
      await page.evaluate(async () => {
        await Plugins.registered.ai_sprite_asset_bench?.unload?.();
      });
      await ctx.ensureProduct();
      const key = await realizeSeed(ctx, ASSET, { replace: true });
      const request = { key, profile: "flat", views: ["front"], sheet: false };
      await page.evaluate(() => {
        const g = globalThis as unknown as ContextSpy;
        const original = HTMLCanvasElement.prototype.getContext;
        g.__restoreGetContext = () => {
          HTMLCanvasElement.prototype.getContext = original;
        };
        g.__contexts = [];
        HTMLCanvasElement.prototype.getContext = function (
          this: HTMLCanvasElement,
          ...args: unknown[]
        ) {
          const made = (original as (...a: unknown[]) => unknown).apply(
            this,
            args,
          ) as WebGL2RenderingContext | null;
          if (made && /webgl/.test(String(args[0]))) g.__contexts.push(made);
          return made;
        } as typeof original;
      });
      try {
        const before = await previewOk(ctx, request);
        const contexts = await page.evaluate(
          () => (globalThis as unknown as ContextSpy).__contexts.length,
        );
        expect(contexts).toBeGreaterThan(0);
        // the renderer's context is the last one made by the first render
        await page.evaluate(() => {
          (globalThis as unknown as ContextSpy).__contexts
            .at(-1)
            ?.getExtension("WEBGL_lose_context")
            ?.loseContext();
        });
        // A renderer found dead at the start of a request is replaced before anything is drawn.
        const after = await previewOk(ctx, request);
        expect(after.views[0]).toEqual(before.views[0]);
        expect(
          await page.evaluate(
            () => (globalThis as unknown as ContextSpy).__contexts.length,
          ),
        ).toBeGreaterThan(contexts);

        // Lost while the request is running: refused as a lost context, never as a light limit.
        await page.evaluate(() => {
          const gl = (globalThis as unknown as ContextSpy).__contexts.at(
            -1,
          ) as WebGL2RenderingContext;
          const read = gl.readPixels.bind(gl) as (...a: unknown[]) => void;
          gl.readPixels = (...args: unknown[]) => {
            read(...args);
            gl.getExtension("WEBGL_lose_context")?.loseContext();
          };
        });
        const refused = await op<PreviewResult>(page, "preview", request);
        expect(refused.ok).toBe(false);
        if (!refused.ok)
          expect(refused.failure.code).toBe("preview.context-lost");
        const again = await previewOk(ctx, request);
        expect(again.views[0]).toEqual(before.views[0]);
      } finally {
        await page.evaluate(() =>
          (globalThis as unknown as ContextSpy).__restoreGetContext(),
        );
      }
    },
  );

  await ctx.scenario(
    "preview",
    "unloading the plugin releases the private renderer and reloading restores a working preview",
    async () => {
      const key = await realizeSeed(ctx);
      await previewOk(ctx, { key, profile: "flat", sheet: false });
      expect(await op<boolean>(page, "previewRendererActive")).toBe(true);
      await page.evaluate(async () => {
        await Plugins.registered.ai_sprite_asset_bench?.unload?.();
      });
      expect(
        await page.evaluate(() =>
          Boolean(
            (globalThis as { AiSpriteAssetBench?: unknown }).AiSpriteAssetBench,
          ),
        ),
      ).toBe(false);
      await ctx.ensureProduct();
      // Ownership is cleared on unload (projects stay open); a fresh realization previews again.
      expect(await op<boolean>(page, "previewRendererActive")).toBe(false);
      const key2 = await realizeSeed(ctx, ASSET, { replace: true });
      const again = await previewOk(ctx, {
        key: key2,
        profile: "flat",
        views: ["front"],
        sheet: false,
      });
      expect(again.views).toHaveLength(1);
      expect(await op<boolean>(page, "previewRendererActive")).toBe(true);
    },
  );

  await ctx.scenario(
    "preview",
    "worked example: orientation sheet of the articulated worker and the eight-view game profile of a static composition",
    async () => {
      const docs = exampleBundle();
      const artifacts = join(ROOT, ".tmp", "m0004-artifacts");
      await mkdir(artifacts, { recursive: true });
      const worker = await realizeOk(ctx.page, {
        bundle: docs,
        target: { kind: "asset", id: "green_worker" },
      } as never);
      const o = await previewOk(ctx, {
        key: worker.summary.key,
        mode: "orientation",
        sheet: true,
        sheetScale: 2,
      });
      expect(o.views.map((v) => v.name)).toEqual([
        "front",
        "left",
        "back",
        "right",
      ]);
      expect(o.sheet?.png).toBeTruthy();
      await writeFile(
        join(artifacts, "example-worker-orientation-sheet.png"),
        Buffer.from(o.sheet?.png as string, "base64"),
      );
      // Opposite views are mirror images in extent (same width/height, common registration).
      expect(o.views[0]?.height).toBe(o.views[2]?.height);

      const reach = await realizeOk(ctx.page, {
        bundle: docs,
        target: { kind: "composition", id: "green_reach" },
        options: { staticInspection: true },
      } as never);
      const p = await previewOk(ctx, {
        key: reach.summary.key,
        profile: "game",
        sheet: true,
      });
      expect(p.views).toHaveLength(8);
      expect(p.views.map((v) => v.name)).toEqual([
        "front",
        "front_left",
        "left",
        "back_left",
        "back",
        "back_right",
        "right",
        "front_right",
      ]);
      const codes = (p.warnings ?? []).map((w) => w.code);
      expect(codes).toContain("preview.motion-unevaluated");
      expect(codes).toContain("preview.color-only");
      for (const v of p.views) {
        expect(v.elevation).toBe(45);
        expect(v.pixelsPerUnit).toBe(80);
      }
      await writeFile(
        join(artifacts, "example-green-reach-game-sheet.png"),
        Buffer.from(p.sheet?.png as string, "base64"),
      );
    },
  );
}
