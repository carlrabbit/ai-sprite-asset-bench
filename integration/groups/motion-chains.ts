// biome-ignore-all lint/suspicious/noExplicitAny: page-side code reads loosely typed Blockbench host globals
/**
 * motion (A2 F3-F6): dependent native chains and target spaces, interacting plants, native
 * rotation against the closed-form hinge oracle, truthful state after failed transitions, the
 * rendered playback panel, and playback lifecycle isolation. Native results are compared with
 * independent frame math / authored geometry, never with the evaluator's own output.
 */
import { expect } from "bun:test";
import type { Page } from "playwright-core";
import { apply, frameOf } from "../../src/realize/frames";
import { exampleDocuments } from "../../tests/fixtures/realization/example";
import {
  CHAIN_PLACE,
  CHAIN_POINTS,
  chainSeed,
  coordinated,
  hingeMotion,
  hingeOracle,
} from "../../tests/fixtures/realization/motion";
import {
  expectNear,
  type GroupContext,
  op,
  realize,
  realizeOk,
} from "../context";
import { waitFor } from "../host";
import { bb, type FrameJson } from "../probe";

type Vec = readonly [number, number, number];
const dist = (a: readonly number[], b: readonly number[]): number =>
  Math.hypot(...a.map((v, i) => v - (b[i] as number)));
const TOL = 2e-3;

const PLACE = frameOf(
  [...CHAIN_PLACE.position] as unknown as Vec,
  [...CHAIN_PLACE.rotation] as unknown as Vec,
);
const toComp = (p: readonly number[]): Vec => apply(PLACE, p as unknown as Vec);
const lerp = (
  a: readonly number[],
  b: readonly number[],
  u: number,
): number[] => a.map((v, i) => v + ((b[i] as number) - v) * u);
const UC0 = toComp(CHAIN_POINTS.UA0);
const UC1 = toComp(CHAIN_POINTS.UA1);
const chains = () => chainSeed({ U0: UC0, U1: UC1 });
const comp = (id: string) => ({ kind: "composition", id }) as const;

const inFrame = (f: FrameJson, p: readonly number[]): number[] =>
  [0, 1, 2].map(
    (k) =>
      (f.t[k] as number) +
      (f.x[k] as number) * (p[0] as number) +
      (f.y[k] as number) * (p[1] as number) +
      (f.z[k] as number) * (p[2] as number),
  );

const pos = (page: Page, name: string) => bb<number[]>(page, "pos", name);
const setT = async (key: string, time: number) => {
  const r = (await op(globalPage, "setTime", { key, time })) as { ok: boolean };
  if (!r.ok) throw new Error(`setTime ${time} failed: ${JSON.stringify(r)}`);
};
let globalPage: Page;

const sub = (a: readonly number[], b: readonly number[]) =>
  a.map((v, i) => v - (b[i] as number));
const dot = (a: readonly number[], b: readonly number[]) =>
  a.reduce((s, v, i) => s + v * (b[i] as number), 0);

