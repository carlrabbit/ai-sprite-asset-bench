/**
 * composition: instance placement, full-frame anchor alignment and the explicit static-inspection
 * boundary for compositions that declare motion.
 */
import { expect } from "bun:test";
import { exampleDocuments } from "../../tests/fixtures/realization/example";
import { transformSeed } from "../../tests/fixtures/realization/seeds";
import {
  expectNear,
  type Failure,
  type GroupContext,
  realize,
  realizeOk,
} from "../context";
import { bb, type FrameJson } from "../probe";

const T = "transform.voxel";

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
}
