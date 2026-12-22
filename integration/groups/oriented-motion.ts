/**
 * Oriented follows and retargeted clips on the real editor. Expected hand frames are composed from
 * the followed object's evaluated joints and the authored offsets; retargeted figures are measured
 * from their own shoe boxes.
 */
import { expect } from "bun:test";
import { join } from "node:path";
import type { Segment } from "../../library/model/humanoid/parts";
import type { HUMANOID_JOINTS } from "../../library/model/humanoid/rig";
import { loadModule } from "../../src/author/load";
import { ROOT } from "../../src/host/host";
import type { GroupContext } from "../context";
import { sceneOf } from "../scene";
import {
  anchorOf,
  angle,
  conj,
  gap,
  grid,
  jointOf,
  type Pose,
  pose,
  qmul,
  realizeScene,
  report,
  rotateBy,
  type Sample,
  sample,
  within,
} from "./oriented";

const P = "productions/m0019";
type Box = readonly [number, number, number, number, number, number];
type Joints = typeof HUMANOID_JOINTS;

// Authored modules are read through the source loader, never imported statically: a module
// evaluated before the loader registers would leave its definitions without provenance.
const authored = <T>(path: string): T =>
  loadModule(join(ROOT, path)) as unknown as T;
const worker = () => ({
  segments: authored<{ SEGMENTS: readonly Segment[] }>(
    "library/model/humanoid/parts.ts",
  ).SEGMENTS,
  joints: authored<{ HUMANOID_JOINTS: Joints }>("library/model/humanoid/rig.ts")
    .HUMANOID_JOINTS,
});
interface Variants {
  readonly COMPACT_JOINTS: Joints;
  readonly COMPACT_SEGMENTS: readonly Segment[];
  readonly SPINE_JOINTS: Joints;
  readonly SPINE_SEGMENTS: readonly Segment[];
}

/** World corners of a box (cm, rest space of the figure) carried by an evaluated joint. */
function boxCorners(joint: Pose, pivotCm: readonly number[], box: Box) {
  return [box[0], box[3]].flatMap((x) =>
    [box[1], box[4]].flatMap((y) =>
      [box[2], box[5]].map((z) => {
        const local = [
          (x - (pivotCm[0] as number)) / 100,
          (y - (pivotCm[1] as number)) / 100,
          (z - (pivotCm[2] as number)) / 100,
        ];
        const r = rotateBy(joint.rotation, local);
        return [
          joint.position[0] + r[0],
          joint.position[1] + r[1],
          joint.position[2] + r[2],
        ] as const;
      }),
    ),
  );
}

const cornersOf = (
  s: Sample,
  inst: string,
  segments: readonly Segment[],
  joints: Joints,
  keys: readonly string[],
) =>
  segments
    .filter((g) => keys.includes(g.key))
    .flatMap((g) => {
      const pivot = joints.find(
        ([n]) => n === g.bone,
      )?.[2] as readonly number[];
      const joint = jointOf(s, g.bone, inst);
      return g.boxes.flatMap(([, box]) => boxCorners(joint, pivot, box));
    });

/** Points expressed in the frame of `parent`. */
const inFrame = (parent: Pose, points: readonly (readonly number[])[]) =>
  points.map((p) =>
    rotateBy(conj(parent.rotation), [
      (p[0] as number) - parent.position[0],
      (p[1] as number) - parent.position[1],
      (p[2] as number) - parent.position[2],
    ]),
  );

const satisfied = (s: readonly Sample[]) =>
  expect(
    s.flatMap((x) => x.ik.filter((o) => o.status !== "satisfied")),
  ).toEqual([]);

const HANDLE: Pose = pose([0.66, 0.8, 0.035]);

