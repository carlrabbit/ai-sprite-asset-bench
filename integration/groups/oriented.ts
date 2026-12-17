/**
 * oriented: orientation-aware IK and compatible-rig retargeting on the real editor. Expected
 * frames are composed here from the authored numbers with this file's own quaternion arithmetic,
 * never read back from the planner or solver.
 */
import { expect } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { wireForTarget } from "../../src/authoring/wire";
import { type GroupContext, op, realizeOk } from "../context";
import { ORIENTED_REVIEW_DIR } from "../review";
import { sceneOf } from "../scene";

const P = "productions/m0019";

type V3 = readonly [number, number, number];
type Q = readonly [number, number, number, number];
export interface Pose {
  readonly position: V3;
  readonly rotation: Q;
}

/** Quaternion of Euler degrees applied X, then Y, then Z about fixed axes. */
export const quatOfEuler = (e: readonly number[]): Q => {
  const axis = (i: number): Q => {
    const h = ((e[i] as number) * Math.PI) / 360;
    const q = [0, 0, 0, Math.cos(h)] as [number, number, number, number];
    q[i] = Math.sin(h);
    return q;
  };
  return qmul(axis(2), qmul(axis(1), axis(0)));
};
export const qmul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const conj = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]];
export const rotateBy = (q: Q, v: readonly number[]): V3 => {
  const [x, y, z] = qmul(
    qmul(q, [v[0] as number, v[1] as number, v[2] as number, 0]),
    conj(q),
  );
  return [x, y, z];
};
export const within = (parent: Pose, child: Pose): Pose => {
  const p = rotateBy(parent.rotation, child.position);
  return {
    position: [
      parent.position[0] + p[0],
      parent.position[1] + p[1],
      parent.position[2] + p[2],
    ],
    rotation: qmul(parent.rotation, child.rotation),
  };
};
export const inverse = (p: Pose): Pose => {
  const rotation = conj(p.rotation);
  const [x, y, z] = rotateBy(rotation, p.position);
  return { position: [-x, -y, -z], rotation };
};
export const pose = (position: V3, euler: V3 = [0, 0, 0]): Pose => ({
  position,
  rotation: quatOfEuler(euler),
});
export const gap = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(...a.map((v, i) => v - (b[i] as number)));
/** Sign-invariant angle between two unit quaternions, radians. */
export const angle = (a: Q, b: Q) =>
  2 *
  Math.acos(
    Math.min(1, Math.abs(a.reduce((s, v, i) => s + v * (b[i] as number), 0))),
  );

export interface Sample {
  readonly time: number;
  readonly instances: readonly {
    readonly name: string;
    readonly root: Pose;
    readonly anchors: readonly (Pose & { name: string })[];
    readonly joints?: readonly (Pose & { name: string })[];
  }[];
  readonly ik: readonly {
    readonly instance: string;
    readonly chain: string;
    readonly status: string;
    readonly error: number;
    readonly driver: string;
    readonly oriented?: {
      readonly anchor: string | null;
      readonly orientationError: number;
      readonly pivotError: number;
    };
  }[];
}

export const instanceOf = (s: Sample, name: string) => {
  const found = s.instances.find((i) => i.name === name);
  if (!found) throw new Error(`no instance ${name}`);
  return found;
};
export const jointOf = (s: Sample, name: string, inst: string): Pose => {
  const j = instanceOf(s, inst).joints?.find((x) => x.name === name);
  if (!j) throw new Error(`no joint ${name}`);
  return j;
};
export const anchorOf = (s: Sample, name: string, inst: string): Pose => {
  const a = instanceOf(s, inst).anchors.find((x) => x.name === name);
  if (!a) throw new Error(`no anchor ${name}`);
  return a;
};

type Scene = ReturnType<typeof sceneOf>;
type Target = {
  kind: "asset" | "composition";
  id: string;
  animation?: string;
};

export async function realizeScene(
  ctx: GroupContext,
  s: Scene,
  target: Target,
) {
  const wire = s.wire && wireForTarget(s.wire, s.bundle, target);
  const r = await realizeOk(ctx.page, {
    bundle: s.bundle,
    target,
    ...(wire ? { authoring: wire } : {}),
    replace: true,
  });
  return r.summary.key;
}

export async function sample(
  ctx: GroupContext,
  key: string,
  times: readonly number[],
): Promise<Sample[]> {
  const ev = await op<{ ok: boolean; samples: Sample[]; failure?: unknown }>(
    ctx.page,
    "evaluate",
    { key, times, inspect: { joints: "all" } },
  );
  if (!ev.ok) throw new Error(JSON.stringify(ev.failure));
  return ev.samples;
}

export const grid = (duration: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => (duration * i) / n);