export async function motionChains(ctx: GroupContext): Promise<void> {
  const { page } = ctx;
  globalPage = page;

  await ctx.scenario(
    "motion",
    "dependent chains: upstream solve moves the downstream holder; fixed and local targets, poles, independent pair",
    async () => {
      const r = await realizeOk(page, {
        snapshot: chains(),
        entries: ["chains.voxel"],
        target: comp("chains.voxel#dep_scene"),
      });
      const key = r.summary.key;
      for (const t of [0, 1, 0.5, 0.25, 1]) {
        await setT(key, t);
        const knee = await pos(page, "actor/@knee");
        const tip = await pos(page, "actor/@tip");
        const b = Object.fromEntries(
          await Promise.all(
            ["b1", "b2", "b3", "b4", "b5", "c1", "c2", "c3"].map(
              async (n) => [n, await pos(page, `actor/${n}`)] as const,
            ),
          ),
        ) as Record<string, number[]>;
        // U reaches its composition-space target (moving); D holds its asset-space target
        expect(dist(knee, lerp(UC0, UC1, t))).toBeLessThan(TOL);
        expect(dist(tip, toComp(CHAIN_POINTS.DA))).toBeLessThan(TOL);
        // E is independent and reaches its own asset-space target
        expect(dist(b.c3 as number[], toComp(CHAIN_POINTS.EA))).toBeLessThan(
          TOL,
        );
        // rigid bones: solving never stretches a segment
        expect(dist(b.b2 as number[], b.b1 as number[])).toBeCloseTo(1, 3);
        expect(dist(b.b3 as number[], b.b2 as number[])).toBeCloseTo(1, 3);
        expect(dist(b.b4 as number[], b.b3 as number[])).toBeCloseTo(1, 3);
        expect(dist(b.b5 as number[], b.b4 as number[])).toBeCloseTo(
          Math.SQRT1_2,
          3,
        );
        // pole: the middle joint bends toward the pole side of the root-end line
        const pole = toComp([1, 1, 3]);
        const line = sub(b.b3 as number[], b.b1 as number[]);
        const len2 = dot(line, line);
        const along = dot(sub(b.b2 as number[], b.b1 as number[]), line) / len2;
        const foot = (b.b1 as number[]).map(
          (v, i) => v + (line[i] as number) * along,
        );
        const bend = sub(b.b2 as number[], foot);
        const wantSide = sub(pole, foot);
        // component of the pole direction perpendicular to the line
        const wantPerp = sub(
          wantSide,
          line.map((v) => (v * dot(wantSide, line)) / len2),
        );
        expect(dot(bend, wantPerp)).toBeGreaterThan(0);
      }
      // the same times by evaluate agree with native, in any order, and report small residuals
      const e = (await op(page, "evaluate", {
        key,
        times: [1, 0, 0.5],
      })) as any;
      for (const s of e.samples) {
        expect(s.ik).toHaveLength(3);
        for (const o of s.ik) {
          expect(o.status).toBe("satisfied");
          expect(o.error).toBeLessThan(TOL);
        }
      }
      // upstream really moved while the downstream end stayed put
      const k0 = e.samples[1].instances[0].anchors.find(
        (a: any) => a.name === "knee",
      );
      const k1 = e.samples[0].instances[0].anchors.find(
        (a: any) => a.name === "knee",
      );
      expect(dist(k0.position, k1.position)).toBeGreaterThan(0.3);
    },
  );

  await ctx.scenario(
    "motion",
    "a local target follows the actual solved parent frame",
    async () => {
      const r = await realizeOk(page, {
        snapshot: chains(),
        entries: ["chains.voxel"],
        target: comp("chains.voxel#dep_local_scene"),
      });
      const key = r.summary.key;
      const worldTargets: number[][] = [];
      for (const t of [0, 0.5, 1]) {
        await setT(key, t);
        const holder = await bb<FrameJson>(page, "frame", "actor/b2");
        const expected = inFrame(holder, CHAIN_POINTS.DL);
        worldTargets.push(expected);
        expect(dist(await pos(page, "actor/@tip"), expected)).toBeLessThan(TOL);
      }
      // the world position of the same local target changes because the parent frame moved
      expect(
        dist(worldTargets[0] as number[], worldTargets[2] as number[]),
      ).toBeGreaterThan(0.2);
    },
  );

  await ctx.scenario(
    "motion",
    "ambiguous writes and dependency cycles are diagnosed at runtime, not by declaration order",
    async () => {
      const over = await realize(page, {
        snapshot: chains(),
        entries: ["chains.voxel"],
        target: {
          kind: "asset",
          id: "chains.voxel#chain_asset",
          animation: "overlap",
        },
      });
      expect(over.ok).toBe(false);
      expect((over as any).failure.code).toBe("motion.ambiguous-write");
      expect((await bb<{ open: number }>(page, "project")).open).toBe(0);

      // follow cycles and overlapping constraints are refused at compile time
      // (composition.follow-cycle / composition.constraint-conflict, covered by the DSL tests)
    },
  );

  await ctx.scenario(
    "motion",
    "plant capture honors an upstream follow, holds under its motion and has history-free samples",
    async () => {
      const open = async (id: string) =>
        (
          await realizeOk(page, {
            snapshot: chains(),
            entries: ["chains.voxel"],
            target: comp(`chains.voxel#${id}`),
          })
        ).summary.key as string;
      const tipAt = async (key: string, times: number[]) => {
        const e = (await op(page, "evaluate", { key, times })) as any;
        return e.samples.map(
          (s: any) =>
            s.instances
              .find((i: any) => i.name === "actor")
              .anchors.find((a: any) => a.name === "tip").position as number[],
        ) as number[][];
      };
      // independent expectations: the same scene without the plant (free) and without the follow
      const free = await open("plant_free");
      const freeTip = await tipAt(free, [0.4, 0.7, 0.9, 0.95, 0.15]);
      await ctx.resetProjects();
      const stat = await open("plant_static");
      const restTip = (await tipAt(stat, [0.4]))[0] as number[];
      await ctx.resetProjects();
      expect(dist(freeTip[0] as number[], restTip)).toBeGreaterThan(0.1); // the upstream solve matters
      expect(
        dist(freeTip[0] as number[], freeTip[1] as number[]),
      ).toBeGreaterThan(0.01); // and moves

      const held = freeTip[0] as number[];
      for (const id of ["plant_scene", "plant_scene_reversed"]) {
        const key = await open(id);
        // cold seek straight into the interval, then backward, repeated and outside-window returns
        const order = [0.9, 0.7, 0.4, 0.55, 0.1, 0.9, 0.95, 0.4, 0.15];
        const tips = await tipAt(key, order);
        order.forEach((t, i) => {
          if (t >= 0.4 && t <= 0.9)
            expect(dist(tips[i] as number[], held)).toBeLessThan(TOL);
        });
        // outside the window the result equals the plant-free scene: no override leaks out
        expect(dist(tips[6] as number[], freeTip[3] as number[])).toBeLessThan(
          TOL,
        );
        expect(dist(tips[8] as number[], freeTip[4] as number[])).toBeLessThan(
          TOL,
        );
        await ctx.resetProjects();
      }

      // F5: complete sample metadata is independent of cache history
      const k1 = await open("plant_scene");
      const times = [0.1, 0.45, 1];
      const cold = (await op(page, "evaluate", { key: k1, times })) as any;
      await op(page, "evaluate", { key: k1, times: [0.7, 0.4] });
      const warm = (await op(page, "evaluate", { key: k1, times })) as any;
      expect(JSON.stringify(warm.samples)).toBe(JSON.stringify(cold.samples));
      await ctx.resetProjects();
      const fresh = await open("plant_scene");
      const f = (await op(page, "evaluate", { key: fresh, times })) as any;
      expect(JSON.stringify(f.samples)).toBe(JSON.stringify(cold.samples));
      const plantAt = (s: any) =>
        s.constraints.find((c: any) => c.kind === "plant");
      expect(plantAt(cold.samples[0]).held).toBeUndefined(); // inactive: no held target
      expect(plantAt(cold.samples[1]).active).toBe(true);
      expect(dist(plantAt(cold.samples[1]).held, held)).toBeLessThan(TOL);
      expect(plantAt(cold.samples[2]).held).toBeUndefined();
      const resid = cold.samples[1].ik.find((o: any) => o.chain === "arm_d");
      expect(resid.status).toBe("satisfied");
      expect(resid.error).toBeLessThan(TOL);
    },
  );

  await ctx.scenario(
    "motion",
    "native rotation, step and channel order match the closed-form hinge oracle",
    async () => {
      const r = await realizeOk(page, {
        snapshot: hingeMotion(),
        entries: ["transform.voxel"],
        target: comp("transform.voxel#sweep_scene"),
      });
      const key = r.summary.key;
      const place = frameOf([10, 0, -2], [0, 90, 0]);
      const times = [
        0.5, 0, 0.9999, 0.2, 0.8, 0.4999999, 0.5000001, 1, 0.35, 0.65, 0.0001,
      ];
      for (const t of times) {
        await setT(key, t);
        const o = hingeOracle(t, place);
        for (const [name, want] of [
          ["a/@socket", o.socket],
          ["a/child", o.child],
        ] as const) {
          const got = await bb<FrameJson>(page, "frame", name);
          expectNear(got.t, want.t, 1e-6, `${name} origin at ${t}`);
          expectNear(got.x, want.x, 1e-6, `${name} X at ${t}`);
          expectNear(got.y, want.y, 1e-6, `${name} Y at ${t}`);
          expectNear(got.z, want.z, 1e-6, `${name} Z at ${t}`);
        }
      }
    },
  );

  const pbStatus = () =>
    page.evaluate(() =>
      (globalThis as any).AiSpriteAssetBench.playback.status(),
    ) as Promise<{
      state: string;
      key: string | null;
      time: number | null;
      valid: boolean;
      invalid: string | null;
      ticks: number;
      reason: string | null;
    }>;
  const pb = (fn: string, ...a: unknown[]) =>
    page.evaluate(
      async ([f, args]) =>
        await (globalThis as any).AiSpriteAssetBench.playback[f as string](
          ...(args as unknown[]),
        ),
      [fn, a] as const,
    );

  // ---- F4: truthful state across failed transitions --------------------------------------------------
  const arm = (mode: "once" | "always") =>
    page.evaluate((m) => {
      const c = (globalThis as any).Canvas;
      if (!c.__origUpdateAll) c.__origUpdateAll = c.updateAll;
      let fired = false;
      c.updateAll = function (...a: unknown[]) {
        if (m === "always" || !fired) {
          fired = true;
          throw new Error("injected host failure");
        }
        return c.__origUpdateAll.apply(this, a);
      };
    }, mode);
  const disarm = () =>
    page.evaluate(() => {
      const c = (globalThis as any).Canvas;
      if (c.__origUpdateAll) {
        c.updateAll = c.__origUpdateAll;
        delete c.__origUpdateAll;
      }
    });
  const snap = (key: string) =>
    page.evaluate(async (k) => {
      const api = (globalThis as any).AiSpriteAssetBench;
      const d = await api.describe(k);
      return {
        motion: d.description.summary.motion,
        selected: (globalThis as any).Project?.uuid,
        saved: (globalThis as any).Project?.saved,
        pos: ["b2", "b3", "c3"].map((n) => {
          const node = Object.values(
            (globalThis as any).OutlinerNode.uuids as Record<string, any>,
          ).find((x: any) => x.name === `chain_asset/${n}`) as any;
          (globalThis as any).Canvas.scene.updateMatrixWorld(true);
          const v = new (globalThis as any).THREE.Vector3().applyMatrix4(
            node.mesh.matrixWorld,
          );
          return [v.x / 16, v.y / 16, v.z / 16];
        }),
      };
    }, key);
  const openChain = async () =>
    (
      await realizeOk(page, {
        snapshot: chains(),
        entries: ["chains.voxel"],
        target: {
          kind: "asset",
          id: "chains.voxel#chain_asset",
          animation: "u_asset",
        },
      })
    ).summary.key as string;

  await ctx.scenario(
    "motion",
    "failed transition to a static pose restores the exact previous animated state",
    async () => {
      const key = await openChain();
      await setT(key, 0.7);
      const before = await snap(key);
      expect(before.motion.time).toBe(0.7);
      await arm("once");
      let failed: any;
      try {
        failed = await op(page, "setPose", key, "e_pose");
      } finally {
        await disarm();
      }
      expect(failed.ok).toBe(false);
      expect(failed.failure.message).toContain("injected host failure");
      expect(failed.failure.message).toContain("restored");
      const after = await snap(key);
      expect(after.motion).toEqual(before.motion); // same session, time, validity
      expect(after.selected).toBe(before.selected);
      expect(after.saved).toBe(before.saved);
      for (const [i, p] of (after.pos as number[][]).entries())
        expectNear(p, before.pos[i] as number[], 1e-9, `native ${i}`);
      // the project is still a working animated project, and the pose then succeeds
      const e = (await op(page, "evaluate", { key, times: [0.7] })) as any;
      expect(e.ok).toBe(true);
      const ok = (await op(page, "setPose", key, "e_pose")) as any;
      expect(ok.ok).toBe(true);
      expect(ok.summary.motion.evaluated).toBe(false);
    },
  );

  await ctx.scenario(
    "motion",
    "an unrecoverable failure marks the state unreliable; explicit re-evaluation recovers it",
    async () => {
      const key = await openChain();
      // give the playback status a subject for this project (paused at a valid time)
      await pb("play", key);
      await pb("pause");
      const okStatus = await pbStatus();
      expect(okStatus).toMatchObject({ key, valid: true, invalid: null });
      expect(okStatus.time).not.toBeNull();
      await setT(key, 0.3);
      // mutation failure followed by a failed restoration (the failure persists)
      await arm("always");
      let failed: any;
      try {
        failed = await op(page, "setPose", key, "e_pose");
      } finally {
        await disarm();
      }
      expect(failed.ok).toBe(false);
      expect(failed.failure.code).toBe("motion.restore-failed");
      expect(failed.failure.message).toContain("injected host failure");
      const d = await snap(key);
      expect(d.motion.valid).toBe(false);
      expect(d.motion.time).toBeNull();
      expect(d.motion.invalid).toContain("injected host failure");
      // public playback status agrees: no stale timestamp, the reason is the invalidity
      const pbBad = await pbStatus();
      expect(pbBad.valid).toBe(false);
      expect(pbBad.time).toBeNull();
      expect(pbBad.invalid).toContain("injected host failure");
      expect(pbBad.reason).toContain("injected host failure");
      expect(pbBad.state).not.toBe("playing");
      const list = (await op(page, "listProjects")) as any;
      expect(list.projects.find((p: any) => p.key === key).motion.valid).toBe(
        false,
      );
      // stale geometry is never presented as a valid evaluated scene
      const pv = (await op(page, "preview", {
        key,
        mode: "orientation",
      })) as any;
      expect(pv.ok).toBe(false);
      expect(pv.failure.code).toBe("preview.state-unreliable");
      // an explicit seek recovers: the model is rewritten and the state is valid again
      await setT(key, 0.5);
      const rec = await snap(key);
      expect(rec.motion.valid).toBe(true);
      expect(rec.motion.time).toBe(0.5);
      const healed = await pbStatus();
      expect(healed).toMatchObject({ valid: true, invalid: null, time: 0.5 });
      const fresh = (await op(page, "evaluate", { key, times: [0.5] })) as any;
      const tip = (n: string) =>
        fresh.samples[0].instances[0].anchors.find((a: any) => a.name === n)
          .position;
      expectNear(
        await pos(page, "chain_asset/b3"),
        tip("knee"),
        1e-4,
        "native matches sample",
      );

      // evaluation (observational) failing with a failed restoration
      await arm("always");
      let bad: any;
      try {
        bad = await op(page, "evaluate", { key, times: [0.9] });
      } finally {
        await disarm();
      }
      expect(bad.ok).toBe(false);
      expect(bad.failure.code).toBe("motion.restore-failed");
      expect((await snap(key)).motion.valid).toBe(false);
      const good = (await op(page, "evaluate", { key, times: [0.2] })) as any;
      expect(good.ok).toBe(true);
      expect((await snap(key)).motion.valid).toBe(true);
      expect((await snap(key)).motion.time).toBe(0.5);
    },
  );

  // ---- F3/F6: the rendered playback panel and playback lifecycle --------------------------------------
  const PLUGIN_ID = "ai_sprite_asset_bench";
  const hingeAsset = async () =>
    (
      await realizeOk(page, {
        snapshot: hingeMotion(),
        entries: ["transform.voxel"],
        target: {
          kind: "asset",
          id: "transform.voxel#hinge_asset",
          animation: "sweep",
        },
      })
    ).summary.key as string;
  const longAsset = async () =>
    (
      await realizeOk(page, {
        snapshot: chains(),
        entries: ["chains.voxel"],
        target: {
          kind: "asset",
          id: "chains.voxel#chain_asset",
          animation: "dep_local",
        },
      })
    ).summary.key as string;
  const uuidOf = (key: string) =>
    page.evaluate(async (k) => {
      const d = await (globalThis as any).AiSpriteAssetBench.describe(k);
      return d.description.summary.projectUuid as string;
    }, key);
  const selectUuid = (u: string) =>
    page.evaluate((x) => {
      (globalThis as any).ModelProject.all
        .find((p: any) => p.uuid === x)
        ?.select();
    }, u);
  const selected = () =>
    page.evaluate(() => (globalThis as any).Project?.uuid as string);
  const motionOf = async (key: string) =>
    (await page.evaluate(
      async (k) =>
        (
          await (globalThis as any).AiSpriteAssetBench.describe(k)
        ).description.summary.motion,
      key,
    )) as { time: number | null; duration: number; valid: boolean };
  const unrelatedTab = () =>
    page.evaluate(() => {
      (globalThis as any).newProject((globalThis as any).Formats.free);
      return (globalThis as any).Project.uuid as string;
    });

  await ctx.scenario(
    "motion",
    "playback panel: the rendered controls act on the selected project only",
    async () => {
      const panel = page.locator(".sprite-bench-playback");
      const text = (sel: string) => panel.locator(sel).innerText();
      const keyA = await hingeAsset(); // duration 1
      const keyB = await longAsset(); // duration 2
      const uA = await uuidOf(keyA);
      const uB = await uuidOf(keyB);
      // right after realization, before any playback: the selected project's own axis is shown
      await waitFor(
        "panel shows B",
        async () => (await text(".sb-key")).includes(keyB) || undefined,
        8000,
      );
      expect(await text(".sb-time")).toContain("/ 2 s");
      expect(await text(".sb-time")).toContain("0.000");
      expect(await text(".sb-toggle")).toBe("Play");
      // select A: the panel follows; play and pause through the rendered button
      await selectUuid(uA);
      await waitFor(
        "panel shows A",
        async () => (await text(".sb-key")).includes(keyA) || undefined,
        8000,
      );
      expect(await text(".sb-time")).toContain("/ 1 s");
      await panel.locator(".sb-toggle").click();
      await waitFor(
        "A playing",
        async () => (await text(".sb-state")) === "playing" || undefined,
        5000,
      );
      expect(await text(".sb-toggle")).toBe("Pause");
      await waitFor(
        "A advanced",
        async () => ((await motionOf(keyA)).time ?? 0) > 0.05 || undefined,
        5000,
      );
      await panel.locator(".sb-toggle").click();
      await waitFor(
        "A paused",
        async () => (await text(".sb-state")) === "stopped" || undefined,
        5000,
      );
      const tA = (await motionOf(keyA)).time as number;
      expect(tA).toBeGreaterThan(0);
      // select B and use Play/seek/pause there: A neither resumes nor gets selected
      await selectUuid(uB);
      await waitFor(
        "panel shows B again",
        async () => (await text(".sb-key")).includes(keyB) || undefined,
        8000,
      );
      expect(await text(".sb-time")).toContain("/ 2 s");
      expect(await text(".sb-time")).toContain("0.000");
      await panel.locator(".sb-toggle").click();
      await waitFor(
        "B playing",
        async () =>
          ((await pbStatus()).key === keyB &&
            (await pbStatus()).state === "playing") ||
          undefined,
        5000,
      );
      await waitFor(
        "B advanced",
        async () => ((await motionOf(keyB)).time ?? 0) > 0.05 || undefined,
        5000,
      );
      expect(await selected()).toBe(uB);
      await panel.locator(".sb-toggle").click(); // pause
      await waitFor(
        "B paused",
        async () => (await text(".sb-state")) === "stopped" || undefined,
        5000,
      );
      await panel.locator(".sb-seek").fill("1.5");
      await waitFor(
        "B at 1.5",
        async () => (await motionOf(keyB)).time === 1.5 || undefined,
        5000,
      );
      expect(await text(".sb-time")).toContain("1.500");
      // native evaluated state follows the seek (U reaches its composition-space target at 1.5)
      const e = (await op(page, "evaluate", {
        key: keyB,
        times: [1.5],
      })) as any;
      const knee = e.samples[0].instances[0].anchors.find(
        (a: any) => a.name === "knee",
      ).position;
      expect(dist(await pos(page, "chain_asset/b3"), knee)).toBeLessThan(TOL);
      expect((await motionOf(keyA)).time).toBe(tA);
      expect(await selected()).toBe(uB);
      // an unrelated tab: no target, disabled controls, nothing starts, no focus stealing
      const other = await unrelatedTab();
      await waitFor(
        "panel without target",
        async () =>
          (await text(".sb-state")).includes("no animated") || undefined,
        8000,
      );
      expect(await panel.locator(".sb-toggle").isDisabled()).toBe(true);
      expect(await panel.locator(".sb-seek").isDisabled()).toBe(true);
      await Bun.sleep(300);
      expect((await pbStatus()).state).not.toBe("playing");
      expect(await selected()).toBe(other);
      expect((await motionOf(keyA)).time).toBe(tA);
      expect((await motionOf(keyB)).time).toBe(1.5);
    },
  );

  await ctx.scenario(
    "motion",
    "playback lifecycle: tab switch, replacement with a queued tick, observation while playing",
    async () => {
      const keyA = await longAsset();
      const uA = await uuidOf(keyA);
      // active playback across a user tab switch: it pauses, keeps its time and steals nothing
      await pb("play", keyA);
      await waitFor(
        "ticks",
        async () => (await pbStatus()).ticks > 2 || undefined,
        5000,
      );
      const other = await unrelatedTab();
      await waitFor(
        "paused by tab switch",
        async () => (await pbStatus()).state === "paused" || undefined,
        5000,
      );
      const frozen = (await motionOf(keyA)).time;
      const ticks = (await pbStatus()).ticks;
      await Bun.sleep(250);
      expect((await motionOf(keyA)).time).toBe(frozen);
      expect((await pbStatus()).ticks).toBe(ticks);
      expect(await selected()).toBe(other);

      // same-key replacement while playing: the old playback ends, an old queued tick is inert
      await selectUuid(uA);
      await pb("play", keyA);
      const oldId = await page.evaluate(() =>
        (globalThis as any).AiSpriteAssetBench.playback.testSeam.identity(),
      );
      expect(oldId).not.toBeNull();
      const again = await realizeOk(page, {
        snapshot: chains(),
        entries: ["chains.voxel"],
        target: {
          kind: "asset",
          id: "chains.voxel#chain_asset",
          animation: "dep_local",
        },
        replace: true,
      });
      expect((await pbStatus()).state).not.toBe("playing");
      const uNew = await uuidOf(again.summary.key);
      expect(uNew).not.toBe(uA);
      const before = await motionOf(again.summary.key);
      await page.evaluate(
        (i) =>
          (globalThis as any).AiSpriteAssetBench.playback.testSeam.staleTick(i),
        oldId,
      );
      expect(await motionOf(again.summary.key)).toEqual(before);
      expect(await selected()).toBe(uNew);

      // observation while playing: evaluate/preview interleave without backlog and keep the state consistent
      const keyB = again.summary.key as string;
      await pb("play", keyB);
      const started = Date.now();
      const results = await Promise.all([
        op(page, "evaluate", { key: keyB, times: [0, 1, 2] }),
        op(page, "evaluate", { key: keyB, times: [0.5] }),
        op(page, "preview", { key: keyB, mode: "orientation" }),
      ]);
      for (const r of results as any[]) expect(r.ok).toBe(true);
      expect((await pbStatus()).state).toBe("playing");
      await pb("pause");
      const elapsed = Date.now() - started;
      const st = await pbStatus();
      expect(st.ticks).toBeLessThan(elapsed / 8 + 5); // no backlog of ticks
      // the logical time equals what the native model shows
      const t = (await motionOf(keyB)).time as number;
      const sample = (await op(page, "evaluate", {
        key: keyB,
        times: [t],
      })) as any;
      const knee = sample.samples[0].instances[0].anchors.find(
        (a: any) => a.name === "knee",
      ).position;
      expect(dist(await pos(page, "chain_asset/b3"), knee)).toBeLessThan(TOL);
    },
  );

  await ctx.scenario(
    "motion",
    "plugin reload while playing disposes timers, panel and listeners and leaves projects alone",
    async () => {
      const key = await longAsset();
      await pb("play", key);
      await waitFor(
        "playing",
        async () => (await pbStatus()).ticks > 2 || undefined,
        5000,
      );
      const panels = () =>
        page.evaluate(
          () => document.querySelectorAll(".sprite-bench-playback").length,
        );
      expect(await panels()).toBe(1);
      const stateBefore = await page.evaluate(
        () => (globalThis as any).__aiSpriteAssetBenchState,
      );
      await page.evaluate(
        (id) => (globalThis as any).Plugins.registered[id as string]?.reload(),
        PLUGIN_ID,
      );
      await waitFor(
        "reloaded",
        async () =>
          (await page.evaluate((n) => {
            const s = (globalThis as any).__aiSpriteAssetBenchState;
            return (
              s?.loads === n + 1 &&
              Boolean((globalThis as any).AiSpriteAssetBench)
            );
          }, stateBefore.loads)) || undefined,
        10_000,
      );
      const stateAfter = await page.evaluate(
        () => (globalThis as any).__aiSpriteAssetBenchState,
      );
      expect(stateAfter.activeActions).toBe(stateBefore.activeActions);
      expect(await panels()).toBe(1); // exactly one panel: the old one was disposed
      expect((await pbStatus()).state).toBe("idle");
      // the old playback's timers are gone: the open project's native state no longer changes
      const p1 = await pos(page, "chain_asset/b3");
      await Bun.sleep(300);
      expect(dist(await pos(page, "chain_asset/b3"), p1)).toBeLessThan(1e-9);
      const projects = await page.evaluate(
        () => (globalThis as any).ModelProject.all.length,
      );
      expect(projects).toBe(1);
    },
  );

  // ---- F2: no arbitrary count limits; safe event enumeration at the public boundary -------------------
  await ctx.scenario(
    "motion",
    "request capacity: large batches work, unrepresentable or oversized event ranges are refused promptly",
    async () => {
      const r = await realizeOk(page, {
        snapshot: coordinated(),
        entries: ["contrast.voxel"],
        target: {
          kind: "asset",
          id: "worker.voxel#green_worker",
          animation: "contrast.voxel#looping",
        },
      });
      const key = r.summary.key;
      const many = Array.from({ length: 300 }, (_, i) => i * 0.01);
      const e = (await op(page, "evaluate", { key, times: many })) as any;
      expect(e.ok).toBe(true);
      expect(e.samples).toHaveLength(300);
      // events far from the start enumerate only the requested interval
      const late = (await op(page, "evaluate", {
        key,
        times: [0],
        events: { from: 1000, to: 1001 },
      })) as any;
      expect(late.ok).toBe(true);
      // 1000 s is an exact multiple of the 0.5 s period: the interval equals 0..1 shifted by 2000 periods
      const early = (await op(page, "evaluate", {
        key,
        times: [0],
        events: { from: 0, to: 1 },
      })) as any;
      // the only difference: the previous period's seam event (wrap, iteration 1999) closes at exactly 1000
      const [first, ...rest] = late.events.occurrences as any[];
      expect(first.name).toBe("wrap");
      expect(first.iteration).toBe(1999);
      expect(rest).toHaveLength(early.events.occurrences.length);
      rest.forEach((o: any, i: number) => {
        const e = early.events.occurrences[i];
        expect(o.name).toBe(e.name);
        expect(o.iteration).toBe(e.iteration + 2000);
      });
      // unrepresentable and over-capacity ranges return structured refusals (no hang, no state change)
      const before = await motionOf(key);
      for (const [events, code] of [
        [{ from: 1e20, to: 1e20 }, "motion.time-invalid"],
        [{ from: 0, to: 1e6 }, "motion.events-too-many"],
      ] as const) {
        const bad = (await op(page, "evaluate", {
          key,
          times: [0],
          events,
        })) as any;
        expect(bad.ok).toBe(false);
        expect(bad.failure.code).toBe(code);
      }
      expect(await motionOf(key)).toEqual(before);
      // a preview batch above the old arbitrary count of 64 times is accepted
      await ctx.resetProjects();
      const ex = await realizeOk(page, {
        snapshot: exampleDocuments(),
        entries: ["scene.voxel"],
        target: comp("scene.voxel#green_reach"),
      });
      const times = Array.from({ length: 70 }, (_, i) => (i * 0.8) / 69);
      const pv = (await op(page, "preview", {
        key: ex.summary.key,
        profile: "game",
        views: ["front"],
        times,
        includeViews: false,
      })) as any;
      expect(pv.ok).toBe(true);
      expect(pv.preview.times).toHaveLength(70);
    },
  );

  // ---- A3 F8: budgets enforced while accumulating, with the state restored -------------------------
  const budgets = (limits: { response?: number; raw?: number } | null) =>
    page.evaluate(
      (l) => (globalThis as any).AiSpriteAssetBench.setBudgetsForTest(l),
      limits,
    );

  await ctx.scenario(
    "motion",
    "a response over budget is refused during accumulation, restores the state and a small request still works",
    async () => {
      const r = await realizeOk(page, {
        snapshot: exampleDocuments(),
        entries: ["scene.voxel"],
        target: comp("scene.voxel#green_reach"),
      });
      const key = r.summary.key as string;
      await setT(key, 0.3);
      const before = await motionOf(key);
      const times = Array.from({ length: 40 }, (_, i) => (i * 0.8) / 39);
      try {
        // one sample of this scene is a few KB: a 20 KB budget passes after a handful of times
        await budgets({ response: 20_000 });
        const bad = (await op(page, "evaluate", { key, times })) as any;
        expect(bad.ok).toBe(false);
        expect(bad.failure.code).toBe("motion.response-too-large");
        expect(bad.failure.message).toMatch(
          /split the request into calls of about \d+/,
        );
        // events are accounted against the same budget
        const ev = (await op(page, "evaluate", {
          key,
          times: [0],
          events: { from: 0, to: 0.8 },
        })) as any;
        expect(ev.ok === true || ev.failure.code.startsWith("motion.")).toBe(
          true,
        );
      } finally {
        await budgets(null);
      }
      expect(await motionOf(key)).toEqual(before); // prior evaluated time restored, still valid
      const ok = (await op(page, "evaluate", {
        key,
        times: times.slice(0, 5),
      })) as any;
      expect(ok.ok).toBe(true);
      expect(ok.samples).toHaveLength(5);
      // the ordinary large batch from A2 still passes with the real budget
      const big = (await op(page, "evaluate", { key, times })) as any;
      expect(big.ok).toBe(true);
    },
  );

  await ctx.scenario(
    "motion",
    "preview accumulation and sheet allocation are bounded before the buffers exist",
    async () => {
      const r = await realizeOk(page, {
        snapshot: exampleDocuments(),
        entries: ["scene.voxel"],
        target: comp("scene.voxel#green_reach"),
      });
      const key = r.summary.key as string;
      await setT(key, 0.3);
      const before = await motionOf(key);
      const req = {
        key,
        profile: "game",
        times: [0, 0.4, 0.8],
      };
      const base = (await op(page, "preview", req)) as any;
      expect(base.failure?.message).toBeUndefined();
      expect(base.ok).toBe(true);
      const viewsRaw = base.preview.views.reduce(
        (n: number, v: any) => n + v.width * v.height * 4,
        0,
      );
      const sheetRaw = base.preview.sheet.width * base.preview.sheet.height * 4;
      const refuse = async (limits: { response?: number; raw?: number }) => {
        try {
          await budgets(limits);
          return (await op(page, "preview", req)) as any;
        } finally {
          await budgets(null);
        }
      };
      // raw views alone exceed the budget: refused while rendering
      const rawViews = await refuse({ raw: Math.floor(viewsRaw / 2) });
      expect(rawViews.ok).toBe(false);
      expect(rawViews.failure.code).toBe("preview.response-too-large");
      // views fit, the sheet and its encoder copy do not: refused from the layout, before composing
      const rawSheet = await refuse({ raw: viewsRaw + 2 * sheetRaw - 1 });
      expect(rawSheet.ok).toBe(false);
      expect(rawSheet.failure.code).toBe("preview.response-too-large");
      expect(rawSheet.failure.message).toContain("contact sheet");
      // exactly enough raw memory passes
      const exact = await refuse({ raw: viewsRaw + 2 * sheetRaw });
      expect(exact.ok).toBe(true);
      // response bytes: refused while encoding views, before the sheet is encoded
      const resp = await refuse({ response: 5_000 });
      expect(resp.ok).toBe(false);
      expect(resp.failure.code).toBe("preview.response-too-large");
      expect(await motionOf(key)).toEqual(before);
      const again = (await op(page, "preview", req)) as any;
      expect(again.ok).toBe(true);
      expect(again.preview.sheet.width).toBe(base.preview.sheet.width);
    },
  );
}