async function cupboard(ctx: GroupContext): Promise<void> {
  const scene = sceneOf([`${P}/cupboard.ts`]);
  const key = await realizeScene(ctx, scene, {
    kind: "composition",
    id: "cupboard_interaction_oriented",
  });
  const times = [
    ...grid(2.4, 96),
    ...[0.75, 1.55].flatMap((t) => [t - 1e-4, t, t + 1e-4]),
  ];
  const s = await sample(ctx, key, times);
  satisfied(s);
  const offset = pose([0, 0, 0.04], [180, 0, -90]);
  const held = s.filter((x) => x.time >= 0.75 && x.time <= 1.55);
  let position = 0;
  let turn = 0;
  let hand = Number.POSITIVE_INFINITY;
  for (const x of held) {
    const wanted = within(
      within(jointOf(x, "hinge", "cabinet"), HANDLE),
      offset,
    );
    const grip = anchorOf(x, "left_grip", "actor");
    position = Math.max(position, gap(grip.position, wanted.position));
    turn = Math.max(turn, angle(grip.rotation, wanted.rotation));
    // the hand stays on the front face of the bar (5.5 cm out of the hinge plane)
    const corners = inFrame(
      jointOf(x, "hinge", "cabinet"),
      cornersOf(x, "actor", worker().segments, worker().joints, ["left_hand"]),
    );
    hand = Math.min(hand, ...corners.map((c) => c[2]));
  }
  const at = (t: number) =>
    anchorOf(
      s.find((x) => Math.abs(x.time - t) < 1e-9) as Sample,
      "left_grip",
      "actor",
    );
  const boundaries = [0.75, 1.55].map((t) => ({
    time: t,
    position_m: gap(at(t - 1e-4).position, at(t + 1e-4).position),
    angle_rad: angle(at(t - 1e-4).rotation, at(t + 1e-4).rotation),
  }));
  const planted = ["left_sole", "right_sole"].map((name) =>
    Math.max(
      ...s.map((x) =>
        gap(
          anchorOf(x, name, "actor").position,
          anchorOf(s[0] as Sample, name, "actor").position,
        ),
      ),
    ),
  );
  const door = angle(
    jointOf(held.at(-1) as Sample, "hinge", "cabinet").rotation,
    jointOf(s[0] as Sample, "hinge", "cabinet").rotation,
  );
  // the same times requested backwards give the same frames
  const back = await sample(ctx, key, [...times].reverse());
  const order = Math.max(
    ...back
      .reverse()
      .map((x, i) =>
        gap(
          anchorOf(x, "left_grip", "actor").position,
          anchorOf(s[i] as Sample, "left_grip", "actor").position,
        ),
      ),
  );
  const measured = {
    held_samples: held.length,
    grip_position_error_m: position,
    grip_angle_error_rad: turn,
    hand_min_front_clearance_m: hand - 0.055,
    boundaries,
    planted_sole_drift_m: planted,
    door_turn_rad: door,
    request_order_difference_m: order,
  };
  await report("cupboard-oriented", measured);
  expect(position).toBeLessThan(1e-3);
  expect(turn).toBeLessThan(0.01);
  expect(hand).toBeGreaterThan(0.055 - 0.003);
  for (const b of boundaries) {
    expect(b.position_m).toBeLessThan(2e-3);
    expect(b.angle_rad).toBeLessThan(0.02);
  }
  for (const p of planted) expect(p).toBeLessThan(1e-3);
  expect(door).toBeCloseTo((35 * Math.PI) / 180, 2);
  expect(order).toBeLessThan(1e-9);
}

const CASE_OFFSETS = {
  left: {
    anchor: pose([0.4, 0.15, 0.15]),
    offset: pose([0.02, 0, 0], [-90, 0, 90]),
  },
  right: {
    anchor: pose([0, 0.15, 0.15]),
    offset: pose([-0.02, 0, 0], [-90, 0, -90]),
  },
} as const;

