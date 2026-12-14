// @ts-nocheck -- page-side code uses host globals (Animation, NullObject, THREE, ...) whose published blockbench-types lag the 5.2.4 host and clash with the DOM `Animation`; src/plugin/native.ts carries the narrow typings the product uses. Research code only.
// biome-ignore-all lint/suspicious/noExplicitAny: experiments evaluate loosely typed host globals
// M0005 Step 1 research experiments (disposable). Each experiment returns plain JSON that the runner
// stores; the numbers quoted in docs/research/animation-evaluation.md come from results.json.

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "playwright-core";
import {
  eulerMatrix,
  type Mat3,
  mulMat,
  type Vec3,
} from "../../../src/dsl/math";
import {
  apply,
  compose,
  type Frame,
  frameOf,
  invert,
  matrixToEuler,
} from "../../../src/realize/frames";
import {
  coordinated,
  hingeMotion,
  ikMotion,
  ikRest as ikMotionRest,
  invalidCompositions,
} from "./fixtures";

export interface Lab {
  readonly page: Page;
  readonly art: string;
  readonly profile: string;
  log(...args: unknown[]): void;
}
type Experiment = (lab: Lab) => Promise<unknown>;

const M5 = <T>(lab: Lab, fn: string, ...args: unknown[]): Promise<T> =>
  lab.page.evaluate(
    ([f, a]) => (window as any).M5[f as string](...(a as unknown[])),
    [fn, args] as const,
  ) as Promise<T>;

const png = async (lab: Lab, name: string, b64: string) =>
  writeFile(join(lab.art, name), Buffer.from(b64, "base64"));

const maxAbs = (a: readonly number[], b: readonly number[]) =>
  Math.max(...a.map((v, i) => Math.abs(v - (b[i] as number))));

/** Largest difference between two world frames (translation and basis vectors). */
interface FrameJson {
  t: Vec3;
  x: Vec3;
  y: Vec3;
  z: Vec3;
}
const frameDiff = (a: FrameJson, b: FrameJson) =>
  Math.max(
    maxAbs(a.t, b.t),
    maxAbs(a.x, b.x),
    maxAbs(a.y, b.y),
    maxAbs(a.z, b.z),
  );
const toJson = (f: Frame): FrameJson => ({
  t: f.t,
  x: [f.r[0], f.r[3], f.r[6]],
  y: [f.r[1], f.r[4], f.r[7]],
  z: [f.r[2], f.r[5], f.r[8]],
});

// ---- independent closed-form oracle for the hinge/sweep fixture --------------------------------
// Rig (tests/fixtures/realization/seeds.ts transformSeed): root pos (1,2,3) rot (0,0,90);
// child pos (2,1,0) rot (90,0,0); socket on child pos (1,0,2) rot (0,90,0). Instance placement is
// supplied by the caller. Offsets: child rotate Y 170 -> -170 over [0.2, 0.8] (shortest path: the
// angle increases through 180), child translate step, root translate linear.

const rotY = (deg: number): Mat3 => eulerMatrix([0, deg, 0]);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function hingeOracle(
  tau: number,
  placement: Frame,
  opts: { childStep: boolean; active: boolean } = {
    childStep: true,
    active: true,
  },
): { socket: FrameJson; child: FrameJson; childPivot: Vec3 } {
  if (!opts.active) tau = Number.NaN; // before clip start: rest
  const u = Number.isNaN(tau) ? Number.NaN : clamp01((tau - 0.2) / 0.6);
  const yAngle = Number.isNaN(u) ? 0 : 170 + 20 * u; // 170 -> 190 (== -170): the short way, through 180
  const childT: Vec3 =
    !opts.childStep || Number.isNaN(tau)
      ? [0, 0, 0]
      : tau >= 1
        ? [1, 1, 0]
        : tau >= 0.5
          ? [1, 0, 0]
          : [0, 0, 0];
  const rootT: Vec3 = [Number.isNaN(tau) ? 0 : 2 * clamp01(tau), 0, 0];
  const rootLocal: Frame = frameOf([1 + rootT[0], 2, 3], [0, 0, 90]);
  const childRest = eulerMatrix([90, 0, 0]);
  // Rrest * Roffset, translation offset in the parent's local frame added to the rest position.
  const childLocal: Frame = {
    r: mulMat(childRest, rotY(yAngle)),
    t: [2 + childT[0], 1 + childT[1], 0 + childT[2]],
  };
  const socketLocal = frameOf([1, 0, 2], [0, 90, 0]);
  const rootW = compose(placement, rootLocal);
  const childW = compose(rootW, childLocal);
  const socketW = compose(childW, socketLocal);
  return {
    socket: toJson(socketW),
    child: toJson(childW),
    childPivot: childW.t,
  };
}

// ---- IK oracle: arm rig of the M0003 ik seed ---------------------------------------------------
// root pos (1,0,2) rot (0,90,0); shoulder (0,1,0); elbow (1,0,0); hand (0.75,0,0); pole (3,1,2) asset.
// Instance placement (4,0,3) rot (0,0,90). The clip rotates root by Z 0 -> 30 (offset after rest).
export const ARM_PLACE: Frame = frameOf([4, 0, 3], [0, 0, 90]);
export const rootFrameAt = (tau: number): Frame => ({
  r: mulMat(eulerMatrix([0, 90, 0]), eulerMatrix([0, 0, 30 * clamp01(tau)])),
  t: [1, 0, 2],
});
/** Two-bone analytic solution (independent of the host): elbow position for a reachable target. */
export function analyticElbow(
  shoulder: Vec3,
  target: Vec3,
  pole: Vec3,
  l1: number,
  l2: number,
): Vec3 {
  const sub = (a: Vec3, b: Vec3): Vec3 => [
    a[0] - b[0],
    a[1] - b[1],
    a[2] - b[2],
  ];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = (a: Vec3) => Math.hypot(...a);
  const d = sub(target, shoulder);
  const D = len(d);
  const u: Vec3 = [d[0] / D, d[1] / D, d[2] / D];
  const p = sub(pole, shoulder);
  const k = dot(p, u);
  const perp: Vec3 = [p[0] - k * u[0], p[1] - k * u[1], p[2] - k * u[2]];
  const pl = len(perp);
  const n: Vec3 = [perp[0] / pl, perp[1] / pl, perp[2] / pl];
  const a = (l1 * l1 - l2 * l2 + D * D) / (2 * D);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  return [
    shoulder[0] + a * u[0] + h * n[0],
    shoulder[1] + a * u[1] + h * n[1],
    shoulder[2] + a * u[2] + h * n[2],
  ];
}
export function armOracle(tau: number, assetTarget: Vec3) {
  const rootW = compose(ARM_PLACE, rootFrameAt(tau));
  const shoulder = apply(
    compose(rootW, frameOf([0, 1, 0], [0, 0, 0])),
    [0, 0, 0],
  );
  const target = apply(ARM_PLACE, assetTarget);
  const pole = apply(ARM_PLACE, [3, 1, 2]);
  return {
    shoulder,
    target,
    pole,
    elbow: analyticElbow(shoulder, target, pole, 1, 0.75),
    reach: 1.75,
  };
}
export const toLocal = (tau: number, assetPoint: Vec3): Vec3 =>
  apply(invert(rootFrameAt(tau)), assetPoint);

interface IkSpec {
  fk: { group: string; offset: Vec3 }[];
  controller: "local";
  target: Vec3; // physical, local space
  times: number[];
  read: string[];
}
async function nativeIkStatic(lab: Lab, spec: IkSpec) {
  return lab.page.evaluate(async (sp) => {
    const bb = (window as any).__bb;
    const find = (n: string) => Group.all.find((g) => g.name === n) as any;
    const ctl = NullObject.all.find((n) => n.name === "actor/ik:reach") as any;
    const rest = ctl.mesh.fix_position.toArray();
    const anim = new Animation({ name: "ikfk", length: 1, loop: "hold" }).add(
      false,
    );
    const ca = anim.getBoneAnimator(ctl) as any;
    ca.addKeyframe({
      time: 0,
      channel: "position",
      data_points: [
        {
          x: sp.target[0] * 16 - rest[0],
          y: sp.target[1] * 16 - rest[1],
          z: sp.target[2] * 16 - rest[2],
        },
      ],
    });
    for (const f of sp.fk) {
      const a = anim.getBoneAnimator(find(f.group)) as any;
      a.quaternion_interpolation = true;
      a.addKeyframe({
        time: 0,
        channel: "rotation",
        data_points: [{ x: f.offset[0], y: f.offset[1], z: f.offset[2] }],
      });
    }
    anim.select();
    const rows: any[] = [];
    for (const t of sp.times) {
      Timeline.setTime(t);
      (Animator as any).preview();
      const o: any = { t };
      for (const n of sp.read) o[n] = bb.pos(n);
      rows.push(o);
    }
    anim.remove(false);
    (Animator as any).preview();
    return rows;
  }, spec);
}

