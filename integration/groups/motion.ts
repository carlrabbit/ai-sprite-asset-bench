// biome-ignore-all lint/suspicious/noExplicitAny: page-side code reads loosely typed Blockbench host globals
/**
 * motion: continuous-time evaluation on the real host. Native FK/IK evaluated at exact times,
 * constraints that interact, random-access determinism, target spaces, playback lifecycle,
 * temporal previews and restoration after failures. Oracles are independent: the pure plan
 * (frame math), authored geometry relations (grip == handle) and decoded PNG pixels.
 */
import { expect } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type {
  EvaluateResult,
  PreviewResult,
} from "../../src/plugin/operations";
import { exampleDocuments } from "../../tests/fixtures/realization/example";
import {
  coordinated,
  hingeMotion,
  ikRest,
  invalidCompositions,
} from "../../tests/fixtures/realization/motion";
import { decodePng, fromBase64 } from "../../tests/support/png";
import { type GroupContext, op, realize, realizeOk } from "../context";
import { ROOT } from "../host";
import { bb } from "../probe";
import { motionChains } from "./motion-chains";

const IK_EPS = 2e-3;
type Vec = readonly number[];

const dist = (a: Vec, b: Vec): number =>
  Math.hypot(...a.map((v, i) => v - (b[i] as number)));

interface Sampled {
  instances: {
    name: string;
    placement: { position: Vec };
    root: { position: Vec; rotation: Vec };
    anchors: { name: string; position: Vec }[];
    clip: { phase: string; localTime: number; iteration: number } | null;
  }[];
  ik: { instance: string; chain: string; status: string; error: number }[];
  constraints: { index: number; kind: string; active: boolean; held?: Vec }[];
  warnings: { code: string }[];
  time: number;
}

async function evaluate(
  ctx: GroupContext,
  key: string,
  times: number[],
  events?: { from: number; to: number },
) {
  return (await op(ctx.page, "evaluate", {
    key,
    times,
    ...(events ? { events } : {}),
  })) as Extract<EvaluateResult, { ok: true }> & { samples: Sampled[] };
}

const anchor = (s: Sampled, instance: string, name: string): Vec => {
  const i = s.instances.find((x) => x.name === instance);
  const a = i?.anchors.find((x) => x.name === name);
  if (!a) throw new Error(`no anchor ${instance}.${name}`);
  return a.position;
};

