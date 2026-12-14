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
  | { ok: true; projectUuid: string; name: string; alreadyOpen: boolean }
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

  await ctx.scenario(
    "persistence",
    "texture bitmaps are embedded even with the global embed setting disabled",
    async () => {
      const r = await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "asset", id: "hinge_asset" },
      });
      const path = join(ctx.artifactDir, "embed-off.bbmodel");
      const embed = (value: boolean | null) =>
        page.evaluate((v) => {
          const s = (settings as unknown as Record<string, { value: boolean }>)
            .embed_textures as { value: boolean };
          const was = s.value;
          if (v !== null) s.value = v;
          return was;
        }, value);
      const original = await embed(false);
      let saved: Saved;
      try {
        saved = await op<Saved>(page, "save", { key: r.summary.key, path });
      } finally {
        await embed(original);
      }
      expect(saved.ok).toBe(true);
      expect(await embed(null)).toBe(original); // restored
      const json = (await Bun.file(path).json()) as {
        textures: { source: string }[];
      };
      expect(json.textures.length).toBeGreaterThan(0);
      for (const t of json.textures)
        expect(t.source.startsWith("data:image/png;base64,")).toBe(true);
      await op(page, "release", r.summary.key);
      expect((await op<Opened>(page, "open", path)).ok).toBe(true);
      const faces = await bb<Record<string, { rgb: string }>>(
        page,
        "faces",
        "hinge_asset/shell:plate#0",
      );
      expect(Object.values(faces).every((f) => f.rgb === "#B87333")).toBe(true);
    },
  );

  await ctx.scenario(
    "persistence",
    "opening is truthful: invalid content fails, an already open file is reselected",
    async () => {
      const r = await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "asset", id: "hinge_asset" },
      });
      const good = join(ctx.artifactDir, "reopen.bbmodel");
      expect(
        (await op<Saved>(page, "save", { key: r.summary.key, path: good })).ok,
      ).toBe(true);
      // An unrelated, selected, unsaved user project.
      const unrelated = await page.evaluate(() => {
        newProject(Formats.free as ModelFormat);
        Project.name = "unrelated_user_model";
        new Cube({ name: "u", from: [0, 0, 0], to: [1, 1, 1] }).init();
        return Project.uuid;
      });
      const snapshot = () =>
        page.evaluate(
          (u) => ({
            open: ModelProject.all.length,
            selected: Project.uuid === u,
            saved: Project.saved,
            cubes: Project.elements.length,
            name: Project.name,
          }),
          unrelated,
        );
      const before = await snapshot();
      expect(before.selected).toBe(true);

      for (const [name, content] of [
        ["garbage.bbmodel", "this is not json"],
        ["nometa.bbmodel", "{}"],
        [
          "broken.bbmodel",
          JSON.stringify({
            meta: { format_version: "4.10", model_format: "free" },
            textures: [null],
            elements: [{ type: "cube", uuid: 5, from: "x" }],
          }),
        ],
      ] as const) {
        const bad = join(ctx.artifactDir, name);
        await Bun.write(bad, content);
        const res = await op<Opened>(page, "open", bad);
        expect(res.ok, name).toBe(false);
        expect((res as { failure: Failure }).failure.code).toBe(
          "persistence.open-failed",
        );
        expect(await snapshot(), name).toEqual(before);
      }

      // The generated project was saved to this file, so it is the matching open tab: reselected.
      const same = await op<Opened>(page, "open", good);
      expect(same.ok).toBe(true);
      expect((same as { projectUuid: string }).projectUuid).toBe(
        r.summary.projectUuid,
      );
      expect((same as { alreadyOpen: boolean }).alreadyOpen).toBe(true);
      // After release the file opens as a new project, and opening again reselects that one.
      expect(
        (await op<{ ok: boolean }>(page, "release", r.summary.key)).ok,
      ).toBe(true);
      const first = await op<Opened>(page, "open", good);
      expect(first.ok).toBe(true);
      const firstUuid = (first as { projectUuid: string }).projectUuid;
      expect((first as { alreadyOpen: boolean }).alreadyOpen).toBe(false);
      const count = await page.evaluate(() => ModelProject.all.length);
      await page.evaluate(
        (u) => ModelProject.all.find((p) => p.uuid === u)?.select(),
        unrelated,
      );
      const second = await op<Opened>(page, "open", good);
      expect(second.ok).toBe(true);
      expect((second as { projectUuid: string }).projectUuid).toBe(firstUuid);
      expect((second as { alreadyOpen: boolean }).alreadyOpen).toBe(true);
      expect(await page.evaluate(() => ModelProject.all.length)).toBe(count);
    },
  );

  await ctx.scenario(
    "persistence",
    "a failed write is reported and leaves the project unsaved",
    async () => {
      const r = await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "asset", id: "hinge_asset" },
      });
      const savedBefore = await page.evaluate(() => Project.saved);
      const path = join(ctx.artifactDir, "no-such-dir", "x.bbmodel");
      const res = await op<Saved>(page, "save", { key: r.summary.key, path });
      expect(res.ok).toBe(false);
      expect((res as { failure: Failure }).failure.code).toBe(
        "persistence.write-failed",
      );
      const p = await page.evaluate(() => ({
        saved: Project.saved,
        path: Project.save_path,
      }));
      expect(p.path).toBe("");
      expect(p.saved).toBe(savedBefore); // a failed write never marks the project saved
    },
  );
}
