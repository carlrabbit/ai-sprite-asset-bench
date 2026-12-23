// The evaluated scene of a static target computed from its plan alone. A static target without IK
// targets has no native evaluation: forward kinematics of the planner places bones, cuboids,
// anchors and regions exactly as the editor does. Pure.

import type { Vec3 } from "../domain/math";
import { apply, compose, frameOf } from "../realize/frames";
import type { PlanBox, RealizationPlan } from "../realize/plan";
import type { EvaluatedInstance, EvaluatedScene, SolidCube } from "./scene";

/** Whether this plan can only be evaluated natively (motion, constraints or IK targets). */
export const needsNativeEvaluation = (plan: RealizationPlan): boolean =>
  plan.motion.evaluated ||
  plan.instances.some((i) => i.chains.some((c) => c.driver !== null));

export const boxCorners = (b: Pick<PlanBox, "lo" | "hi">): Vec3[] =>
  [b.lo[0], b.hi[0]].flatMap((x) =>
    [b.lo[1], b.hi[1]].flatMap((y) =>
      [b.lo[2], b.hi[2]].map((z): Vec3 => [x, y, z]),
    ),
  );

export function staticScene(plan: RealizationPlan): EvaluatedScene {
  if (needsNativeEvaluation(plan))
    throw new Error("this target needs native evaluation");
  const instances: EvaluatedInstance[] = [];
  const cubes: SolidCube[] = [];
  for (const inst of plan.instances) {
    const bones = new Map(
      inst.bones.map((b) => [b.name, compose(inst.placementFrame, b.frame)]),
    );
    const root = inst.bones.find((b) => b.parent === null);
    instances.push({
      name: inst.name,
      root: (root && bones.get(root.name)) ?? inst.placementFrame,
      anchors: inst.anchors.map((a) => ({
        name: a.name,
        frame: compose(inst.placementFrame, a.frame),
      })),
      bones,
    });
    for (const part of inst.parts) {
      const bone = bones.get(part.bone);
      if (!bone) throw new Error(`unknown bone '${part.bone}'`);
      const at = compose(bone, frameOf(part.position, part.rotation));
      for (const box of part.boxes)
        cubes.push({
          instance: inst.name,
          component: part.component,
          corners: boxCorners(box).map((p) => apply(at, p)),
        });
    }
  }
  return { instances, cubes };
}