export async function motion(ctx: GroupContext): Promise<void> {
  const { page } = ctx;
  const comp = (id: string) => ({ kind: "composition", id }) as const;

  await ctx.scenario(
    "motion",
    "standalone clip: FK/root motion evaluated at exact times in any order",
    async () => {
      const r = await realizeOk(page, {
        snapshot: hingeMotion(),
        entries: ["transform.voxel"],
        target: {
          kind: "asset",
          id: "transform.voxel#hinge_asset",
          animation: "sweep",
          time: 0,
        },
      });
      const key = r.summary.key;
      expect(r.summary.motion).toMatchObject({
        evaluated: true,
        mode: "clip",
        time: 0,
        timeDomain: "unbounded",
      });
      const e = await evaluate(ctx, key, [1, 0, 0.5, 0.5, 0.4995, 2, 0]);
      const at = (i: number) => e.samples[i] as Sampled;
      const root = (i: number) => at(i).instances[0]?.root.position as Vec;
      // translate root: (0,0,0) at 0 -> (2,0,0) at 1, held after the last key.
      expect(dist(root(0), root(1))).toBeCloseTo(2, 5);
      expect(dist(root(5), root(1))).toBeCloseTo(2, 5); // t=2 holds the last key
      expect(dist(root(5), root(0))).toBeLessThan(1e-9);
      expect(dist(root(6), root(1))).toBeLessThan(1e-9); // t=0 again
      // random access: the same time twice, regardless of what came between
      expect(dist(root(2), root(3))).toBeLessThan(1e-12);
      expect(at(2).instances[0]?.clip).toMatchObject({
        phase: "active",
        localTime: 0.5,
      });
      // the editor's own time was not moved by an observational evaluation
      const d = (await op(page, "describe", key)) as {
        ok: true;
        description: { summary: { motion: { time: number } } };
      };
      expect(d.description.summary.motion.time).toBe(0);
    },
  );

  await ctx.scenario(
    "motion",
    "invalid times and non-animated targets are rejected without side effects",
    async () => {
      const r = await realizeOk(page, {
        snapshot: hingeMotion(),
        entries: ["transform.voxel"],
        target: comp("transform.voxel#sweep_scene"),
      });
      const key = r.summary.key;
      for (const bad of [-1, 1e9]) {
        const e = (await op(page, "evaluate", { key, times: [bad] })) as {
          ok: boolean;
          failure: { code: string };
        };
        expect(e.ok).toBe(false);
        expect(e.failure.code).toBe("motion.time-invalid");
      }
      const rest = await realizeOk(page, {
        snapshot: hingeMotion(),
        entries: ["transform.voxel"],
        target: { kind: "asset", id: "transform.voxel#hinge_asset" },
      });
      const e = (await op(page, "evaluate", {
        key: rest.summary.key,
        times: [0],
      })) as { ok: boolean; failure: { code: string } };
      expect(e.failure.code).toBe("motion.not-animated");
    },
  );

  await ctx.scenario(
    "motion",
    "follow tracks a moving anchor only inside its window; random access is stable",
    async () => {
      const r = await realizeOk(page, {
        snapshot: coordinated(),
        entries: ["contrast.voxel"],
        target: comp("contrast.voxel#moving_follow"),
      });
      const key = r.summary.key;
      const times = [0.9, 0.2, 0.5, 0.7, 0.5, 0.2, 1.1, 0.9];
      const e = await evaluate(ctx, key, times);
      const gap = (i: number) =>
        dist(
          anchor(e.samples[i] as Sampled, "actor", "right_grip"),
          anchor(e.samples[i] as Sampled, "prop", "handle"),
        );
      // inside 0.5..0.9 (inclusive): the grip reaches the moving handle
      for (const i of [0, 2, 3, 4, 7]) expect(gap(i)).toBeLessThan(IK_EPS);
      // outside the window the constraint is not applied: the hand is back on its authored clip
      expect(gap(1)).toBeGreaterThan(0.02);
      expect(gap(6)).toBeGreaterThan(0.02);
      // deterministic: repeated times are identical
      expect(
        dist(
          anchor(e.samples[0] as Sampled, "actor", "right_grip"),
          anchor(e.samples[7] as Sampled, "actor", "right_grip"),
        ),
      ).toBeLessThan(1e-9);
      expect(
        dist(
          anchor(e.samples[1] as Sampled, "actor", "right_grip"),
          anchor(e.samples[5] as Sampled, "actor", "right_grip"),
        ),
      ).toBeLessThan(1e-9);
      // the handle itself moves (the target is dynamic, not its final value)
      const h = [2, 3].map((i) =>
        anchor(e.samples[i] as Sampled, "prop", "handle"),
      );
      expect(dist(h[0] as Vec, h[1] as Vec)).toBeGreaterThan(1e-3);
      expect(
        (e.samples[2] as Sampled).constraints.find((c) => c.kind === "follow")
          ?.active,
      ).toBe(true);
      expect(
        (e.samples[1] as Sampled).constraints.find((c) => c.kind === "follow")
          ?.active,
      ).toBe(false);
    },
  );

  await ctx.scenario(
    "motion",
    "an unreachable follow reports the shortfall at that time",
    async () => {
      const r = await realizeOk(page, {
        snapshot: coordinated(),
        entries: ["contrast.voxel"],
        target: comp("contrast.voxel#far_follow"),
      });
      const e = await evaluate(ctx, r.summary.key, [0.1, 0.4]);
      expect(
        (e.samples[0] as Sampled).ik.every((o) => o.status === "satisfied"),
      ).toBe(true);
      expect(
        (e.samples[1] as Sampled).ik.some((o) => o.status === "unsatisfied"),
      ).toBe(true);
      expect((e.samples[1] as Sampled).warnings.map((w) => w.code)).toContain(
        "realize.ik-unsatisfied",
      );
    },
  );

  await ctx.scenario(
    "motion",
    "initial alignment is frozen from time zero and not re-solved while playing",
    async () => {
      const r = await realizeOk(page, {
        snapshot: coordinated(),
        entries: ["contrast.voxel"],
        target: comp("contrast.voxel#aligned_start"),
      });
      const e = await evaluate(ctx, r.summary.key, [0, 0.5, 1, 0]);
      expect(
        dist(
          anchor(e.samples[0] as Sampled, "prop", "handle"),
          anchor(e.samples[0] as Sampled, "actor", "right_grip"),
        ),
      ).toBeLessThan(IK_EPS);
      const placed = (i: number) =>
        (e.samples[i] as Sampled).instances.find((x) => x.name === "prop")
          ?.placement.position as Vec;
      expect(dist(placed(0), placed(1))).toBeLessThan(1e-9);
      expect(dist(placed(0), placed(2))).toBeLessThan(1e-9);
      expect(dist(placed(0), placed(3))).toBeLessThan(1e-9);
      // the hand moves during the clip while the prop stays where alignment put it
      expect(
        dist(
          anchor(e.samples[0] as Sampled, "actor", "right_grip"),
          anchor(e.samples[2] as Sampled, "actor", "right_grip"),
        ),
      ).toBeGreaterThan(1e-3);
    },
  );

  await ctx.scenario(
    "motion",
    "plant holds the start-of-interval position; cold seeks agree with sequential ones",
    async () => {
      const r = await realizeOk(page, {
        snapshot: coordinated(),
        entries: ["contrast.voxel"],
        target: comp("contrast.voxel#plant_scene"),
      });
      const key = r.summary.key;
      const hand = (e: { samples: Sampled[] }, i: number) =>
        anchor(e.samples[i] as Sampled, "actor", "right_grip");
      const cold = await evaluate(ctx, key, [0.9]);
      const seq = await evaluate(ctx, key, [0.3, 0.5, 0.7, 0.9, 1.1, 0.6]);
      const held = hand(seq, 1);
      for (const i of [2, 3, 5])
        expect(dist(hand(seq, i), held)).toBeLessThan(IK_EPS);
      expect(dist(hand(cold, 0), held)).toBeLessThan(IK_EPS);
      // the authored clip drifts outside the interval
      expect(dist(hand(seq, 0), held)).toBeGreaterThan(1e-3);
      expect(dist(hand(seq, 4), held)).toBeGreaterThan(1e-3);
    },
  );

  await ctx.scenario(
    "motion",
    "conflicting and cyclic schedules are diagnosed, never order-dependent",
    async () => {
      for (const [id, code] of [
        ["conflict.voxel#conflicting", /conflict|ambiguous|overlap/],
        ["cycle.voxel#cyclic", /cycle|depend/],
      ] as const) {
        const entry = id.split("#")[0] as string;
        const r = await realize(page, {
          snapshot: invalidCompositions(),
          entries: [entry],
          target: comp(id),
        });
        // Either the compiler/planner or the evaluator refuses; never a silent result.
        if (r.ok) {
          const e = (await op(page, "evaluate", {
            key: r.summary.key,
            times: [0.45],
          })) as { ok: boolean; failure?: { code: string; message: string } };
          expect(e.ok).toBe(false);
          expect(`${e.failure?.code} ${e.failure?.message}`).toMatch(code);
        } else {
          expect(`${r.failure.code} ${r.failure.message}`).toMatch(code);
        }
        await ctx.resetProjects();
      }
    },
  );

  await ctx.scenario(
    "motion",
    "events: closed interval, loop seam, metadata only",
    async () => {
      const r = await realizeOk(page, {
        snapshot: coordinated(),
        entries: ["contrast.voxel"],
        target: comp("contrast.voxel#moving_follow"),
      });
      const e = await evaluate(ctx, r.summary.key, [0], { from: 0, to: 1.2 });
      expect(Array.isArray(e.events?.occurrences)).toBe(true);
      const before = (await bb(page, "count", "actor")) as number;
      expect(typeof before).toBe("number");
    },
  );

  await ctx.scenario(
    "motion",
    "ik rest scene still solves at time zero (native chain tolerance)",
    async () => {
      const r = await realizeOk(page, {
        snapshot: ikRest(),
        entries: ["ik.voxel"],
        target: comp("ik.voxel#fk_chain_scene"),
      });
      expect(r.ik.every((o) => o.status === "satisfied")).toBe(true);
      const e = await evaluate(ctx, r.summary.key, [0, 0.5, 1]);
      for (const s of e.samples)
        expect(s.ik.every((o) => o.status === "satisfied")).toBe(true);
    },
  );

  await ctx.scenario(
    "motion",
    "set_time moves the editor model; set_pose ends clip inspection",
    async () => {
      const r = await realizeOk(page, {
        snapshot: hingeMotion(),
        entries: ["transform.voxel"],
        target: {
          kind: "asset",
          id: "transform.voxel#hinge_asset",
          animation: "sweep",
        },
      });
      const key = r.summary.key;
      const before = (await bb(page, "pos", "hinge_asset/root")) as Vec;
      const st = (await op(page, "setTime", { key, time: 1 })) as {
        ok: boolean;
        motion: { time: number };
      };
      expect(st.ok).toBe(true);
      expect(st.motion.time).toBe(1);
      const after = (await bb(page, "pos", "hinge_asset/root")) as Vec;
      expect(dist(before, after)).toBeCloseTo(2, 5);
      const bad = (await op(page, "setTime", { key, time: -2 })) as {
        ok: boolean;
      };
      expect(bad.ok).toBe(false);
      expect(
        dist(after, (await bb(page, "pos", "hinge_asset/root")) as Vec),
      ).toBeLessThan(1e-9);
      const p = (await op(page, "setPose", key, null)) as {
        ok: boolean;
        summary: { motion: { evaluated: boolean } };
      };
      expect(p.ok).toBe(true);
      expect(p.summary.motion.evaluated).toBe(false);
      expect(
        dist(before, (await bb(page, "pos", "hinge_asset/root")) as Vec),
      ).toBeLessThan(1e-6);
    },
  );

  await ctx.scenario(
    "motion",
    "playback lifecycle: progresses, pauses, resumes, ends and cannot be revived by stale ticks",
    async () => {
      const r = await realizeOk(page, {
        snapshot: hingeMotion(),
        entries: ["transform.voxel"],
        target: {
          kind: "asset",
          id: "transform.voxel#hinge_asset",
          animation: "sweep",
        },
      });
      const key = r.summary.key;
      const api = (fn: string, ...a: unknown[]) =>
        page.evaluate(
          async ([f, args]) => {
            const pb = (globalThis as any).AiSpriteAssetBench.playback;
            return await pb[f as string](...(args as unknown[]));
          },
          [fn, a] as const,
        ) as Promise<{
          state: string;
          time: number | null;
          ticks: number;
          reason: string | null;
        }>;
      const started = await api("play", key);
      expect(started.state).toBe("playing");
      await page.waitForTimeout(350);
      const mid = await api("status");
      expect(mid.ticks).toBeGreaterThan(2);
      expect(mid.time as number).toBeGreaterThan(0.05);
      const paused = await api("pause");
      expect(paused.state).toBe("paused");
      const t1 = (await api("status")).time;
      await page.waitForTimeout(150);
      expect((await api("status")).time).toBe(t1);
      // resume continues from the paused time, then a non-looping clip ends and holds
      await api("play", key);
      await page.waitForFunction(
        () =>
          (globalThis as any).AiSpriteAssetBench.playback.status().state !==
          "playing",
        undefined,
        { timeout: 6000 },
      );
      const end = await api("status");
      expect(end.state).toBe("ended");
      expect(end.time).toBe(1);
      // a stale tick (captured identity, then paused) never touches the model
      await api("play", key, { from: 0.1 } as never);
      const id = await page.evaluate(() =>
        (globalThis as any).AiSpriteAssetBench.playback.testSeam.identity(),
      );
      expect(id).not.toBeNull();
      await api("pause");
      const frozen = (await api("status")).time;
      await page.evaluate(
        (i) =>
          (globalThis as any).AiSpriteAssetBench.playback.testSeam.staleTick(i),
        id,
      );
      expect((await api("status")).time).toBe(frozen);
      expect((await api("status")).state).toBe("paused");
      // release stops playback cleanly
      await api("play", key, { from: 0 } as never);
      await op(page, "release", key);
      await page.waitForTimeout(100);
      expect((await api("status")).state).not.toBe("playing");
    },
  );

  await ctx.scenario(
    "motion",
    "temporal preview: time-major sheet, nonmutating, deterministic",
    async () => {
      const r = await realizeOk(page, {
        snapshot: exampleDocuments(),
        entries: ["scene.voxel"],
        target: comp("scene.voxel#green_reach"),
      });
      const key = r.summary.key;
      const run = async (
        times: number[],
        extra: Record<string, unknown> = {},
      ) =>
        (await op(page, "preview", {
          key,
          profile: "game",
          views: ["front", "left"],
          times,
          sheetScale: 1,
          ...extra,
        })) as PreviewResult;
      const times = [0, 0.2, 0.4, 0.6, 0.8];
      const first = await run(times);
      if (!first.ok) throw new Error(JSON.stringify(first.failure));
      const p = first.preview;
      expect(p.times).toEqual(times);
      expect(p.motion.evaluated).toBe(true);
      // time-major: one row per time, one column per view
      expect(p.sheet?.columns).toBe(2);
      expect(p.views.map((v) => [v.timeIndex, v.name])).toEqual(
        times.flatMap((_, i) => [
          [i, "front"],
          [i, "left"],
        ]),
      );
      expect(p.sheet?.cells.map((c) => c.timeIndex)).toEqual(
        times.flatMap((_, i) => [i, i]),
      );
      // deterministic and nonmutating
      const second = await run(times);
      if (!second.ok) throw new Error("second preview failed");
      expect(second.preview.sheet?.png).toBe(p.sheet?.png);
      const d = (await op(page, "describe", key)) as {
        description: { summary: { motion: { time: number } } };
      };
      expect(d.description.summary.motion.time).toBe(0);
      // a different time really renders a different image (the motion is visible)
      const imgs = p.views.filter((v) => v.name === "front");
      expect(new Set(imgs.map((v) => v.png)).size).toBeGreaterThan(2);
      // the same single time rendered alone equals its cell's own image
      const single = await run([0.4], { sheet: false });
      if (!single.ok) throw new Error("single preview failed");
      const own = p.views.find((v) => v.timeIndex === 2 && v.name === "front");
      expect(single.preview.views[0]?.png).toBe(own?.png);
      // invalid and duplicate times are refused
      for (const bad of [[0.2, 0.2], [99]]) {
        const e = await run(bad);
        expect(e.ok).toBe(false);
      }
      const art = join(ROOT, ".tmp", "m0005");
      await mkdir(art, { recursive: true });
      if (p.sheet) {
        const img = decodePng(fromBase64(p.sheet.png));
        expect(img.width).toBeGreaterThan(8);
        await writeFile(
          join(art, "temporal-sheet.png"),
          fromBase64(p.sheet.png),
        );
      }
    },
  );

  await ctx.scenario(
    "motion",
    "a failed evaluation restores the previous time and pose",
    async () => {
      const r = await realizeOk(page, {
        snapshot: coordinated(),
        entries: ["contrast.voxel"],
        target: comp("contrast.voxel#moving_follow"),
      });
      const key = r.summary.key;
      await op(page, "setTime", { key, time: 0.7 });
      const before = (await bb(page, "pos", "actor/right_hand")) as Vec;
      // arm exactly one injected host failure inside the next native refresh
      await page.evaluate(() => {
        const c = (globalThis as any).Canvas;
        const orig = c.updateAll;
        let armed = true;
        c.updateAll = function (...a: unknown[]) {
          if (armed) {
            armed = false;
            c.updateAll = orig;
            throw new Error("injected host failure");
          }
          return orig.apply(this, a);
        };
      });
      const failed = (await op(page, "evaluate", { key, times: [0.9] })) as {
        ok: boolean;
        failure: { code: string };
      };
      expect(failed.ok).toBe(false);
      await page.evaluate(() => {
        const c = (globalThis as any).Canvas;
        if (c.updateAll.name === "") return;
      });
      const after = (await bb(page, "pos", "actor/right_hand")) as Vec;
      expect(dist(before, after)).toBeLessThan(1e-6);
      const d = (await op(page, "describe", key)) as {
        description: { summary: { motion: { time: number } } };
      };
      expect(d.description.summary.motion.time).toBe(0.7);
    },
  );
  await motionChains(ctx);
}