// ---- generic page-side native-timeline driver (candidate A) -------------------------------------
interface NativeSpec {
  name: string;
  length: number;
  loop: "once" | "hold" | "loop";
  animators: {
    group: string; // native node name
    quat?: boolean; // per-animator quaternion interpolation
    channels: {
      channel: "rotation" | "position";
      interpolation: "linear" | "step";
      keys: { time: number; v: Vec3 }[];
    }[];
  }[];
  times: number[];
  read: string[]; // native node names whose world frames are returned per time
}

/** Build a native Animation, seek+preview at each time (no playback), read world frames, remove it. */
async function nativeEval(lab: Lab, spec: NativeSpec) {
  return lab.page.evaluate(async (sp) => {
    const t0 = performance.now();
    const anim = new Animation({
      name: sp.name,
      length: sp.length,
      loop: sp.loop,
    }).add(false);
    for (const a of sp.animators) {
      const g = Group.all.find((x) => x.name === a.group) as any;
      const an = anim.getBoneAnimator(g) as any;
      if (a.quat) an.quaternion_interpolation = true;
      for (const c of a.channels)
        for (const k of c.keys) {
          const m = c.channel === "position" ? 16 : 1;
          an.addKeyframe({
            time: k.time,
            channel: c.channel,
            interpolation: c.interpolation,
            data_points: [{ x: k.v[0] * m, y: k.v[1] * m, z: k.v[2] * m }],
          });
        }
    }
    const built = performance.now() - t0;
    anim.select();
    const out: any[] = [];
    const bb = (window as any).__bb;
    for (const t of sp.times) {
      const s0 = performance.now();
      Timeline.setTime(t);
      (Animator as any).preview();
      const frames: any = {};
      for (const n of sp.read) frames[n] = bb.frame(n);
      const rot: any = {};
      for (const a of sp.animators) {
        const g = Group.all.find((x) => x.name === a.group) as any;
        rot[a.group] = g.mesh.rotation
          .toArray()
          .slice(0, 3)
          .map((r: number) => (r * 180) / Math.PI);
      }
      out.push({ t, frames, rot, ms: performance.now() - s0 });
    }
    anim.remove(false);
    (Animator as any).preview();
    return { built, out };
  }, spec);
}
export const EXPERIMENTS: Record<string, Experiment> = {
  // ===================================================================================================
  // E1 (INV-01): installed host facts, mode/state lifecycle, serialization.
  // ===================================================================================================
  async "e1-host-api"(lab) {
    const open = await M5<any>(
      lab,
      "open",
      hingeMotion(),
      ["transform.voxel"],
      "sweep_scene",
    );
    const r = await lab.page.evaluate(async () => {
      const out: any = {};
      out.blockbench = Blockbench.version;
      out.format = { id: Format.id, name: Format.name };
      out.flags = {
        animation_mode: Format.animation_mode,
        quaternion_interpolation: Format.quaternion_interpolation,
        per_animator_rotation_interpolation:
          Format.per_animator_rotation_interpolation,
        animation_loop_wrapping: Format.animation_loop_wrapping,
        euler_order: Format.euler_order,
        animation_files: Format.animation_files,
      };
      out.settings = {
        animation_snap: (settings as any).animation_snap?.value,
        animation_sample_rate: (settings as any).animation_sample_rate?.value,
        default_keyframe_interpolation: (settings as any)
          .default_keyframe_interpolation?.value,
      };
      out.constructors = [
        "Animation",
        "Keyframe",
        "BoneAnimator",
        "NullObjectAnimator",
        "Timeline",
        "Animator",
      ].map((n) => [n, typeof (globalThis as any)[n]]);
      // Lifecycle: record state, create and select an animation, evaluate, restore.
      const snap = () => ({
        mode: Modes.id,
        animations: Animator.animations.length,
        selected: Animation.selected?.name ?? null,
        time: Timeline.time,
        playing: Timeline.playing,
        saved: Project.saved,
        undoDepth: (Undo as any).history?.length ?? null,
        projectCount: ModelProject.all.length,
      });
      out.before = snap();
      const group = Group.all.find((g) => g.name === "a/child") as any;
      const restRot = group.mesh.rotation.toArray();
      const anim = new Animation({
        name: "probe",
        length: 1,
        loop: "hold",
      }).add(false);
      out.afterAdd = snap();
      anim.select();
      out.afterSelectEditMode = snap();
      const animator = anim.getBoneAnimator(group) as any;
      animator.addKeyframe({
        time: 0,
        channel: "rotation",
        data_points: [{ x: 0, y: 0, z: 0 }],
      });
      animator.addKeyframe({
        time: 1,
        channel: "rotation",
        data_points: [{ x: 0, y: 90, z: 0 }],
      });
      Timeline.setTime(0.5);
      (Animator as any).preview();
      out.rotInEditModeAfterPreview = group.mesh.rotation.toArray();
      out.restRot = restRot;
      out.afterPreviewEditMode = snap();
      // Animate mode: required for the animation UI, not for evaluation.
      const modeBefore = Modes.id;
      let modeError: string | null = null;
      try {
        (Modes.options as any).animate.select();
      } catch (e) {
        modeError = String(e);
      }
      out.animateModeSelect = { error: modeError, mode: Modes.id, ...snap() };
      out.rotInAnimateMode = group.mesh.rotation.toArray();
      (Modes.options as any)[modeBefore].select();
      out.afterModeRestore = snap();
      anim.remove(false);
      (Animator as any).preview();
      out.afterRemove = snap();
      out.rotAfterRemove = group.mesh.rotation.toArray();
      // Serialization: does a saved model carry the temporary animation? (compile only, nothing written)
      const anim2 = new Animation({
        name: "inspection",
        length: 1,
        loop: "loop",
      }).add(false);
      const a2 = anim2.getBoneAnimator(group) as any;
      a2.addKeyframe({
        time: 0,
        channel: "rotation",
        data_points: [{ x: 0, y: 0, z: 0 }],
      });
      const compiled = Codecs.project.compile({
        compressed: false,
        absolute_paths: false,
      } as any);
      const parsed = JSON.parse(typeof compiled === "string" ? compiled : "{}");
      out.serialization = {
        keys: Object.keys(parsed),
        animations: (parsed.animations ?? []).map((a: any) => ({
          name: a.name,
          length: a.length,
          loop: a.loop,
          animators: Object.keys(a.animators ?? {}).length,
        })),
        formatVersion: parsed.meta?.format_version,
      };
      anim2.remove(false);
      out.afterSerialization = snap();
      return out;
    });
    await M5(lab, "close", open.id);
    return r;
  },
  // ===================================================================================================
  // E2 (INV-01/02): interpolation, rest composition, step/hold/loop/clamp, random access.
  // Candidates: A-euler (native defaults), A-quat (native per-animator quaternion flag),
  // B (explicit DSL-time sampler -> product plan/repose). Oracle: closed-form T*R.
  // ===================================================================================================
  async "e2-transform"(lab) {
    const times = [
      0, 0.75, 0.25, 0.75, 0.2, 0.5, 0.8, 1, 1.5, 0.1999, 0.2005, 0.7995,
      0.4996, 0.5,
    ];
    const place: Frame = frameOf([10, 0, -2], [0, 90, 0]);
    const rows: any[] = [];

    // B: explicit sampling through the product's own FK path (one session, one native project).
    const b = await M5<any>(
      lab,
      "open",
      hingeMotion(),
      ["transform.voxel"],
      "sweep_scene",
    );
    const bRows: any[] = [];
    for (const t of times) {
      const t0 = performance.now();
      const r = await M5<any>(lab, "baseline", b.id, t);
      bRows.push({
        t,
        socket: r.state.a.anchors.socket as FrameJson,
        child: r.state.a.bones.child as FrameJson,
        ms: performance.now() - t0,
      });
    }
    await M5(lab, "close", b.id);

    // A: native timeline on a REST project (native "rest" is the group rotation).
    const spec = (quat: boolean): NativeSpec => ({
      name: quat ? "sweep-quat" : "sweep-euler",
      length: 1,
      loop: "hold",
      animators: [
        {
          group: "a/root",
          channels: [
            {
              channel: "position",
              interpolation: "linear",
              keys: [
                { time: 0, v: [0, 0, 0] },
                { time: 1, v: [2, 0, 0] },
              ],
            },
          ],
        },
        {
          group: "a/child",
          quat,
          channels: [
            {
              channel: "rotation",
              interpolation: "linear",
              keys: [
                { time: 0.2, v: [0, 170, 0] },
                { time: 0.8, v: [0, -170, 0] },
              ],
            },
            {
              channel: "position",
              interpolation: "step",
              keys: [
                { time: 0, v: [0, 0, 0] },
                { time: 0.5, v: [1, 0, 0] },
                { time: 1, v: [1, 1, 0] },
              ],
            },
          ],
        },
      ],
      times,
      read: ["a/@socket", "a/child"],
    });
    const aRows: Record<string, any> = {};
    for (const quat of [false, true]) {
      const s = await M5<any>(
        lab,
        "open",
        hingeMotion(),
        ["transform.voxel"],
        "sweep_rest",
      );
      aRows[quat ? "native-quat" : "native-euler"] = await nativeEval(
        lab,
        spec(quat),
      );
      await M5(lab, "close", s.id);
    }

    for (let i = 0; i < times.length; i++) {
      const t = times[i] as number;
      const o = hingeOracle(t, place);
      const rec: any = {
        t,
        oracle: { socketT: o.socket.t, childPivot: o.childPivot },
      };
      rec.B = {
        socket: frameDiff(bRows[i].socket, o.socket),
        child: frameDiff(bRows[i].child, o.child),
        ms: bRows[i].ms,
      };
      for (const k of ["native-euler", "native-quat"]) {
        const f = aRows[k].out[i].frames;
        rec[k] = {
          socket: frameDiff(f["a/@socket"], o.socket),
          child: frameDiff(f["a/child"], o.child),
          socketT: f["a/@socket"].t,
        };
      }
      rows.push(rec);
    }
    return {
      note: "values are the max absolute difference (physical units / unit-vector components) from the closed-form world frame; times are composition seconds",
      rows,
      nativeTimings: {
        eulerBuildMs: aRows["native-euler"].built,
        quatBuildMs: aRows["native-quat"].built,
        quatSeekMeanMs:
          aRows["native-quat"].out.reduce((x: number, y: any) => x + y.ms, 0) /
          aRows["native-quat"].out.length,
        quatSeekMaxMs: Math.max(
          ...aRows["native-quat"].out.map((y: any) => y.ms),
        ),
        explicitBaselineMeanMs:
          bRows.reduce((x: number, y: any) => x + y.ms, 0) / bRows.length,
      },
      // the midpoint of the Euler-lerp path: native Euler component of the child at t=0.5 (DSL midpoint is Y 180 on Rrest)
      eulerMidpointDegrees: aRows["native-euler"].out[5].rot["a/child"],
      quatMidpointDegrees: aRows["native-quat"].out[5].rot["a/child"],
    };
  },
  // E2b: clip clock semantics. Loop wrap, nonloop clamp and a late clip start (before-start = rest).
  async "e2b-clock"(lab) {
    const rows: any[] = [];
    const ident = frameOf([0, 0, 0], [0, 0, 0]);
    const place: Frame = frameOf([10, 0, -2], [0, 90, 0]);
    const tracks = (shift: number) => ({
      root: {
        channel: "position" as const,
        interpolation: "linear" as const,
        keys: [
          { time: shift, v: [0, 0, 0] as Vec3 },
          { time: shift + 1, v: [2, 0, 0] as Vec3 },
        ],
      },
      rot: {
        channel: "rotation" as const,
        interpolation: "linear" as const,
        keys: [
          { time: shift + 0.2, v: [0, 170, 0] as Vec3 },
          { time: shift + 0.8, v: [0, -170, 0] as Vec3 },
        ],
      },
    });
    const mk = (
      name: string,
      loop: NativeSpec["loop"],
      shift: number,
      times: number[],
      length: number,
      step = false,
    ): NativeSpec => ({
      name,
      length,
      loop,
      times,
      read: ["a/@socket", "a/child"],
      animators: [
        { group: "a/root", channels: [tracks(shift).root] },
        {
          group: "a/child",
          quat: true,
          channels: [
            tracks(shift).rot,
            ...(step
              ? [
                  {
                    channel: "position" as const,
                    interpolation: "step" as const,
                    keys: [
                      { time: shift, v: [0, 0, 0] as Vec3 },
                      { time: shift + 0.5, v: [1, 0, 0] as Vec3 },
                      { time: shift + 1, v: [1, 1, 0] as Vec3 },
                    ],
                  },
                ]
              : []),
          ],
        },
      ],
    });
    const run = async (
      comp: string,
      spec: NativeSpec,
      restComp: string,
      oracleOf: (t: number) => any,
      bTimes: number[],
    ) => {
      const b = await M5<any>(
        lab,
        "open",
        hingeMotion(),
        ["transform.voxel"],
        comp,
      );
      const bRows: any[] = [];
      for (const t of bTimes) {
        const r = await M5<any>(lab, "baseline", b.id, t);
        bRows.push(r.state.a);
      }
      await M5(lab, "close", b.id);
      const s = await M5<any>(
        lab,
        "open",
        hingeMotion(),
        ["transform.voxel"],
        restComp,
      );
      const a = await nativeEval(lab, spec);
      await M5(lab, "close", s.id);
      return bTimes.map((t, i) => {
        const o = oracleOf(t);
        return {
          t,
          B: frameDiff(bRows[i].anchors.socket, o.socket),
          native: frameDiff((a.out[i] as any).frames["a/@socket"], o.socket),
        };
      });
    };
    // loop: native only wraps the playhead while playing; a seek beyond the length does not wrap.
    const loopTimes = [0.25, 1.25, 2.6, 1.0, 0];
    rows.push({
      case: "loop D=1: seek raw composition time (native 'loop' mode) vs DSL wrap",
      rows: await run(
        "sweep_loop_scene",
        mk("l", "loop", 0, loopTimes, 1),
        "rest_identity",
        (t) =>
          hingeOracle(t - Math.floor(t), ident, {
            childStep: false,
            active: true,
          }),
        loopTimes,
      ),
    });
    // same native animation, but the caller wraps the time first (what an explicit evaluator would do)
    const wrapped = loopTimes.map((t) => t - Math.floor(t));
    const wrappedNative = await (async () => {
      const s = await M5<any>(
        lab,
        "open",
        hingeMotion(),
        ["transform.voxel"],
        "rest_identity",
      );
      const a = await nativeEval(lab, mk("lw", "loop", 0, wrapped, 1));
      await M5(lab, "close", s.id);
      return a;
    })();
    rows.push({
      case: "loop D=1: caller wraps time before seeking native",
      rows: loopTimes.map((t, i) => ({
        t,
        native: frameDiff(
          (wrappedNative.out[i] as any).frames["a/@socket"],
          hingeOracle(wrapped[i] as number, ident, {
            childStep: false,
            active: true,
          }).socket,
        ),
      })),
    });
    // nonloop clamp past the end: native 'hold' vs 'once' (skipped past the end by stackAnimations)
    const clampTimes = [0.9, 1, 1.5, 3];
    for (const mode of ["hold", "once"] as const) {
      rows.push({
        case: `nonloop clamp, native loop=${mode}`,
        rows: await run(
          "sweep_scene",
          mk(`c${mode}`, mode, 0, clampTimes, 1, true),
          "sweep_rest",
          (t) =>
            hingeOracle(Math.min(t, 1), place, {
              childStep: true,
              active: true,
            }),
          clampTimes,
        ),
      });
    }
    // late start 0.25: shifting native keys does not reproduce 'before start = rest'
    const lateTimes = [0, 0.1, 0.25, 0.3, 0.7, 1.2, 1.25, 1.5];
    rows.push({
      case: "late start 0.25: native keys shifted by the start; before-start is rest in the DSL",
      rows: await run(
        "sweep_late_scene",
        mk("late", "hold", 0.25, lateTimes, 1.25, true),
        "rest_identity",
        (t) =>
          hingeOracle(Math.min(t - 0.25, 1), ident, {
            childStep: true,
            active: t >= 0.25,
          }),
        lateTimes,
      ),
    });
    return rows;
  },
  // ===================================================================================================
  // E3 (INV-01/02): IK. Native timeline controller keys in three holder spaces vs explicit
  // sampling (product repose), against an analytic two-bone solution, with a rotated instance and a
  // moving (rotating) chain-root parent.
  // ===================================================================================================
  async "e3-ik"(lab) {
    const keysT = [0, 0.5, 1];
    const assetPath: Vec3[] = [
      [1, 2, 1],
      [1.4, 1.6, 1.2],
      [1.5, 1.5, 1],
    ];
    const localPath = keysT.map((t, i) => toLocal(t, assetPath[i] as Vec3));
    const compPath = assetPath.map((p) => apply(ARM_PLACE, p));
    const r3 = (v: Vec3): Vec3 =>
      v.map((x) => Number(x.toFixed(9))) as unknown as Vec3;
    const src = ikMotion({
      asset: assetPath,
      local: localPath.map(r3),
      comp: compPath.map(r3),
    });
    const out: any = { paths: { assetPath, localPath, compPath } };
    const lerpPath = (p: Vec3[], t: number): Vec3 => {
      const tt = clamp01(t);
      const i = Math.min(1, Math.floor(tt * 2));
      const u = tt * 2 - i;
      const a = p[i] as Vec3;
      const b = p[i + 1] as Vec3;
      return [
        a[0] + (b[0] - a[0]) * u,
        a[1] + (b[1] - a[1]) * u,
        a[2] + (b[2] - a[2]) * u,
      ];
    };
    const targetWorld = (space: string, t: number): Vec3 => {
      if (space === "asset") return apply(ARM_PLACE, lerpPath(assetPath, t));
      if (space === "composition") return lerpPath(compPath, t);
      return apply(
        compose(ARM_PLACE, rootFrameAt(Math.min(t, 1))),
        lerpPath(localPath, t),
      );
    };
    const poleW = apply(ARM_PLACE, [3, 1, 2]);
    const shoulderAt = (t: number): Vec3 =>
      apply(
        compose(
          compose(ARM_PLACE, rootFrameAt(Math.min(t, 1))),
          frameOf([0, 1, 0], [0, 0, 0]),
        ),
        [0, 0, 0],
      );
    const judge = (space: string, t: number, hand: Vec3, elbow: Vec3) => {
      const tw = targetWorld(space, t);
      return {
        endToTarget: maxAbs(hand, tw),
        elbowToAnalytic: maxAbs(
          elbow,
          analyticElbow(shoulderAt(t), tw, poleW, 1, 0.75),
        ),
      };
    };

    // B: explicit sampling for each authored space.
    out.B = {} as any;
    for (const [comp, space] of [
      ["asset_scene", "asset"],
      ["local_scene", "local"],
      ["comp_scene", "composition"],
    ] as const) {
      const s = await M5<any>(lab, "open", src, ["ik.voxel"], comp);
      const rows: any[] = [];
      for (const t of [0, 0.5, 1, 0.25, 0.5, 0.75, 1.5]) {
        const r = await M5<any>(lab, "baseline", s.id, t);
        const tau = Math.min(t, 1);
        void tau;
        const hand = r.state.actor.bones.hand.t as Vec3;
        const elbow = r.state.actor.bones.elbow.t as Vec3;
        rows.push({
          t,
          ik: r.ik.map((k: any) => ({ status: k.status, error: k.error })),
          ...judge(space, t, hand, elbow),
          hand,
          elbow,
        });
      }
      await M5(lab, "close", s.id);
      out.B[space] = rows;
    }

    // A: native timeline. Controller keyframes in three holders on a REST project.
    const aOut: any = {};
    for (const space of ["local", "asset", "composition"] as const) {
      const s = await M5<any>(
        lab,
        "open",
        ikMotionRest(),
        ["ik.voxel"],
        "rest_scene",
      );
      const path =
        space === "local"
          ? localPath
          : space === "asset"
            ? assetPath
            : compPath;
      aOut[space] = await lab.page.evaluate(
        async ({ space, path, keysT }) => {
          const bb = (window as any).__bb;
          const find = (n: string) =>
            Group.all.find((g) => g.name === n) as any;
          const root = find("actor/root");
          const shoulder = find("actor/shoulder");
          const hand = find("actor/hand");
          const frame = find("actor");
          const pole = NullObject.all.find(
            (n) => n.name === "actor/pole:reach",
          ) as any;
          let ctl: any;
          if (space === "local")
            ctl = NullObject.all.find((n) => n.name === "actor/ik:reach");
          else {
            ctl = new NullObject({
              name: `probe/${space}`,
              ik_source: shoulder.uuid,
              ik_target: hand.uuid,
              ik_pole: pole.uuid,
            });
            ctl.addTo(space === "asset" ? frame : "root").init();
            // Rest position at the hand pivot (same convention as the product controller).
            const w = new THREE.Vector3();
            hand.mesh.getWorldPosition(w);
            if (space === "composition") ctl.position = [w.x, w.y, w.z];
            else {
              const inv = frame.mesh.matrixWorld.clone().invert();
              const p = w.clone().applyMatrix4(inv);
              ctl.position = [
                p.x + frame.origin[0],
                p.y + frame.origin[1],
                p.z + frame.origin[2],
              ];
            }
            Canvas.updateAll();
          }
          const rest = ctl.mesh.fix_position
            ? ctl.mesh.fix_position.toArray()
            : ctl.mesh.position.toArray();
          const anim = new Animation({
            name: `ik-${space}`,
            length: 1,
            loop: "hold",
          }).add(false);
          const ca = anim.getBoneAnimator(ctl) as any;
          keysT.forEach((t: number, i: number) => {
            const p = path[i];
            ca.addKeyframe({
              time: t,
              channel: "position",
              data_points: [
                {
                  x: p[0] * 16 - rest[0],
                  y: p[1] * 16 - rest[1],
                  z: p[2] * 16 - rest[2],
                },
              ],
            });
          });
          const ra = anim.getBoneAnimator(root) as any;
          ra.quaternion_interpolation = true;
          ra.addKeyframe({
            time: 0,
            channel: "rotation",
            data_points: [{ x: 0, y: 0, z: 0 }],
          });
          ra.addKeyframe({
            time: 1,
            channel: "rotation",
            data_points: [{ x: 0, y: 0, z: 30 }],
          });
          anim.select();
          const rows: any[] = [];
          for (const t of [0, 0.5, 1, 0.25, 0.5, 0.75, 1.5]) {
            Timeline.setTime(t);
            (Animator as any).preview();
            rows.push({
              t,
              hand: bb.pos("actor/hand"),
              elbow: bb.pos("actor/elbow"),
            });
          }
          anim.remove(false);
          (Animator as any).preview();
          if (space !== "local") ctl.remove(false);
          return { rest, rows };
        },
        { space, path, keysT },
      );
      await M5(lab, "close", s.id);
    }
    out.A = {};
    for (const space of ["local", "asset", "composition"] as const) {
      out.A[space] = aOut[space].rows.map((r: any) => ({
        t: r.t,
        ...judge(space, r.t, r.hand, r.elbow),
        handMinusB: maxAbs(
          r.hand,
          out.B[space].find(
            (b: any, _i: number) =>
              b.t === r.t &&
              out.B[space].indexOf(b) === aOut[space].rows.indexOf(r),
          ).hand,
        ),
        hand: r.hand,
        elbow: r.elbow,
      }));
    }
    return out;
  },
  // E3b: (1) FK offset on a chain bone plus an active target: explicit sampling (product baseline
  // = FK-posed start) vs native timeline (native IK resets chain bones to the rest rotation);
  // (2) an unreachable target: residual reporting.
  async "e3b-ik-baseline"(lab) {
    const src = ikMotion({
      asset: [
        [1, 2, 1],
        [1, 2, 1],
      ],
      local: [
        [1, 2, 0],
        [1, 2, 0],
      ],
      comp: [
        [2, 1, 4],
        [2, 1, 4],
      ],
    });
    const out: any = {};
    {
      const s = await M5<any>(lab, "open", src, ["ik.voxel"], "fk_chain_scene");
      const r = await M5<any>(lab, "baseline", s.id, 0.5);
      out.fkChainB = {
        ik: r.ik,
        hand: r.state.actor.bones.hand.t,
        elbow: r.state.actor.bones.elbow.t,
        shoulder: r.state.actor.bones.shoulder.t,
      };
      await M5(lab, "close", s.id);
      // A: same FK offset and same asset-space target (as a native local target equivalent at t=0).
      const s2 = await M5<any>(lab, "open", src, ["ik.voxel"], "rest_scene");
      const local = toLocal(0, [1, 2, 1]);
      out.fkChainA = (
        await nativeIkStatic(lab, {
          fk: [{ group: "actor/shoulder", offset: [0, 0, 50] }],
          controller: "local",
          target: local,
          times: [0.5],
          read: ["actor/hand", "actor/elbow", "actor/shoulder"],
        })
      )[0];
      out.fkChainDiff = {
        hand: maxAbs(out.fkChainA["actor/hand"], out.fkChainB.hand),
        elbow: maxAbs(out.fkChainA["actor/elbow"], out.fkChainB.elbow),
      };
      // Without the FK offset (both): the two routes agree.
      out.noFkA = (
        await nativeIkStatic(lab, {
          fk: [],
          controller: "local",
          target: local,
          times: [0.5],
          read: ["actor/hand", "actor/elbow"],
        })
      )[0];
      await M5(lab, "close", s2.id);
      const s3 = await M5<any>(lab, "open", src, ["ik.voxel"], "asset_scene");
      const r3 = await M5<any>(lab, "baseline", s3.id, 0);
      out.noFkB = {
        hand: r3.state.actor.bones.hand.t,
        elbow: r3.state.actor.bones.elbow.t,
      };
      out.noFkDiff = {
        hand: maxAbs(out.noFkA["actor/hand"], out.noFkB.hand),
        elbow: maxAbs(out.noFkA["actor/elbow"], out.noFkB.elbow),
      };
      await M5(lab, "close", s3.id);
    }
    {
      const s = await M5<any>(lab, "open", src, ["ik.voxel"], "far_scene");
      const r = await M5<any>(lab, "baseline", s.id, 1);
      const tw = apply(compose(ARM_PLACE, rootFrameAt(0)), [10, 1, 0]);
      const sh = apply(compose(ARM_PLACE, rootFrameAt(0)), [0, 1, 0]);
      const hand = r.state.actor.bones.hand.t as Vec3;
      out.unreachableB = {
        ik: r.ik,
        hand,
        targetWorld: tw,
        shoulder: sh,
        handDistFromShoulder: Math.hypot(
          hand[0] - sh[0],
          hand[1] - sh[1],
          hand[2] - sh[2],
        ),
        reach: 1.75,
      };
      await M5(lab, "close", s.id);
      const s2 = await M5<any>(lab, "open", src, ["ik.voxel"], "rest_scene");
      const a = (
        await nativeIkStatic(lab, {
          fk: [],
          controller: "local",
          target: [10, 1, 0],
          times: [1],
          read: ["actor/hand"],
        })
      )[0];
      out.unreachableA = {
        hand: a["actor/hand"],
        diffFromB: maxAbs(a["actor/hand"], hand),
      };
      await M5(lab, "close", s2.id);
    }
    return out;
  },
  // ===================================================================================================
  // E4 (INV-03): coordinated motion with the explicit scheduler prototype on the real host.
  // ===================================================================================================
  async "e4-composition"(lab) {
    const docs = coordinated();
    const out: any = {};
    const run = async (comp: string, times: number[]) => {
      const s = await M5<any>(
        lab,
        "open",
        docs,
        [comp === "green_reach" ? "scene.voxel" : "contrast.voxel"],
        comp,
      );
      const rows: any[] = [];
      for (const t of times) {
        const t0 = performance.now();
        const r = await M5<any>(lab, "evaluate", s.id, t);
        rows.push({ ...r, rtMs: performance.now() - t0 });
      }
      const counters = await M5<any>(lab, "counters", s.id);
      await M5(lab, "close", s.id);
      return { open: s, rows, counters };
    };
    const dist = (a: readonly number[], b: readonly number[]) =>
      Math.hypot(...a.map((v, i) => v - (b[i] as number)));

    // ---- 4a worked example: static prop; follow interval 0.4..0.8 inclusive; the fixed target equals the handle.
    {
      const r = await run("green_reach", [0.3, 0.4, 0.6, 0.8, 0.8000001, 0.9]);
      const handle: Vec3 = [-0.35, 0.9, 0.35];
      out.example = r.rows.map((x: any) => ({
        t: x.t,
        active: x.active,
        endToHandle: dist(x.ends["actor.right_arm"], handle),
        propHandle: x.state.prop.anchors.handle.t,
        ik: x.ik,
        applies: x.counters.applies,
      }));
    }

    // ---- 4b moving anchor, rotated actor, clip starts differ (actor at 0.1, prop at 0): follow 0.5..0.9
    {
      const times = [0.3, 0.5, 0.6, 0.9, 1.0, 0.7, 0.55, 0.7];
      const r = await run("moving_follow", times);
      const propAnchor = (t: number): Vec3 => {
        const tau = Math.min(t, 0.8);
        const k = tau / 0.8;
        const root: Frame = {
          r: eulerMatrix([0, 90 * k, 0]),
          t: [0.05 * k, 0.05 * k, 0],
        };
        const place = frameOf([-0.5375, 0.525, 0.1625], [0, 0, 0]);
        return apply(compose(place, root), [0.1875, 0.375, 0.1875]);
      };
      out.moving = r.rows.map((x: any) => {
        const expected = propAnchor(x.t);
        return {
          t: x.t,
          active: x.active,
          propHandleNative: x.state.prop.anchors.handle.t,
          propHandleOracle: expected,
          propErr: dist(x.state.prop.anchors.handle.t, expected),
          endToPropHandle: dist(
            x.ends["actor.right_arm"],
            x.state.prop.anchors.handle.t,
          ),
          ik: x.ik.map((k: any) => ({
            status: k.status,
            error: k.error,
            d: k.distanceFromRoot,
            reach: k.reach,
          })),
          applies: x.counters.applies,
          planMs: x.counters.planMs,
          hostMs: x.counters.hostMs,
          end: x.ends["actor.right_arm"],
        };
      });
      out.movingCounters = r.counters;
    }

    // ---- 4c plant: clip 'drifting' starts at 0.2; plant 0.5..0.9 (clip time 0.3..0.7, not zero)
    {
      const times = [0.7, 0.9, 0.6, 0.5, 1.0, 0.4, 0.7];
      const r = await run("plant_scene", times);
      const lerp = (tau: number): Vec3 => {
        const u = clamp01(tau);
        const a: Vec3 = [-0.35, 0.9, 0.35];
        const b: Vec3 = [-0.15, 0.6, 0.45];
        return [
          a[0] + (b[0] - a[0]) * u,
          a[1] + (b[1] - a[1]) * u,
          a[2] + (b[2] - a[2]) * u,
        ];
      };
      const held = lerp(0.5 - 0.2); // start-time baseline end (identity placement, asset == composition)
      out.plant = r.rows.map((x: any) => ({
        t: x.t,
        active: x.active,
        endToHeld: dist(x.ends["actor.right_arm"], held),
        endToTrack: dist(x.ends["actor.right_arm"], lerp(x.t - 0.2)),
        notes: x.notes,
        applies: x.counters.applies,
        ik: x.ik.map((k: any) => `${k.status}:${k.error.toExponential(1)}`),
      }));
      out.plantHeld = held;
    }

    // ---- 4d initial alignment with a non-rest time-zero clip
    {
      const r = await run("aligned_start", [0, 0.5, 1]);
      out.align = {
        placements: r.open.placements,
        rows: r.rows.map((x: any) => ({
          t: x.t,
          handleToGrip: frameDiff(
            x.state.prop.anchors.handle,
            x.state.actor.anchors.right_grip,
          ),
          propHandleT: x.state.prop.anchors.handle.t,
          gripT: x.state.actor.anchors.right_grip.t,
          ik: x.ik.map((k: any) => `${k.status}:${k.error.toExponential(1)}`),
        })),
      };
      // The same composition aligned from rest/instance pose only (static inspection of the product).
      const s = await M5<any>(
        lab,
        "open",
        {
          ...docs,
          "contrast.voxel": (docs["contrast.voxel"] as string).replace(
            "play raised at 0",
            "",
          ),
        },
        ["contrast.voxel"],
        "aligned_start",
      );
      out.align.restPlacement = s.placements;
      await M5(lab, "close", s.id);
    }
    return out;
  },
  // ===================================================================================================
  // E5 (INV-03/04): visual evidence through the product's actual private-renderer path, plus the
  // existing static-inspection preview for contrast.
  // ===================================================================================================
  async "e5-visual"(lab) {
    const docs = coordinated();
    const out: any = { sheets: {} };
    const sheet = async (
      comp: string,
      entry: string,
      times: number[],
      name: string,
      azimuth = 35,
      elevation = 20,
      ppu = 64,
    ) => {
      const s = await M5<any>(lab, "open", docs, [entry], comp);
      const rest = await M5<any>(
        lab,
        "render",
        s.id,
        [0],
        azimuth,
        elevation,
        ppu,
        "",
        true,
      );
      const motion = await M5<any>(
        lab,
        "render",
        s.id,
        times,
        azimuth,
        elevation,
        ppu,
        "",
        false,
      );
      await png(lab, `${name}-rest.png`, rest.png);
      await png(lab, `${name}-motion.png`, motion.png);
      out.sheets[name] = {
        restStats: rest.stats,
        motionStats: motion.stats,
        rest: [rest.width, rest.height],
        motion: [motion.width, motion.height],
      };
      await M5(lab, "close", s.id);
    };
    await sheet(
      "moving_follow",
      "contrast.voxel",
      [0.3, 0.5, 0.7, 0.9, 1.1],
      "moving-follow",
    );
    await sheet(
      "plant_scene",
      "contrast.voxel",
      [0.4, 0.5, 0.7, 0.9, 1.0],
      "plant",
    );
    await sheet("aligned_start", "contrast.voxel", [0, 0.5, 1], "aligned");

    // Existing static preview (M0004) on the same composition: motion explicitly unevaluated.
    await lab.page.evaluate(
      async (path) => {
        if (!(globalThis as any).AiSpriteAssetBench) {
          const plugin = new BBPlugin();
          await plugin.loadFromFile(
            { path, name: path, content: "" } as any,
            false,
          );
        }
      },
      join(lab.art, "..", "..", "dist", "ai_sprite_asset_bench.js"),
    );
    const real: any = await lab.page.evaluate(async (d) => {
      const AB = (globalThis as any).AiSpriteAssetBench;
      const r = await AB.realize({
        snapshot: d,
        entries: ["contrast.voxel", "scene.voxel"],
        target: { kind: "composition", id: "moving_follow" },
      });
      const refused = r.ok
        ? null
        : { phase: r.failure.phase, code: r.failure.code };
      const r2 = await AB.realize({
        snapshot: d,
        entries: ["contrast.voxel", "scene.voxel"],
        target: { kind: "composition", id: "moving_follow" },
        options: { staticInspection: true },
      });
      if (!r2.ok) return { refused, error: r2.failure };
      const p = await AB.preview({
        key: r2.summary.key,
        mode: "profile",
        profile: "game",
        views: ["front_left"],
        sheet: false,
      });
      const out = {
        refused,
        motion: p.ok ? p.preview.motion : null,
        warnings: p.ok ? p.preview.warnings.map((w: any) => w.code) : p.failure,
        png: p.ok ? p.preview.views[0].png : null,
      };
      await AB.release(r2.summary.key);
      return out;
    }, docs);
    out.productStatic = {
      refused: real.refused,
      motion: real.motion,
      warnings: real.warnings,
    };
    if (real.png) await png(lab, "product-static-preview.png", real.png);
    return out;
  },
  // ===================================================================================================
  // E6 (INV-04): costs and editor-state isolation for the explicit-sampling prototype.
  // ===================================================================================================
  async "e6-cost-isolation"(lab) {
    const docs = coordinated();
    const snap = () =>
      lab.page.evaluate(() => {
        const mem = (performance as any).memory;
        const P = (Preview as any).selected;
        return {
          selected: Project?.name ?? null,
          selectedUuid: Project?.uuid ?? null,
          mode: Modes.id,
          time: Timeline.time,
          playing: Timeline.playing,
          animationSelected: Animation.selected?.name ?? null,
          animations: Animator.animations.length,
          projects: ModelProject.all.map((p) => ({
            name: p.name,
            saved: p.saved,
            locked: p.locked,
          })),
          nodeRegistry: Object.keys(OutlinerNode.uuids).length,
          groups: Group.all.length,
          cubes: Cube.all.length,
          nullObjects: NullObject.all.length,
          camera: P
            ? [
                P.camera.position.x,
                P.camera.position.y,
                P.camera.position.z,
                P.camera.zoom,
              ]
            : null,
          heapMB: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null,
        };
      });
    const out: any = {};
    // An unrelated bystander project, selected and given a recognisable state.
    await lab.page.evaluate(() => {
      (globalThis as any).newProject(Formats.free);
      Project.name = "bystander";
      new Cube({ name: "bystander-cube", from: [0, 0, 0], to: [4, 4, 4] })
        .init()
        .addTo();
      Project.saved = true;
    });
    out.bystanderBefore = await snap();
    const t0 = performance.now();
    const s = await M5<any>(
      lab,
      "open",
      docs,
      ["contrast.voxel"],
      "moving_follow",
    );
    out.openMs = performance.now() - t0;
    // make the bystander the selected project again, as an editor user would have it
    await lab.page.evaluate(() =>
      ModelProject.all.find((p) => p.name === "bystander")?.select(),
    );
    out.afterOpenSelectBystander = await snap();
    const counts = await lab.page.evaluate(() => ({
      cubes: Cube.all.length,
      groups: Group.all.length,
    }));
    void counts;
    const times: number[] = [];
    for (let rep = 0; rep < 3; rep++)
      for (let i = 0; i <= 24; i++)
        times.push(Math.round((i / 24) * 1.2 * 1000) / 1000);
    const evalMs: number[] = [];
    const rows: any[] = [];
    const wall0 = performance.now();
    for (const t of times) {
      const a = performance.now();
      const r = await M5<any>(lab, "evaluate", s.id, t);
      evalMs.push(performance.now() - a);
      rows.push({
        t,
        planMs: r.counters.planMs,
        hostMs: r.counters.hostMs,
        applies: r.counters.applies,
        inPageMs: r.wallMs,
      });
    }
    out.evaluate = {
      n: times.length,
      totalMs: performance.now() - wall0,
      meanRoundTripMs: evalMs.reduce((x, y) => x + y, 0) / evalMs.length,
      meanInPageMs: rows.reduce((x, y) => x + y.inPageMs, 0) / rows.length,
      meanPlanMs: rows.reduce((x, y) => x + y.planMs, 0) / rows.length,
      meanHostMs: rows.reduce((x, y) => x + y.hostMs, 0) / rows.length,
      meanApplies: rows.reduce((x, y) => x + y.applies, 0) / rows.length,
      // same time evaluated at the beginning and at the end of the run (history independence)
    };
    const first = await M5<any>(lab, "evaluate", s.id, 0.7);
    const again = await M5<any>(lab, "evaluate", s.id, 0.7);
    out.repeatSameTimeMaxDiff = maxAbs(
      first.ends["actor.right_arm"],
      again.ends["actor.right_arm"],
    );
    out.afterEvaluations = await snap();
    const rend = await M5<any>(
      lab,
      "render",
      s.id,
      times.slice(0, 12),
      35,
      20,
      64,
      "",
      false,
    );
    out.render = {
      frames: rend.stats.length,
      meanEvalMs:
        rend.stats.reduce((x: number, y: any) => x + y.evalMs, 0) /
        rend.stats.length,
      meanRenderMs:
        rend.stats.reduce((x: number, y: any) => x + y.renderMs, 0) /
        rend.stats.length,
    };
    out.afterRender = await snap();
    await M5(lab, "close", s.id);
    out.afterClose = await snap();
    await lab.page.evaluate(async () => {
      for (const p of [...ModelProject.all]) {
        p.locked = false;
        p.saved = true;
        await p.close(true);
      }
    });
    return out;
  },
  // ===================================================================================================
  // E7 (INV-02/04): candidate C. An inspection animation DERIVED from the authoritative sampler
  // (baked bone keyframes, native quaternion interpolation) on a rest project; fidelity versus exact
  // samples at sample and mid-sample times, native timer playback, and mode/state coupling.
  // ===================================================================================================
  async "e7-derived-native"(lab) {
    const docs = coordinated();
    const dur = 1.2;
    const out: any = { fidelity: {} };
    const ref = await M5<any>(
      lab,
      "open",
      docs,
      ["contrast.voxel"],
      "moving_follow",
    );
    const watch = [
      "actor/@right_grip",
      "prop/@handle",
      "actor/right_hand",
      "actor/right_forearm",
      "actor/head",
    ];
    const exact = async (t: number) => {
      const r = await M5<any>(lab, "evaluate", ref.id, t);
      const pos = (n: string): Vec3 => {
        const [inst, rest] = n.split("/") as [string, string];
        return rest.startsWith("@")
          ? r.state[inst].anchors[rest.slice(1)].t
          : r.state[inst].bones[rest].t;
      };
      return Object.fromEntries(watch.map((n) => [n, pos(n)]));
    };
    const DELTA = 0.002; // wider than the native 1/1200 s keyframe snap window
    const boundaries = [0.1, 0.5, 0.9]; // actor clip start, follow start, follow end (inclusive)
    for (const cs of [
      { fps: 8, ba: false },
      { fps: 24, ba: false },
      { fps: 60, ba: false },
      { fps: 24, ba: true },
    ]) {
      const fps = cs.fps;
      const nKeys0 = Math.round(dur * fps) + 1;
      let sampleTimes = Array.from({ length: nKeys0 }, (_, k) => k / fps);
      if (cs.ba) {
        const extra = boundaries.flatMap((b) => [b - DELTA, b, b + DELTA]);
        sampleTimes = [
          ...new Set(
            [...sampleTimes, ...extra].map((x) => Math.round(x * 1e6) / 1e6),
          ),
        ].sort((a, b) => a - b);
      }
      const nKeys = sampleTimes.length;
      const baked = await M5<any>(lab, "bake", ref.id, sampleTimes);
      const rest = await M5<any>(
        lab,
        "open",
        docs,
        ["contrast.voxel"],
        "moving_follow",
        true,
      );
      // Rest rotations/positions of the rest project, then offsets such that Rrest*Roff = Rbaked.
      const restRec = await lab.page.evaluate(() => {
        const r: any = {};
        for (const g of Group.all as any[])
          r[g.name] = {
            rotation: [...g.rotation],
            origin: [...g.origin],
            parent: g.parent === "root" ? null : g.parent.name,
            parentOrigin:
              g.parent === "root" ? [0, 0, 0] : [...g.parent.origin],
          };
        return r;
      });
      const anims: any[] = [];
      const varying: string[] = [];
      for (const name of Object.keys(baked[0].rec)) {
        const rr = restRec[name];
        const keys = baked.map((f: any) => {
          const b = f.rec[name];
          const Rb = eulerMatrix(b.rotation);
          const Rr = eulerMatrix(rr.rotation);
          const RrT: Mat3 = [
            Rr[0],
            Rr[3],
            Rr[6],
            Rr[1],
            Rr[4],
            Rr[7],
            Rr[2],
            Rr[5],
            Rr[8],
          ];
          return {
            time: f.t,
            rot: matrixToEuler(mulMat(RrT, Rb)),
            pos: [
              b.position[0] - (rr.origin[0] - rr.parentOrigin[0]),
              b.position[1] - (rr.origin[1] - rr.parentOrigin[1]),
              b.position[2] - (rr.origin[2] - rr.parentOrigin[2]),
            ] as Vec3,
          };
        });
        const rotVaries = keys.some(
          (k: any) =>
            maxAbs(k.rot, keys[0].rot) > 1e-6 ||
            maxAbs(k.rot, [0, 0, 0]) > 1e-6,
        );
        const posVaries = keys.some(
          (k: any) => maxAbs(k.pos, [0, 0, 0]) > 1e-6,
        );
        if (rotVaries || posVaries) varying.push(name);
        if (rotVaries || posVaries)
          anims.push({ name, keys, rotVaries, posVaries });
      }
      const probeTimes: number[] = [];
      for (let k = 0; k < nKeys - 1; k++) {
        const a = sampleTimes[k] as number;
        const b = sampleTimes[k + 1] as number;
        probeTimes.push(a, (a + b) / 2);
      }
      probeTimes.push(dur);
      const nativeRows: any = await lab.page.evaluate(
        async ({ anims, probeTimes, watch, dur }) => {
          const t0 = performance.now();
          const anim = new Animation({
            name: "derived",
            length: dur,
            loop: "hold",
          }).add(false);
          let keyframes = 0;
          for (const a of anims as any[]) {
            const g = Group.all.find((x) => x.name === a.name) as any;
            const an = anim.getBoneAnimator(g) as any;
            an.quaternion_interpolation = true;
            for (const k of a.keys) {
              if (a.rotVaries) {
                an.addKeyframe({
                  time: k.time,
                  channel: "rotation",
                  data_points: [{ x: k.rot[0], y: k.rot[1], z: k.rot[2] }],
                });
                keyframes++;
              }
              if (a.posVaries) {
                an.addKeyframe({
                  time: k.time,
                  channel: "position",
                  data_points: [{ x: k.pos[0], y: k.pos[1], z: k.pos[2] }],
                });
                keyframes++;
              }
            }
          }
          const built = performance.now() - t0;
          anim.select();
          const bb = (window as any).__bb;
          const rows: any[] = [];
          for (const t of probeTimes) {
            Timeline.setTime(t);
            (Animator as any).preview();
            const o: any = { t };
            for (const n of watch)
              o[n] = n.includes("@") ? bb.frame(n).t : bb.pos(n);
            rows.push(o);
          }
          anim.remove(false);
          (Animator as any).preview();
          return { built, keyframes, rows };
        },
        { anims, probeTimes, watch, dur },
      );
      let worstSample = 0;
      let worstMid = 0;
      let worstInWindow = 0;
      const perNode: Record<string, number> = {};
      for (const row of nativeRows.rows) {
        const ex = await exact(row.t);
        const isSample = sampleTimes.some((s) => Math.abs(s - row.t) < 1e-9);
        const nearBoundary =
          cs.ba && boundaries.some((b) => Math.abs(row.t - b) <= 1.5 * DELTA);
        for (const n of watch) {
          const d = maxAbs(row[n], ex[n] as Vec3);
          perNode[n] = Math.max(perNode[n] ?? 0, d);
          if (isSample) worstSample = Math.max(worstSample, d);
          else if (nearBoundary) worstInWindow = Math.max(worstInWindow, d);
          else worstMid = Math.max(worstMid, d);
        }
      }
      out.fidelity[`fps${fps}${cs.ba ? "-boundary-aware" : ""}`] = {
        keyframes: nativeRows.keyframes,
        animatedBones: varying.length,
        buildMs: nativeRows.built,
        worstAtSample: worstSample,
        worstMidSample: worstMid,
        worstInsideBoundaryWindow: cs.ba ? worstInWindow : undefined,
        perNodeWorst: perNode,
      };
      await M5(lab, "close", rest.id);
    }
    await M5(lab, "close", ref.id);

    // Native timer playback on the derived animation (24 fps), edit mode vs animate mode.
    const rest = await M5<any>(
      lab,
      "open",
      docs,
      ["contrast.voxel"],
      "moving_follow",
      true,
    );
    out.playback = await lab.page.evaluate(async () => {
      const r: any = {};
      const anim = new Animation({
        name: "play-probe",
        length: 1.2,
        loop: "loop",
      }).add(false);
      const g = Group.all.find((x) => x.name === "actor/head") as any;
      const an = anim.getBoneAnimator(g) as any;
      an.quaternion_interpolation = true;
      an.addKeyframe({
        time: 0,
        channel: "rotation",
        data_points: [{ x: 0, y: 0, z: 0 }],
      });
      an.addKeyframe({
        time: 1.2,
        channel: "rotation",
        data_points: [{ x: 0, y: 90, z: 0 }],
      });
      anim.select();
      const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
      const read = () => ({
        time: Timeline.time,
        playing: Timeline.playing,
        headY: (g.mesh.rotation.y * 180) / Math.PI,
      });
      const before = read();
      Timeline.setTime(0);
      (Timeline as any).start();
      await sleep(600);
      r.editMode = { before, afterStart600ms: read(), mode: Modes.id };
      (Timeline as any).pause();
      r.afterPause = read();
      (Modes.options as any).animate.select();
      Timeline.setTime(0);
      (Timeline as any).start();
      await sleep(600);
      r.animateMode = { afterStart600ms: read(), mode: Modes.id };
      (Timeline as any).pause();
      (Modes.options as any).edit.select();
      Timeline.setTime(0);
      anim.remove(false);
      (Animator as any).preview();
      r.afterRestore = {
        ...read(),
        mode: Modes.id,
        animations: Animator.animations.length,
        selected: Animation.selected?.name ?? null,
      };
      return r;
    });
    await M5(lab, "close", rest.id);
    return out;
  },
  // ===================================================================================================
  // E8 (INV-02/03/04): native playback/seek coupling with explicit evaluation, and what a native
  // hierarchy can express for follow.
  // ===================================================================================================
  async "e8-coupling"(lab) {
    const docs = coordinated();
    const out: any = {};
    // (1) explicit evaluation while a native Animation is selected in the project.
    {
      const s = await M5<any>(
        lab,
        "open",
        docs,
        ["contrast.voxel"],
        "moving_follow",
      );
      const dist = (a: readonly number[], b: readonly number[]) =>
        Math.hypot(...a.map((v, i) => v - (b[i] as number)));
      const measure = async () => {
        const r = await M5<any>(lab, "evaluate", s.id, 0.7);
        return {
          endToHandle: dist(
            r.ends["actor.right_arm"],
            r.state.prop.anchors.handle.t,
          ),
          ik: r.ik.map((k: any) => `${k.status}:${k.error.toExponential(1)}`),
        };
      };
      out.cleanEditor = await measure();
      // select an (empty) native animation, as a native inspection timeline would be
      await lab.page.evaluate(() => {
        const prior = Project as any;
        void prior;
        const a = new Animation({
          name: "inspect",
          length: 1,
          loop: "hold",
        }).add(false);
        a.select();
      });
      // the owned project must be the selected one for the animation to attach to it
      out.withSelectedAnimationOnOwnedProject = await lab.page.evaluate(
        async (id) => {
          const M5 = (window as any).M5;
          const projectName = id;
          void projectName;
          const r = M5.evaluate(id, 0.7);
          return {
            ik: r.ik.map((k: any) => `${k.status}:${k.error.toExponential(1)}`),
            end: r.ends["actor.right_arm"],
            handle: r.state.prop.anchors.handle.t,
            selectedAnimation: Animation.selected?.name ?? null,
          };
        },
        s.id,
      );
      out.withSelectedAnimationOnOwnedProject.endToHandle = dist(
        out.withSelectedAnimationOnOwnedProject.end,
        out.withSelectedAnimationOnOwnedProject.handle,
      );
      await lab.page.evaluate(() => {
        for (const a of [...Animator.animations]) a.remove(false);
        (Animator as any).preview();
      });
      out.afterCleanup = await measure();
      await M5(lab, "close", s.id);
    }
    // (1b) explicit baseline + a selected native inspection animation stack (baseline is the native rest).
    {
      const s = await M5<any>(
        lab,
        "open",
        docs,
        ["contrast.voxel"],
        "moving_follow",
      );
      M5(lab, "evaluate", s.id, 0.7);
      out.stacking = await lab.page.evaluate((id) => {
        const M5 = (window as any).M5;
        M5.evaluate(id, 0.7);
        const g = Group.all.find((x) => x.name === "actor/head") as any;
        const deg = () =>
          g.mesh.rotation
            .toArray()
            .slice(0, 3)
            .map((r: number) => (r * 180) / Math.PI);
        const explicit = deg();
        const a = new Animation({ name: "stack", length: 1, loop: "hold" }).add(
          false,
        );
        const an = a.getBoneAnimator(g) as any;
        an.quaternion_interpolation = true;
        an.addKeyframe({
          time: 0,
          channel: "rotation",
          data_points: [{ x: 0, y: 30, z: 0 }],
        });
        a.select();
        Timeline.setTime(0);
        (Animator as any).preview();
        const stacked = deg();
        a.remove(false);
        (Animator as any).preview();
        return {
          explicitHeadEulerDeg: explicit,
          withNative30DegKey: stacked,
          afterRemove: deg(),
        };
      }, s.id);
      await M5(lab, "close", s.id);
    }
    // (2) native hierarchy follow: controller parented to the prop bone, always active.
    {
      const s = await M5<any>(
        lab,
        "open",
        docs,
        ["contrast.voxel"],
        "moving_follow",
        true,
      );
      out.hierarchyFollow = await lab.page.evaluate(async () => {
        const find = (n: string) => Group.all.find((g) => g.name === n) as any;
        const bb = (window as any).__bb;
        const propRoot = find("prop/root");
        const upper = find("actor/right_upper_arm");
        const hand = find("actor/right_hand");
        const pole = NullObject.all.find(
          (n) => n.name === "actor/pole:right_arm",
        ) as any;
        const handleLoc = Locator.all.find(
          (l) => l.name === "prop/@handle",
        ) as any;
        const ctl = new NullObject({
          name: "probe/follow",
          ik_source: upper.uuid,
          ik_target: hand.uuid,
          ik_pole: pole.uuid,
        });
        ctl.addTo(propRoot).init();
        ctl.position = [...handleLoc.position];
        Canvas.updateAll();
        const anim = new Animation({
          name: "hier",
          length: 0.8,
          loop: "hold",
        }).add(false);
        const ca = anim.getBoneAnimator(ctl) as any;
        ca.addKeyframe({
          time: 0,
          channel: "position",
          data_points: [{ x: 0, y: 0, z: 0 }],
        }); // any key activates the controller
        const pa = anim.getBoneAnimator(propRoot) as any;
        pa.quaternion_interpolation = true;
        pa.addKeyframe({
          time: 0,
          channel: "rotation",
          data_points: [{ x: 0, y: 0, z: 0 }],
        });
        pa.addKeyframe({
          time: 0.8,
          channel: "rotation",
          data_points: [{ x: 0, y: 90, z: 0 }],
        });
        pa.addKeyframe({
          time: 0,
          channel: "position",
          data_points: [{ x: 0, y: 0, z: 0 }],
        });
        pa.addKeyframe({
          time: 0.8,
          channel: "position",
          data_points: [{ x: 0.05 * 16, y: 0.05 * 16, z: 0 }],
        });
        anim.select();
        const rows: any[] = [];
        for (const t of [0, 0.3, 0.5, 0.8, 1.0]) {
          Timeline.setTime(t);
          (Animator as any).preview();
          const h = bb.pos("actor/right_hand");
          const g = bb.frame("prop/@handle").t;
          rows.push({
            t,
            endToHandle: Math.hypot(h[0] - g[0], h[1] - g[1], h[2] - g[2]),
          });
        }
        anim.remove(false);
        ctl.remove(false);
        (Animator as any).preview();
        return rows;
      });
      await M5(lab, "close", s.id);
    }
    return out;
  },

  // ===================================================================================================
  // E9 (INV-03): diagnostics of the existing compiler, unreachable follow, analytic event timing.
  // ===================================================================================================
  async "e9-diagnostics"(lab) {
    const docs = coordinated();
    const { compile, formatDiagnostic } = await import("../../../src/dsl");
    const out: any = {};
    const inv = invalidCompositions();
    out.compile = {};
    for (const entry of ["conflict.voxel", "cycle.voxel"]) {
      const r = compile(inv, { entries: [entry] });
      out.compile[entry] = {
        ok: r.ok,
        diagnostics: r.diagnostics.map(formatDiagnostic),
      };
    }
    // Unreachable follow, evaluated on the host.
    const s = await M5<any>(
      lab,
      "open",
      docs,
      ["contrast.voxel"],
      "far_follow",
    );
    const rows: any[] = [];
    for (const t of [0.1, 0.3, 0.6, 0.7]) {
      const r = await M5<any>(lab, "evaluate", s.id, t);
      rows.push({
        t,
        active: r.active,
        ik: r.ik.map((k: any) => ({
          status: k.status,
          error: k.error,
          distanceFromRoot: k.distanceFromRoot,
          reach: k.reach,
        })),
      });
    }
    await M5(lab, "close", s.id);
    out.unreachableFollow = rows;
    return out;
  },
  // E10 (INV-03): event occurrences, composition offset, loop boundary (analytic design check; no host).
  async "e10-events"() {
    const { compile } = await import("../../../src/dsl");
    const { eventsIn } = await import("./sampler");
    const r = compile(coordinated(), { entries: ["contrast.voxel"] });
    if (!r.ok) throw new Error("contrast.voxel does not compile");
    const anim = (n: string) =>
      r.model.ofKind("animation").find((a) => a.name === n) as any;
    return {
      raised_start_0_3_window_0_2: eventsIn("actor", anim("raised"), 0.3, 0, 2),
      drifting_start_0_2_declaration_order: eventsIn(
        "actor",
        anim("drifting"),
        0.2,
        0,
        2,
      ),
      looping_start_0_1_window_0_1_3: eventsIn(
        "actor",
        anim("looping"),
        0.1,
        0,
        1.3,
      ),
      looping_window_includes_only_second_iteration: eventsIn(
        "actor",
        anim("looping"),
        0.1,
        0.6,
        0.7,
      ),
    };
  },
};
