/**
 * persistence: native .bbmodel save, close, reopen. The file is written with the host's own project
 * codec into the run's owned directory; the reopened project is inspected through real native state.
 */

import { expect } from "bun:test";
import { join } from "node:path";
import { ikSeed, transformSeed } from "../../tests/fixtures/realization/seeds";
import {
  expectNear,
  type Failure,
  type GroupContext,
  op,
  realizeOk,
} from "../context";
import { bb, type FrameJson } from "../probe";

const T = "transform.voxel";
const I = "ik.voxel";

type Saved =
  { ok: true; path: string; bytes: number } | { ok: false; failure: Failure };
type Opened =
  | { ok: true; projectUuid: string; name: string }
  | { ok: false; failure: Failure };

export async function persistence(ctx: GroupContext): Promise<void> {
  const { page } = ctx;

  await ctx.scenario(
    "persistence",
    "posed composition: embedded textures, hierarchy, anchors, partitions survive reopen",
    async () => {
      const r = await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "composition", id: "posed" },
      });
      const path = join(ctx.artifactDir, "posed.bbmodel");
      const saved = await op<Saved>(page, "save", { key: r.summary.key, path });
      expect(saved.ok).toBe(true);

      // The file itself: native format, one embedded texture per material identity, no external image.
      const json = (await Bun.file(path).json()) as {
        meta: { model_format: string };
        textures: { name: string; source: string; path: string }[];
        elements: { type: string }[];
        collections: { name: string; children: string[] }[];
      };
      expect(json.meta.model_format).toBe("free");
      expect(json.textures.map((t) => t.name).sort()).toEqual([
        "mat:transform.voxel#copper",
        "mat:transform.voxel#teal",
      ]);
      for (const t of json.textures) {
        expect(t.source.startsWith("data:image/png;base64,")).toBe(true);
        expect(t.path).toBe("");
      }
      expect(json.collections.map((c) => c.name).sort()).toEqual([
        "a:shell@0",
        "a:trim/default@10",
        "a:trim@10",
        "b:shell@0",
        "b:trim/default@10",
        "b:trim@10",
      ]);

      // Close the generated project and reopen it purely from the file.
      expect(
        (await op<{ ok: boolean }>(page, "release", r.summary.key)).ok,
      ).toBe(true);
      expect((await bb<{ open: number }>(page, "project")).open).toBe(0);
      const reopened = await op<Opened>(page, "open", path);
      expect(reopened.ok).toBe(true);
      const p = await bb<{ format: string; open: number; savePath: string }>(
        page,
        "project",
      );
      expect(p.format).toBe("free");
      expect(p.open).toBe(1);
      expect(p.savePath.toLowerCase()).toBe(path.toLowerCase());

      // Native hierarchy, pivots, pose and anchors (README posed composition values).
      expect(await bb(page, "parentName", "a/child")).toBe("a/root");
      expectNear(
        await bb(page, "pos", "a/child"),
        [13, 5, -2],
        1e-6,
        "posed child",
      );
      const socket = await bb<FrameJson>(page, "frame", "a/@socket");
      expectNear(socket.t, [14, 5, -4], 1e-6, "posed socket");
      expectNear(
        (await bb<FrameJson>(page, "frame", "b/@socket")).t,
        [-1, 6, 5],
        1e-6,
        "unposed socket",
      );
      // b is unrotated at (-3,1,2): the standalone plate lo corner (2.25,3.25,3.5) shifted by it.
      expectNear(
        await bb(page, "corner", "b/shell:plate#0", "lo"),
        [-0.75, 4.25, 5.5],
        1e-6,
        "unposed plate corner",
      );

      // Real texture pixels and per-face mapping survive.
      const faces = await bb<
        Record<string, { texture: string; rgb: string; uv: number[] }>
      >(page, "faces", "a/shell:plate#0");
      for (const f of Object.values(faces)) {
        expect(f.texture).toBe("mat:transform.voxel#copper");
        expect(f.rgb).toBe("#B87333");
        expect(f.uv).toEqual([0, 0, 16, 16]);
      }
      const teal = await bb<Record<string, { rgb: string }>>(
        page,
        "faces",
        "a/trim:base_pin#0",
      );
      expect(Object.values(teal).every((f) => f.rgb === "#287F83")).toBe(true);

      // Partition membership by exact native cubes.
      const colls = await bb<{ name: string; children: string[] }[]>(
        page,
        "collections",
      );
      const by = Object.fromEntries(colls.map((c) => [c.name, c.children]));
      expect(by["a:trim@10"]).toEqual(["a/trim:base_pin#0"]);
      expect(by["b:trim/default@10"]).toEqual(["b/trim/default:child_pin#0"]);
    },
  );

  await ctx.scenario(
    "persistence",
    "IK setup and solved pose survive reopen",
    async () => {
      const r = await realizeOk(page, {
        snapshot: ikSeed(),
        entries: [I],
        target: { kind: "composition", id: "target_scene" },
      });
      const path = join(ctx.artifactDir, "arm.bbmodel");
      expect(
        (await op<Saved>(page, "save", { key: r.summary.key, path })).ok,
      ).toBe(true);
      await op(page, "release", r.summary.key);
      expect((await op<Opened>(page, "open", path)).ok).toBe(true);

      const ik = await bb<{
        source: string;
        target: string;
        pole: string;
        parent: string;
        chain: { bones: string[]; target: string };
      }>(page, "ik", "actor/ik:reach");
      expect(ik).toMatchObject({
        source: "actor/shoulder",
        target: "actor/hand",
        pole: "actor/pole:reach",
        parent: "actor/root",
      });
      expect(ik.chain.bones).toEqual([
        "actor/shoulder",
        "actor/elbow",
        "actor/hand",
      ]); // the host resolves the chain
      expectNear(
        await bb(page, "pos", "actor/hand"),
        [2, 1, 4],
        1e-3,
        "solved hand",
      );
      expectNear(
        await bb(page, "pos", "actor/pole:reach"),
        [3, 3, 5],
        1e-6,
        "pole",
      );
      expectNear(
        await bb(page, "pos", "actor/sibling"),
        [4, 2, 5],
        1e-6,
        "sibling",
      );
      expect(
        (await bb<{ animations: number }>(page, "project")).animations,
      ).toBe(0);
    },
  );

  await ctx.scenario(
    "persistence",
    "save destinations and overwrite are explicit",
    async () => {
      const r = await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "asset", id: "hinge_asset" },
      });
      const path = join(ctx.artifactDir, "explicit.bbmodel");
      expect(
        (await op<Saved>(page, "save", { key: r.summary.key, path })).ok,
      ).toBe(true);
      const again = await op<Saved>(page, "save", { key: r.summary.key, path });
      expect(again.ok).toBe(false);
      expect((again as { failure: Failure }).failure.code).toBe(
        "persistence.exists",
      );
      expect(
        (
          await op<Saved>(page, "save", {
            key: r.summary.key,
            path,
            overwrite: true,
          })
        ).ok,
      ).toBe(true);
      const wrong = await op<Saved>(page, "save", {
        key: r.summary.key,
        path: join(ctx.artifactDir, "model.json"),
      });
      expect((wrong as { failure: Failure }).failure.code).toBe(
        "persistence.extension",
      );
      const missing = await op<Opened>(
        page,
        "open",
        join(ctx.artifactDir, "does-not-exist.bbmodel"),
      );
      expect(missing.ok).toBe(false);
      expect((missing as { failure: Failure }).failure.code).toBe(
        "persistence.open-failed",
      );
    },
  );
}
