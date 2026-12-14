/**
 * composition: instance placement, full-frame anchor alignment and the explicit static-inspection
 * boundary for compositions that declare motion.
 */
import { expect } from "bun:test";
import { exampleDocuments } from "../../tests/fixtures/realization/example";
import {
  alignSeed,
  transformSeed,
} from "../../tests/fixtures/realization/seeds";
import {
  expectNear,
  type Failure,
  type GroupContext,
  realize,
  realizeOk,
} from "../context";
import { bb, type FrameJson } from "../probe";

const T = "transform.voxel";
const A = "align.voxel";
/** Native IK tolerance measured on the host (about 6e-5 physical units); frames are rigid. */
const IK_EPS = 1e-3;

/** Point given in a frame's own axes, as a world position. */
function inFrame(f: FrameJson, p: [number, number, number]): number[] {
  return [0, 1, 2].map(
    (k) =>
      (f.t[k] as number) +
      (f.x[k] as number) * p[0] +
      (f.y[k] as number) * p[1] +
      (f.z[k] as number) * p[2],
  );
}

async function frameOf(page: GroupContext["page"], name: string) {
  return await bb<FrameJson>(page, "frame", name);
}
function expectSameFrame(
  a: FrameJson,
  b: FrameJson,
  eps: number,
  label: string,
) {
  expectNear(a.t, b.t, eps, `${label} position`);
  expectNear(a.x, b.x, eps, `${label} X`);
  expectNear(a.y, b.y, eps, `${label} Y`);
  expectNear(a.z, b.z, eps, `${label} Z`);
}

const MOTION = `
animation swing
    contract hinge
    duration 1
    loop false
    rotate child
        at 0 0 0 0
        at 1 0 0 45
composition animated_align
    instance a
        asset hinge_asset
        position 10 0 -2
        rotation 0 90 0
        play swing at 0
    instance marker
        asset marker_asset
        align plug to a.socket
`;