function handsOnCase(s: readonly Sample[]) {
  let position = 0;
  let turn = 0;
  let inside = 0;
  for (const x of s) {
    const box = jointOf(x, "root", "case");
    for (const side of ["left", "right"] as const) {
      const { anchor, offset } = CASE_OFFSETS[side];
      const wanted = within(within(box, anchor), offset);
      const grip = anchorOf(x, `${side}_grip`, "actor");
      position = Math.max(position, gap(grip.position, wanted.position));
      turn = Math.max(turn, angle(grip.rotation, wanted.rotation));
      // penetration depth of the hand past its side face of the case
      const xs = inFrame(
        box,
        cornersOf(x, "actor", worker().segments, worker().joints, [
          `${side}_hand`,
        ]),
      ).map((c) => c[0]);
      inside = Math.max(
        inside,
        side === "left" ? 0.4 - Math.min(...xs) : Math.max(...xs),
      );
    }
  }
  return { position, turn, inside };
}

async function shippingCase(ctx: GroupContext): Promise<void> {
  const scene = sceneOf([`${P}/shipping_case.ts`]);
  const key = await realizeScene(ctx, scene, {
    kind: "composition",
    id: "shipping_case_lift",
  });
  const s = await sample(ctx, key, grid(2, 96));
  satisfied(s);
  const hands = handsOnCase(s);
  const centre = (x: Sample) =>
    within(jointOf(x, "root", "case"), pose([0.2, 0.15, 0.15]));
  const [first, middle] = [s[0] as Sample, s[48] as Sample];
  const lift = centre(middle).position.map(
    (v, i) => v - (centre(first).position[i] as number),
  );
  const measured = {
    grip_position_error_m: hands.position,
    grip_angle_error_rad: hands.turn,
    hand_penetration_m: hands.inside,
    case_centre_travel_m: lift,
    case_turn_rad: angle(centre(middle).rotation, centre(first).rotation),
  };
  await report("shipping-case", measured);
  expect(hands.position).toBeLessThan(1e-3);
  expect(hands.turn).toBeLessThan(0.01);
  expect(hands.inside).toBeLessThan(0.003);
  expect(gap(lift, [0, 0.1, 0.04])).toBeLessThan(2e-3);
  expect(measured.case_turn_rad).toBeCloseTo((10 * Math.PI) / 180, 3);

  // a follower of the follower: solved after the arm it reads, whatever the listing order
  const chain = sceneOf(["integration/fixtures/oriented_chain.ts"]);
  const chained = await realizeScene(ctx, chain, {
    kind: "composition",
    id: "oriented_chain",
  });
  const c = await sample(ctx, chained, grid(2, 24));
  satisfied(c);
  const wanted = (x: Sample) =>
    within(anchorOf(x, "left_wrist", "actor"), pose([0, 0, 0], [0, 180, 0]));
  const downstream = {
    position_m: Math.max(
      ...c.map((x) =>
        gap(anchorOf(x, "right_grip", "helper").position, wanted(x).position),
      ),
    ),
    angle_rad: Math.max(
      ...c.map((x) =>
        angle(anchorOf(x, "right_grip", "helper").rotation, wanted(x).rotation),
      ),
    ),
  };
  await report("downstream-follow", downstream);
  expect(downstream.position_m).toBeLessThan(1e-3);
  expect(downstream.angle_rad).toBeLessThan(0.01);
}

interface Figure {
  readonly name: string;
  readonly clip: string;
  readonly segments: readonly Segment[];
  readonly joints: Joints;
  readonly duration: number;
  readonly duty: number;
  readonly halfStroke: number;
  /** Stride scale relative to the source figure. */
  readonly ratio: number;
}

const legLength = (joints: Joints, names: readonly string[]) => {
  const [a, b, c] = names.map(
    (n) => joints.find(([x]) => x === n)?.[2] as readonly number[],
  ) as [readonly number[], readonly number[], readonly number[]];
  return gap(a, b) / 100 + gap(b, c) / 100;
};
const LEGS = ["left_thigh", "left_shin", "left_foot"] as const;

