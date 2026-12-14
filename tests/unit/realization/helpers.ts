import { expect } from "bun:test";
import { compile, formatDiagnostic } from "../../../src/dsl";
import type { Vec3 } from "../../../src/realize/frames";
import { apply, basis, compose, frameOf } from "../../../src/realize/frames";
import {
  type PlanInstance,
  planRealization,
  type RealizationPlan,
  type RealizeOptions,
  type RealizeTarget,
} from "../../../src/realize/plan";

export function planOf(
  files: Record<string, string>,
  entry: string,
  target: RealizeTarget,
  options?: RealizeOptions,
): RealizationPlan {
  const r = compile(files, { entries: [entry] });
  if (!r.ok) throw new Error(r.diagnostics.map(formatDiagnostic).join("\n"));
  const p = planRealization(r.model, target, options);
  if (!p.ok)
    throw new Error(
      p.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"),
    );
  return p.plan;
}

export function instance(plan: RealizationPlan, name: string): PlanInstance {
  const i = plan.instances.find((x) => x.name === name);
  if (!i) throw new Error(`no instance ${name}`);
  return i;
}

export const near = (
  actual: readonly number[],
  expected: readonly number[],
  eps = 1e-9,
): void => {
  expect(actual).toHaveLength(expected.length);
  for (const [i, e] of expected.entries())
    expect(Math.abs((actual[i] as number) - e)).toBeLessThan(eps);
};

/** Composition-space position of a bone pivot. */
export const bonePivot = (i: PlanInstance, bone: string): Vec3 =>
  apply(
    i.placementFrame,
    (i.bones.find((b) => b.name === bone) as { frame: { t: Vec3 } }).frame.t,
  );

export const anchorFrame = (i: PlanInstance, anchor: string) => {
  const a = i.anchors.find((x) => x.name === anchor);
  if (!a) throw new Error(`no anchor ${anchor}`);
  return compose(i.placementFrame, a.frame);
};

export const partCorner = (
  i: PlanInstance,
  part: string,
  which: "lo" | "hi",
): Vec3 => {
  const p = i.parts.find((x) => x.name === part);
  if (!p) throw new Error(`no part ${part}`);
  const bone = i.bones.find((b) => b.name === p.bone) as {
    frame: ReturnType<typeof frameOf>;
  };
  const f = compose(
    i.placementFrame,
    compose(bone.frame, frameOf(p.position, p.rotation)),
  );
  const box = p.boxes[0] as { lo: Vec3; hi: Vec3 };
  return apply(f, box[which]);
};

export const partOrigin = (i: PlanInstance, part: string): Vec3 => {
  const p = i.parts.find((x) => x.name === part);
  if (!p) throw new Error(`no part ${part}`);
  const bone = i.bones.find((b) => b.name === p.bone) as {
    frame: ReturnType<typeof frameOf>;
  };
  return apply(compose(i.placementFrame, bone.frame), p.position);
};

export { basis };