export async function composition(ctx: GroupContext): Promise<void> {
  const { page } = ctx;

  await ctx.scenario(
    "composition",
    "static alignment matches target frame times inverse own frame",
    async () => {
      await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "composition", id: "aligned" },
      });
      // README: marker instance origin (14,5,-4), plug frame equals aligned.a.socket in position and all axes.
      expectNear(
        await bb(page, "pos", "marker"),
        [14, 5, -4],
        1e-6,
        "marker origin",
      );
      const socket = await bb<FrameJson>(page, "frame", "a/@socket");
      const plug = await bb<FrameJson>(page, "frame", "marker/@plug");
      expectNear(plug.t, socket.t, 1e-6, "plug position");
      expectNear(plug.x, socket.x, 1e-6, "plug X");
      expectNear(plug.y, socket.y, 1e-6, "plug Y");
      expectNear(plug.z, socket.z, 1e-6, "plug Z");
      // Not translation-only: the marker's own frame is rotated (placement basis (-1,0,0),(0,0,1),(0,1,0)).
      const frame = await bb<FrameJson>(page, "frame", "marker");
      expectNear(frame.x, [-1, 0, 0], 1e-6, "marker frame X");
      expectNear(frame.y, [0, 0, 1], 1e-6, "marker frame Y");
      expectNear(frame.z, [0, 1, 0], 1e-6, "marker frame Z");
      // The unrelated target instance keeps its authored placement.
      expectNear(
        await bb(page, "pos", "a/child"),
        [13, 4, -2],
        1e-6,
        "a child",
      );
      expectNear(socket.t, [13, 5, -4], 1e-6, "a socket");
    },
  );

  await ctx.scenario(
    "composition",
    "placement of several instances, qualified and plain target ids",
    async () => {
      const plain = await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "composition", id: "pair" },
      });
      expect(plain.summary.target.id).toBe("transform.voxel#pair");
      expectNear(await bb(page, "pos", "a"), [10, 0, -2], 1e-6, "a");
      expectNear(await bb(page, "pos", "b"), [-3, 1, 2], 1e-6, "b");
      const q = await realize(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "composition", id: "transform.voxel#pair" },
        replace: true,
      });
      expect(q.ok).toBe(true);
      expect(await bb(page, "count", "a")).toBe(1);
    },
  );

  await ctx.scenario(
    "composition",
    "motion-bearing compositions need explicit static inspection",
    async () => {
      const files = exampleDocuments();
      const refused = await realize(page, {
        snapshot: files,
        entries: ["scene.voxel"],
        target: { kind: "composition", id: "green_reach" },
      });
      expect(refused.ok).toBe(false);
      const failure = (refused as { failure: Failure }).failure;
      expect(failure.phase).toBe("realize");
      expect(failure.code).toBe("realize.motion-unevaluated");
      expect((await bb<{ open: number }>(page, "project")).open).toBe(0); // nothing was created

      const ok = await realizeOk(page, {
        snapshot: files,
        entries: ["scene.voxel"],
        target: { kind: "composition", id: "green_reach" },
        options: { staticInspection: true },
      });
      expect(ok.motion.evaluated).toBe(false);
      // The resolved clip and constraint definitions are preserved for the later evaluator.
      expect(ok.motion.clips).toEqual([
        {
          instance: "actor",
          animation: "motion.voxel#reach",
          start: 0,
          end: 0.8,
        },
      ]);
      expect(ok.motion.constraints).toHaveLength(1);
      expect(ok.motion.constraints[0]).toMatchObject({
        kind: "follow",
        instance: "actor",
        chain: "right_arm",
        targetInstance: "prop",
        targetAnchor: "handle",
      });
      expect(ok.motion.duration).toBeCloseTo(0.8, 12);
      // Structure only: the actor is at rest (no clip time evaluated).
      expectNear(
        await bb(page, "pos", "actor/right_hand"),
        [-0.3125, 0.4375, 0],
        1e-6,
        "rest right hand",
      );
    },
  );

  await ctx.scenario(
    "composition",
    "alignment that depends on an unevaluated clip is flagged",
    async () => {
      const snapshot = {
        ...transformSeed(),
        [T]: `${transformSeed()[T]}${MOTION}`,
      };
      const plain = await realize(page, {
        snapshot,
        entries: [T],
        target: { kind: "composition", id: "animated_align" },
      });
      expect(plain.ok).toBe(false);
      const r = await realizeOk(page, {
        snapshot,
        entries: [T],
        target: { kind: "composition", id: "animated_align" },
        options: { staticInspection: true },
      });
      expect(r.warnings.map((w) => w.code)).toContain(
        "realize.alignment-unevaluated-motion",
      );
      // Still placed from rest: identical to the static aligned composition.
      expectNear(
        await bb(page, "pos", "marker"),
        [14, 5, -4],
        1e-6,
        "marker origin from rest",
      );
    },
  );

  await ctx.scenario(
    "composition",
    "alignment follows the evaluated IK anchor: tool at a posed hand, all three axes",
    async () => {
      // Rest baseline: where the grip is without any IK pose.
      await realizeOk(page, {
        snapshot: alignSeed(),
        entries: [A],
        target: { kind: "composition", id: "grip_rest" },
      });
      const restGrip = await frameOf(page, "actor/@grip");
      await ctx.resetProjects();

      const r = await realizeOk(page, {
        snapshot: alignSeed(),
        entries: [A],
        target: { kind: "composition", id: "grip_follow" },
      });
      expect(r.warnings.map((w) => w.code)).not.toContain(
        "realize.alignment-unconverged",
      );
      const grip = await frameOf(page, "actor/@grip");
      // The IK pose moved the anchor away from its FK/rest location.
      const moved = Math.hypot(
        grip.t[0] - restGrip.t[0],
        grip.t[1] - restGrip.t[1],
        grip.t[2] - restGrip.t[2],
      );
      expect(moved).toBeGreaterThan(0.5);
      // Endpoint still satisfies the asset-space target (1,2,1) in the actor's frame.
      const actor = await frameOf(page, "actor");
      const end = await frameOf(page, "actor/hand");
      const want = inFrame(actor, [1, 2, 1]);
      expectNear(end.t, want, IK_EPS, "hand at asset target");
      // The tool's plug frame equals the solved grip in position and all three basis axes.
      const plug = await frameOf(page, "tool/@plug");
      expectSameFrame(plug, grip, 1e-4, "plug vs evaluated grip");
      // Unrelated explicit instance unchanged.
      expectNear(
        await bb(page, "pos", "bystander"),
        [9, 9, 9],
        1e-6,
        "bystander",
      );
    },
  );

  await ctx.scenario(
    "composition",
    "converse: the aligning instance's own anchor is moved by a named IK pose",
    async () => {
      const r = await realizeOk(page, {
        snapshot: alignSeed(),
        entries: [A],
        target: { kind: "composition", id: "arm_follows_post" },
      });
      expect(r.warnings.map((w) => w.code)).not.toContain(
        "realize.alignment-unconverged",
      );
      const post = await frameOf(page, "post/@plug");
      const grip = await frameOf(page, "actor/@grip");
      expectSameFrame(grip, post, 1e-4, "grip vs post plug");
      expectNear(
        await bb(page, "pos", "post"),
        [6, 0, 1],
        1e-6,
        "post unmoved",
      );
      // The arm still reaches its asset-space target from the aligned placement.
      const actor = await frameOf(page, "actor");
      const end = await frameOf(page, "actor/hand");
      const want = inFrame(actor, [1, 2, 1]);
      expectNear(end.t, want, IK_EPS, "hand at asset target");
    },
  );

  await ctx.scenario(
    "composition",
    "composition-space IK target on the target instance; coupled placement is diagnosed",
    async () => {
      const r = await realizeOk(page, {
        snapshot: alignSeed(),
        entries: [A],
        target: { kind: "composition", id: "scene_follow" },
      });
      expect(r.ik.map((o) => o.status)).toEqual(["satisfied"]);
      const grip = await frameOf(page, "actor/@grip");
      // Composition point (2,1,4) is where the grip lands (README oracle).
      expectNear(grip.t, [2, 1, 4], IK_EPS, "grip at composition target");
      expectSameFrame(
        await frameOf(page, "tool/@plug"),
        grip,
        1e-4,
        "plug vs grip",
      );
      await ctx.resetProjects();

      // The aligned arm's own composition-space target and its placement depend on each other:
      // the post is not at the target, so no placement satisfies both. Say so, do not claim it.
      const c = await realizeOk(page, {
        snapshot: alignSeed(),
        entries: [A],
        target: { kind: "composition", id: "coupled" },
      });
      expect(c.warnings.map((w) => w.code)).toContain(
        "realize.alignment-unconverged",
      );
    },
  );
}
