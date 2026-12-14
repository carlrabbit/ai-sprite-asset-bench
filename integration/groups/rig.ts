/**
 * rig: native transform hierarchy, pivots, part rotation, oriented anchors and identity mapping.
 * Every expected number is the hand-derived value from tests/fixtures/realization/README.md
 * (transform seed); the host values are read from real scene matrices, not from stored fields.
 */
import { expect } from "bun:test";
import { transformSeed } from "../../tests/fixtures/realization/seeds";
import {
  type Description,
  expectNear,
  type GroupContext,
  op,
  realizeOk,
} from "../context";
import { bb, type FrameJson } from "../probe";

const T = "transform.voxel";

export async function rig(ctx: GroupContext): Promise<void> {
  const { page } = ctx;

  await ctx.scenario(
    "rig",
    "standalone asset: pivots, rotated plate corners, oriented socket",
    async () => {
      await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "asset", id: "hinge_asset" },
      });
      expectNear(
        await bb(page, "pos", "hinge_asset/root"),
        [1, 2, 3],
        1e-6,
        "root pivot",
      );
      expectNear(
        await bb(page, "pos", "hinge_asset/child"),
        [0, 4, 3],
        1e-6,
        "child pivot",
      );
      const plate = "hinge_asset/shell:plate#0";
      expectNear(await bb(page, "pos", plate), [2, 4, 4], 1e-6, "plate origin");
      expectNear(
        await bb(page, "corner", plate, "lo"),
        [2.25, 3.25, 3.5],
        1e-6,
        "plate lo",
      );
      expectNear(
        await bb(page, "corner", plate, "hi"),
        [1.25, 3.75, 4],
        1e-6,
        "plate hi",
      );
      const socket = await bb<FrameJson>(page, "frame", "hinge_asset/@socket");
      expectNear(socket.t, [2, 5, 3], 1e-6, "socket position");
      expectNear(socket.x, [-1, 0, 0], 1e-6, "socket X");
      expectNear(socket.y, [0, 0, 1], 1e-6, "socket Y");
      expectNear(socket.z, [0, 1, 0], 1e-6, "socket Z");
      // Genuinely articulated: the native hierarchy is kept, not flattened to world coordinates.
      expect(await bb(page, "parentName", "hinge_asset/child")).toBe(
        "hinge_asset/root",
      );
      expect(await bb(page, "parentName", "hinge_asset/root")).toBe(
        "hinge_asset",
      );
      expect(await bb(page, "parentName", "hinge_asset/@socket")).toBe(
        "hinge_asset/child",
      );
      expect(await bb(page, "parentName", plate)).toBe("hinge_asset/child");
      expect(await bb(page, "parentName", "hinge_asset/trim:base_pin#0")).toBe(
        "hinge_asset/root",
      );
      // Helpers are not renderable voxel geometry.
      expect((await bb<string[]>(page, "cubes")).sort()).toEqual([
        "hinge_asset/shell:plate#0",
        "hinge_asset/trim/default:child_pin#0",
        "hinge_asset/trim:base_pin#0",
      ]);
      // Rotations stored in the native groups are the authored Euler degrees, applied Rz*Ry*Rx.
      expect(await bb(page, "groupRotation", "hinge_asset/root")).toEqual([
        0, 0, 90,
      ]);
      expect(await bb(page, "groupRotation", "hinge_asset/child")).toEqual([
        90, 0, 0,
      ]);
    },
  );

  await ctx.scenario(
    "rig",
    "two instances of one rig: placement, distinct native objects, stable identity",
    async () => {
      const r = await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "composition", id: "pair" },
      });
      expectNear(await bb(page, "pos", "a/root"), [13, 2, -3], 1e-6, "a root");
      expectNear(
        await bb(page, "pos", "a/child"),
        [13, 4, -2],
        1e-6,
        "a child",
      );
      expectNear(
        await bb(page, "corner", "a/shell:plate#0", "lo"),
        [13.5, 3.25, -4.25],
        1e-6,
        "a plate lo",
      );
      const sa = await bb<FrameJson>(page, "frame", "a/@socket");
      expectNear(sa.t, [13, 5, -4], 1e-6, "a socket");
      expectNear(sa.x, [0, 0, 1], 1e-6, "a socket X");
      expectNear(sa.y, [1, 0, 0], 1e-6, "a socket Y");
      expectNear(sa.z, [0, 1, 0], 1e-6, "a socket Z");
      expectNear(await bb(page, "pos", "b/child"), [-3, 5, 5], 1e-6, "b child");
      expectNear(
        (await bb<FrameJson>(page, "frame", "b/@socket")).t,
        [-1, 6, 5],
        1e-6,
        "b socket",
      );

      // Same source bone names, separate native objects with distinct uuids; names carry the scope.
      const d = await op<{ ok: true; description: Description }>(
        page,
        "describe",
        r.summary.key,
      );
      const ids = d.description.identities;
      expect(new Set(ids.map((i) => i.uuid)).size).toBe(ids.length);
      const aRoot = ids.find((i) => i.name === "a/root");
      const bRoot = ids.find((i) => i.name === "b/root");
      expect(aRoot).toBeDefined();
      expect(bRoot).toBeDefined();
      expect(aRoot?.uuid).not.toBe(bRoot?.uuid);
      for (const i of ids) expect(await bb(page, "uuid", i.name)).toBe(i.uuid);
      expect(await bb(page, "parentName", "a/root")).toBe("a");
      expect(await bb(page, "parentName", "b/root")).toBe("b");
      // Instance frames sit outside the rig roots and carry the placement.
      expectNear(
        await bb(page, "pos", "a"),
        [10, 0, -2],
        1e-6,
        "a frame origin",
      );
      expectNear(
        await bb(page, "pos", "b"),
        [-3, 1, 2],
        1e-6,
        "b frame origin",
      );
      expect(await bb(page, "groupRotation", "a")).toEqual([0, 90, 0]);
    },
  );
}
