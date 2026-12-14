// biome-ignore-all lint/suspicious/noExplicitAny: page-side code reads loosely typed Blockbench host globals
/**
 * pose: static FK offsets and the native IK solve. Expected values are hand-derived (README, plus
 * the two-bone analytic bend below); the host values come from real scene matrices after one native
 * `displayIK` evaluation.
 */
import { expect } from "bun:test";
import { ikSeed, transformSeed } from "../../tests/fixtures/realization/seeds";
import { expectNear, type GroupContext, op, realizeOk } from "../context";
import { bb, type FrameJson } from "../probe";

const I = "ik.voxel";
/** Measured native FABRIK precision on this host was ~6e-5 physical units; allow a documented 1e-3. */
const IK_EPS = 1e-3;

interface IkReply {
  ok: boolean;
  ik: { status: string; error: number; end: number[]; target: number[] }[];
  warnings: { code: string }[];
}

const dist = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(...a.map((v, i) => v - (b[i] as number)));

export async function pose(ctx: GroupContext): Promise<void> {
  const { page } = ctx;

  await ctx.scenario(
    "pose",
    "static FK: pose, rest, pose again compose Rrest*Roffset with parent-local translation",
    async () => {
      const r = await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "asset", id: "hinge_asset" },
      });
      const key = r.summary.key;
      const restChild = await bb<number[]>(page, "pos", "hinge_asset/child");
      const restSocket = await bb<FrameJson>(
        page,
        "frame",
        "hinge_asset/@socket",
      );
      expectNear(restChild, [0, 4, 3], 1e-6, "rest child");

      const posed = async () => {
        const p = await op<{ ok: boolean }>(page, "setPose", key, "shifted");
        expect(p.ok).toBe(true);
        return {
          child: await bb<number[]>(page, "pos", "hinge_asset/child"),
          socket: await bb<FrameJson>(page, "frame", "hinge_asset/@socket"),
          plate: await bb<number[]>(
            page,
            "corner",
            "hinge_asset/shell:plate#0",
            "lo",
          ),
        };
      };
      // Hand derivation: translate child (1,0,0) in the root frame (Rz90: -> (0,1,0)) moves the pivot
      // from (0,4,3) to (0,5,3); rotation becomes Rz90*Rx90*Rz90 (offset after rest), so the socket
      // at child-local (1,0,2) is at (2,0,1) from the pivot -> (2,5,4); basis X,Y,Z = (-1,0,0),(0,-1,0),(0,0,1).
      const first = await posed();
      expectNear(first.child, [0, 5, 3], 1e-6, "posed child");
      expectNear(first.socket.t, [2, 5, 4], 1e-6, "posed socket");
      expectNear(first.socket.x, [-1, 0, 0], 1e-6, "posed socket X");
      expectNear(first.socket.y, [0, -1, 0], 1e-6, "posed socket Y");
      expectNear(first.socket.z, [0, 0, 1], 1e-6, "posed socket Z");

      expect((await op<{ ok: boolean }>(page, "setPose", key, null)).ok).toBe(
        true,
      );
      expectNear(
        await bb(page, "pos", "hinge_asset/child"),
        restChild,
        1e-9,
        "rest restored",
      );
      const back = await bb<FrameJson>(page, "frame", "hinge_asset/@socket");
      expectNear(back.t, restSocket.t, 1e-9, "rest socket restored");
      expectNear(back.x, restSocket.x, 1e-9, "rest socket X restored");

      const second = await posed();
      expectNear(second.child, first.child, 1e-9, "repeatable child");
      expectNear(second.socket.t, first.socket.t, 1e-9, "repeatable socket");
      expectNear(second.plate, first.plate, 1e-9, "repeatable plate");
      // The plate is rigidly carried: its corner moved by the same child transform, so it differs from rest.
      expect(dist(second.plate, [2.25, 3.25, 3.5])).toBeGreaterThan(0.1);
    },
  );

  await ctx.scenario(
    "pose",
    "wrong pose and wrong target are diagnosed without changing the project",
    async () => {
      const r = await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "asset", id: "hinge_asset" },
      });
      const bad = await op<{
        ok: boolean;
        failure: { code: string; phase: string };
      }>(page, "setPose", r.summary.key, "nonexistent");
      expect(bad.ok).toBe(false);
      expect(bad.failure.code).toBe("realize.unknown-target");
      expectNear(
        await bb(page, "pos", "hinge_asset/child"),
        [0, 4, 3],
        1e-9,
        "unchanged",
      );
      const none = await op<{ ok: boolean; failure: { code: string } }>(
        page,
        "setPose",
        "asset:missing",
        "shifted",
      );
      expect(none.ok).toBe(false);
      expect(none.failure.code).toBe("lifecycle.unknown-key");
    },
  );

  await ctx.scenario(
    "pose",
    "native IK: reachable target in all three spaces, bend side, off-chain sibling",
    async () => {
      for (const scene of ["local_scene", "asset_scene", "target_scene"]) {
        await ctx.resetProjects();
        const r = (await realizeOk(page, {
          snapshot: ikSeed(),
          entries: [I],
          target: { kind: "composition", id: scene },
        })) as unknown as IkReply;
        expect(
          r.warnings.filter((w) => w.code === "realize.ik-unsatisfied"),
        ).toHaveLength(0);
        expect(r.ik).toHaveLength(1);
        expect(r.ik[0]?.status).toBe("satisfied");
        // The three declarations describe the same physical point (README): composition (2,1,4).
        const hand = await bb<number[]>(page, "pos", "actor/hand");
        expectNear(hand, [2, 1, 4], IK_EPS, `${scene} hand`);
        expectNear(
          (await bb<FrameJson>(page, "frame", "actor/@grip")).t,
          [2, 1, 4],
          IK_EPS,
          `${scene} grip`,
        );
        const shoulder = await bb<number[]>(page, "pos", "actor/shoulder");
        const elbow = await bb<number[]>(page, "pos", "actor/elbow");
        expectNear(shoulder, [3, 1, 5], 1e-6, "shoulder fixed");
        // Rigid segments: 1 and 0.75.
        expect(Math.abs(dist(shoulder, elbow) - 1)).toBeLessThan(IK_EPS);
        expect(Math.abs(dist(elbow, hand) - 0.75)).toBeLessThan(IK_EPS);
        // Analytic two-bone bend (independent of the host): along S->T by x=(a^2-b^2+d^2)/(2d), height h
        // toward the pole's perpendicular component (here +Y): elbow ~ (2.3906, 1.5071, 4.3906). The host
        // nudges the pole by 0.0017 native units, hence the looser bound.
        expectNear(elbow, [2.3906, 1.5071, 4.3906], 5e-3, `${scene} elbow`);
        expect(elbow[1]).toBeGreaterThan(1.4); // bends toward +Y, the pole side
        expectNear(
          await bb(page, "pos", "actor/sibling"),
          [4, 2, 5],
          1e-6,
          "off-chain sibling unchanged",
        );
        // Native configuration: source = chain root, target = end, pole = pole helper; the host's own
        // chain resolver accepts it.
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
        ]);
        expectNear(
          await bb(page, "pos", "actor/pole:reach"),
          [3, 3, 5],
          1e-6,
          "pole in composition space",
        );
        // The temporary animation used for the solve is gone.
        expect(
          (await bb<{ animations: number }>(page, "project")).animations,
        ).toBe(0);
      }
    },
  );

  await ctx.scenario(
    "pose",
    "native IK: rest is inactive and the links work in the host",
    async () => {
      await realizeOk(page, {
        snapshot: ikSeed(),
        entries: [I],
        target: { kind: "composition", id: "rest_scene" },
      });
      expectNear(
        await bb(page, "pos", "actor/hand"),
        [3, 1, 3.25],
        1e-6,
        "rest hand",
      );
      expectNear(
        await bb(page, "pos", "actor/elbow"),
        [3, 1, 4],
        1e-6,
        "rest elbow",
      );
      expectNear(
        await bb(page, "pos", "actor/ik:reach"),
        [3, 1, 3.25],
        1e-6,
        "inactive controller sits at the end pivot",
      );
      expect(
        (await bb<{ animations: number }>(page, "project")).animations,
      ).toBe(0);
      for (const b of ["shoulder", "elbow", "hand"])
        expect(await bb(page, "groupRotation", `actor/${b}`)).toEqual([
          0, 0, 0,
        ]);
      // Independent functional proof (test-side, not product code): key the real controller in a native
      // animation and let the host evaluate it; the chain must follow. Then remove the animation.
      const moved = await page.evaluate(() => {
        const g = globalThis as unknown as Record<string, any>;
        const find = (n: string) =>
          Object.values(g.OutlinerNode.uuids as Record<string, any>).find(
            (x) => x.name === n,
          );
        const ctl = find("actor/ik:reach");
        const anim = new g.Animation({ name: "probe", length: 0 });
        anim.add(false);
        const animator = new g.NullObjectAnimator(ctl.uuid, anim);
        anim.animators[ctl.uuid] = animator;
        // Hand-derived native position (unrotated coordinates of the controller's parent, actor/root, whose
        // native origin is (5,0,5)) of the composition point (2.75,1,3.75): offset from the root pivot
        // (4,1,5) is (-1.25,0,-1.25); undoing Rz90 then Ry90 gives (1.25,1.25,0); times 16 plus the origin.
        ctl.position = [100, 20, 80];
        animator.addKeyframe({
          time: 0,
          channel: "position",
          data_points: [{ x: 0, y: 0, z: 0 }],
        });
        g.Canvas.updateAll();
        g.Canvas.scene.updateMatrixWorld(true);
        animator.displayIK();
        const hand = find("actor/hand");
        const p = new g.THREE.Vector3();
        hand.mesh.getWorldPosition(p);
        const target = ctl.getWorldCenter(true);
        anim.remove(false);
        return {
          hand: [p.x / 16, p.y / 16, p.z / 16],
          target: [target.x / 16, target.y / 16, target.z / 16],
        };
      });
      // The host solver moved the hand onto the (reachable) controller position it was given.
      expect(dist(moved.hand, moved.target)).toBeLessThan(IK_EPS);
      expectNear(
        moved.target,
        [2.75, 1, 3.75],
        1e-6,
        "keyed controller position",
      );
      expect(dist(moved.hand, [3, 1, 3.25])).toBeGreaterThan(0.1);
    },
  );

  await ctx.scenario(
    "pose",
    "native IK: unreachable target is reported as unsatisfied",
    async () => {
      const r = (await realizeOk(page, {
        snapshot: ikSeed(),
        entries: [I],
        target: { kind: "composition", id: "unreachable_scene" },
      })) as unknown as IkReply;
      expect(r.ik[0]?.status).toBe("unsatisfied");
      expect(r.warnings.map((w) => w.code)).toContain("realize.ik-unsatisfied");
      const hand = await bb<number[]>(page, "pos", "actor/hand");
      const target = [3, 1, -5];
      // Target 10 from the shoulder, reach 1.75: the chain stretches but cannot touch it.
      expect(dist(hand, target)).toBeGreaterThan(IK_EPS);
      expect(Math.abs(dist(hand, target) - 8.25)).toBeLessThan(IK_EPS);
      const shoulder = await bb<number[]>(page, "pos", "actor/shoulder");
      expect(Math.abs(dist(shoulder, hand) - 1.75)).toBeLessThan(IK_EPS); // fully extended, not shortened
    },
  );

  await ctx.scenario(
    "pose",
    "standalone IK pose: local and asset spaces agree; pose, rest, pose again",
    async () => {
      const r = await realizeOk(page, {
        snapshot: ikSeed(),
        entries: [I],
        target: { kind: "asset", id: "arm_asset" },
      });
      const key = r.summary.key;
      const solve = async (pose: string | null) => {
        const p = await op<IkReply>(page, "setPose", key, pose);
        expect(p.ok).toBe(true);
        return {
          hand: await bb<number[]>(page, "pos", "arm_asset/hand"),
          elbow: await bb<number[]>(page, "pos", "arm_asset/elbow"),
          ik: p.ik,
        };
      };
      // standalone: instance frame is the identity, so asset space equals scene space.
      const asset = await solve("asset_target");
      expect(asset.ik[0]?.status).toBe("satisfied");
      expectNear(asset.hand, [1, 2, 1], IK_EPS, "asset-space target");
      const local = await solve("local_target"); // same point, expressed in the chain root's parent frame
      expectNear(local.hand, [1, 2, 1], IK_EPS, "local-space target");
      expectNear(
        local.elbow,
        asset.elbow,
        1e-6,
        "same solution from the same start",
      );
      const rest = await solve(null);
      expectNear(rest.hand, [1, 1, 0.25], 1e-9, "rest hand");
      expectNear(
        await bb(page, "pos", "arm_asset/elbow"),
        [1, 1, 1],
        1e-9,
        "rest elbow",
      );
      expectNear(
        await bb(page, "pos", "arm_asset/ik:reach"),
        [1, 1, 0.25],
        1e-9,
        "controller back at the end pivot",
      );
      const again = await solve("asset_target");
      expectNear(again.hand, asset.hand, 1e-6, "repeatable endpoint");
      expectNear(again.elbow, asset.elbow, 1e-6, "repeatable elbow");
      // The native links survive posing.
      expect(
        (
          await bb<{ chain: { bones: string[] } }>(
            page,
            "ik",
            "arm_asset/ik:reach",
          )
        ).chain.bones,
      ).toEqual(["arm_asset/shoulder", "arm_asset/elbow", "arm_asset/hand"]);
      // Off-chain sibling: asset-space (2,0,2) (README composition (4,2,5) undone through the instance frame).
      expectNear(
        await bb(page, "pos", "arm_asset/sibling"),
        [2, 0, 2],
        1e-9,
        "sibling unchanged",
      );
    },
  );

  await ctx.scenario(
    "pose",
    "composition static instance pose (FK) with an unposed instance",
    async () => {
      await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "composition", id: "posed" },
      });
      expectNear(
        await bb(page, "pos", "a/child"),
        [13, 5, -2],
        1e-6,
        "posed.a child",
      );
      expectNear(
        (await bb<FrameJson>(page, "frame", "a/@socket")).t,
        [14, 5, -4],
        1e-6,
        "posed.a socket",
      );
      expectNear(
        (await bb<FrameJson>(page, "frame", "b/@socket")).t,
        [-1, 6, 5],
        1e-6,
        "posed.b socket unchanged",
      );
    },
  );
}

const T = "transform.voxel";