async function locomotion(ctx: GroupContext, f: Figure): Promise<void> {
  const scene = sceneOf([`${P}/locomotion.ts`]);
  const key = await realizeScene(ctx, scene, {
    kind: "asset",
    id: f.name,
    animation: f.clip,
  });
  const times = grid(f.duration, 200);
  const s = await sample(ctx, key, times);
  satisfied(s);
  const inst = (s[0] as Sample).instances[0]?.name as string;
  const parents = f.joints.filter(([, parent]) => parent !== null);
  // every bone keeps its rest length (the pelvis and root are the translated ones)
  let segment = 0;
  for (const [name, parent, cm] of parents) {
    if (name === "pelvis") continue;
    const from = f.joints.find(([n]) => n === parent)?.[2] as readonly number[];
    const length = gap(cm, from) / 100;
    for (const x of s)
      segment = Math.max(
        segment,
        Math.abs(
          gap(
            jointOf(x, name, inst).position,
            jointOf(x, parent as string, inst).position,
          ) - length,
        ),
      );
  }
  let seamPosition = 0;
  let seamAngle = 0;
  for (const [name] of f.joints) {
    const a = jointOf(s[0] as Sample, name, inst);
    const b = jointOf(s.at(-1) as Sample, name, inst);
    seamPosition = Math.max(seamPosition, gap(a.position, b.position));
    seamAngle = Math.max(seamAngle, angle(a.rotation, b.rotation));
  }
  const speed = (2 * f.halfStroke * f.ratio) / (f.duty * f.duration);
  let ground = Number.POSITIVE_INFINITY;
  let stanceHigh = Number.NEGATIVE_INFINITY;
  let flight = Number.NEGATIVE_INFINITY;
  const slips: number[] = [];
  for (const [side, offset] of [
    ["left", 0],
    ["right", 0.5],
  ] as const) {
    const contacts: number[] = [];
    for (const x of s) {
      const phase = (((x.time / f.duration + offset) % 1) + 1) % 1;
      const low = Math.min(
        ...cornersOf(x, inst, f.segments, f.joints, [
          `${side}_foot`,
          `${side}_toe`,
        ]).map((p) => p[1]),
      );
      ground = Math.min(ground, low);
      if (phase >= f.duty) continue;
      stanceHigh = Math.max(stanceHigh, low);
      if (phase >= 0.05 && phase <= f.duty - 0.05)
        contacts.push(
          anchorOf(x, `${side}_ankle`, inst).position[2] + speed * x.time,
        );
    }
    // contacts of one stance phase; the wrap splits a phase into two groups
    const groups: number[][] = [];
    let previous = Number.NaN;
    for (const v of contacts) {
      if (!(Math.abs(v - previous) < 0.1)) groups.push([]);
      groups.at(-1)?.push(v);
      previous = v;
    }
    slips.push(...groups.map((g) => Math.max(...g) - Math.min(...g)));
  }
  if (f.duty < 0.5) {
    // both feet off the ground in the middle of each flight
    const clear = [0.44, 0.94].map((phase) => {
      const x = s.reduce((best, y) =>
        Math.abs(y.time - phase * f.duration) <
        Math.abs(best.time - phase * f.duration)
          ? y
          : best,
      );
      return Math.min(
        anchorOf(x, "left_sole", inst).position[1],
        anchorOf(x, "right_sole", inst).position[1],
      );
    });
    flight = Math.min(...clear);
  }
  const measured = {
    samples: s.length,
    segment_variation_m: segment,
    seam_position_m: seamPosition,
    seam_angle_rad: seamAngle,
    lowest_shoe_m: ground,
    highest_stance_shoe_m: stanceHigh,
    nominal_speed_m_s: speed,
    ankle_slip_m: Math.max(...slips),
    flight_clearance_m: f.duty < 0.5 ? flight : null,
    max_ik_error_m: Math.max(...s.flatMap((x) => x.ik.map((o) => o.error))),
    max_orientation_error_rad: Math.max(
      0,
      ...s.flatMap((x) => x.ik.map((o) => o.oriented?.orientationError ?? 0)),
    ),
  };
  await report(f.clip.replaceAll("_", "-"), measured);
  expect(segment).toBeLessThan(1e-3);
  expect(seamPosition).toBeLessThan(1e-3);
  expect(seamAngle).toBeLessThan(0.01);
  expect(ground).toBeGreaterThan(-0.003);
  expect(stanceHigh).toBeLessThan(0.003);
  expect(measured.ankle_slip_m).toBeLessThan(0.005);
  if (f.duty < 0.5) expect(flight).toBeGreaterThan(0.01);
}