const CHECKS = join(ORIENTED_REVIEW_DIR, "checks");
export async function report(name: string, data: unknown): Promise<void> {
  await mkdir(CHECKS, { recursive: true });
  await writeFile(
    join(CHECKS, `${name}.json`),
    `${JSON.stringify(data, null, 2)}\n`,
  );
}

/** Feasibility (AC-01): native FABRIK plus terminal correction on a turned, offset grip. */
async function gripFeasibility(ctx: GroupContext): Promise<void> {
  const scene = sceneOf([`${P}/grip.ts`]);
  const actor = pose([0, 0, 0], [0, 30, 0]);
  const grip = pose([0, -0.06, 0.02]);
  const wrist = pose([0.24, 1.12, 0.34], [-35, 20, 15]);
  const wanted = within(actor, within(wrist, grip));
  const pivot = within(wanted, inverse(grip));

  const key = await realizeScene(ctx, scene, {
    kind: "composition",
    id: "stationary_grip",
  });
  const times = [0, 0.3, 0.6, 0.8, 1];
  const s = await sample(ctx, key, times);
  const rows = s.map((x) => {
    const anchor = anchorOf(x, "left_grip", "actor");
    const hand = jointOf(x, "left_hand", "actor");
    // the native anchor is the authored frame on the hand, whatever the pose is
    const local = within(inverse(hand), anchor);
    const lengths = [
      gap(
        jointOf(x, "left_upper_arm", "actor").position,
        jointOf(x, "left_forearm", "actor").position,
      ),
      gap(jointOf(x, "left_forearm", "actor").position, hand.position),
    ];
    return {
      time: x.time,
      anchor,
      hand,
      localPosition: local.position,
      localAngle: angle(local.rotation, grip.rotation),
      lengths,
      ik: x.ik[0],
    };
  });
  const held = rows.filter((r) => r.time >= 0.6);
  const measured = {
    anchor_position_error_m: Math.max(
      ...held.map((r) => gap(r.anchor.position, wanted.position)),
    ),
    anchor_angle_error_rad: Math.max(
      ...held.map((r) => angle(r.anchor.rotation, wanted.rotation)),
    ),
    pivot_error_m: Math.max(
      ...held.map((r) => gap(r.hand.position, pivot.position)),
    ),
    anchor_frame_drift_m: Math.max(
      ...rows.map((r) => gap(r.localPosition, grip.position)),
    ),
    anchor_frame_drift_rad: Math.max(...rows.map((r) => r.localAngle)),
    segment_variation_m: Math.max(
      ...rows.map((r) =>
        Math.max(
          Math.abs((r.lengths[0] as number) - Math.hypot(0.04, 0.28, 0.02)),
          Math.abs((r.lengths[1] as number) - Math.hypot(0.02, 0.26, 0.04)),
        ),
      ),
    ),
    start_position_gap_m: gap(
      (rows[0] as (typeof rows)[number]).anchor.position,
      within(
        actor,
        within(pose([0, 1.24, 0], [0, 12, 0]), pose([0.22, -0.42, 0.04])),
      ).position,
    ),
    native_ik: rows.map((r) => r.ik),
  };
  await report("grip", measured);
  expect(measured.anchor_position_error_m).toBeLessThan(1e-3);
  expect(measured.anchor_angle_error_rad).toBeLessThan(0.01);
  expect(measured.pivot_error_m).toBeLessThan(1e-3);
  expect(measured.anchor_frame_drift_m).toBeLessThan(1e-6);
  expect(measured.anchor_frame_drift_rad).toBeLessThan(1e-6);
  expect(measured.segment_variation_m).toBeLessThan(1e-3);
  expect(measured.start_position_gap_m).toBeLessThan(1e-3);
  for (const r of rows) expect(r.ik?.status).toBe("satisfied");

  // two meters further: the arm cannot reach; orientation still applies, success is not claimed
  const far = await realizeScene(ctx, scene, {
    kind: "composition",
    id: "stationary_grip_unreachable",
  });
  const [u] = await sample(ctx, far, [1]);
  const o = (u as Sample).ik[0];
  expect(o?.status).toBe("unsatisfied");
  expect(o?.error as number).toBeGreaterThan(1.5);
  const farAnchor = anchorOf(u as Sample, "left_grip", "actor");
  await report("grip-unreachable", {
    outcome: o,
    anchor_angle_error_rad: angle(farAnchor.rotation, wanted.rotation),
  });
  expect(angle(farAnchor.rotation, wanted.rotation)).toBeLessThan(0.01);
}

export async function oriented(ctx: GroupContext): Promise<void> {
  await ctx.scenario(
    "oriented",
    "native FABRIK with terminal correction: offset grip, turned parent and instance",
    () => gripFeasibility(ctx),
  );
}
