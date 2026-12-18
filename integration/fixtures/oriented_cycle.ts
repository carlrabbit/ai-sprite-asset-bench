// Two workers whose hands each follow the other's: refused as a dependency cycle.
import { composition, follow, instance } from "ai-sprite-asset-bench/author";
import { worker } from "../../library/model/humanoid/rig";

export { worker };

const mate = (from: string, to: string) =>
  follow(from, "left_arm", { instance: to, anchor: "left_wrist" }, 0, 1, {
    anchor: "left_grip",
  });

export const cycleScene = composition({
  key: "oriented_cycle",
  duration: 1,
  instances: [instance("a", worker), instance("b", worker)],
  constraints: [mate("a", "b"), mate("b", "a")],
});