/** The two-joint spine turns as the single one did: same chest and head orientations. */
async function splitSpine(ctx: GroupContext): Promise<void> {
  const original = sceneOf(["productions/motion_reference/humanoid.ts"]);
  const retargeted = sceneOf([`${P}/locomotion.ts`]);
  const result: Record<string, unknown> = {};
  for (const [clip, carried, duration] of [
    ["humanoid_breathe", "spine_breathe", 3],
    ["humanoid_walk", "spine_walk", 1],
  ] as const) {
    const times = grid(duration, 40);
    const a = await sample(
      ctx,
      await realizeScene(ctx, original, {
        kind: "asset",
        id: "worker",
        animation: clip,
      }),
      times,
    );
    const b = await sample(
      ctx,
      await realizeScene(ctx, retargeted, {
        kind: "asset",
        id: "spine_worker",
        animation: carried,
      }),
      times,
    );
    let turn = 0;
    let shift = 0;
    let half = 0;
    for (const [i, x] of a.entries()) {
      const y = b[i] as Sample;
      const from = x.instances[0]?.name as string;
      const to = y.instances[0]?.name as string;
      for (const [name] of worker().joints) {
        // the split joint takes half the turn by design; everything else must agree
        if (name === "lower_spine") continue;
        const p = jointOf(x, name, from);
        const q = jointOf(y, name, to);
        turn = Math.max(turn, angle(p.rotation, q.rotation));
        shift = Math.max(shift, gap(p.position, q.position));
      }
      const pelvis = jointOf(y, "pelvis", to).rotation;
      const lower = jointOf(y, "lower_spine", to).rotation;
      const upper = jointOf(y, "middle_spine", to).rotation;
      half = Math.max(
        half,
        angle(qmul(conj(pelvis), lower), qmul(conj(lower), upper)),
      );
    }
    result[carried] = {
      shared_joint_angle_rad: turn,
      shared_joint_position_m: shift,
      half_turn_difference_rad: half,
    };
    expect(turn).toBeLessThan(1e-4);
    expect(shift).toBeLessThan(1e-3);
    expect(half).toBeLessThan(1e-4);
  }
  await report("split-spine", result);
}

export async function orientedMotion(ctx: GroupContext): Promise<void> {
  const scenario = (name: string, run: () => Promise<void>) =>
    ctx.scenario("oriented", name, run);
  await scenario("the whole hand follows the turning cupboard handle", () =>
    cupboard(ctx),
  );
  await scenario("two hands follow a moving case, and a hand follows one", () =>
    shippingCase(ctx),
  );
  const { COMPACT_JOINTS, COMPACT_SEGMENTS, SPINE_JOINTS, SPINE_SEGMENTS } =
    authored<Variants>("productions/m0019/rigs.ts");
  const ratio =
    legLength(COMPACT_JOINTS, LEGS) / legLength(worker().joints, LEGS);
  const run = { duration: 0.72, duty: 0.38, halfStroke: 0.28 };
  const walk = { duration: 1, duty: 0.62, halfStroke: 0.2 };
  const compact = {
    name: "compact_worker",
    segments: COMPACT_SEGMENTS,
    joints: COMPACT_JOINTS,
    ratio,
  };
  await scenario("retargeted run on the compact figure", () =>
    locomotion(ctx, { ...compact, ...run, clip: "compact_run" }),
  );
  await scenario("retargeted walk on the compact figure", () =>
    locomotion(ctx, { ...compact, ...walk, clip: "compact_walk" }),
  );
  await scenario("retargeted walk on the split spine", () =>
    locomotion(ctx, {
      name: "spine_worker",
      clip: "spine_walk",
      segments: SPINE_SEGMENTS,
      joints: SPINE_JOINTS,
      ratio: 1,
      ...walk,
    }),
  );
  await scenario("split spine turns as the single spine did", () =>
    splitSpine(ctx),
  );
}
