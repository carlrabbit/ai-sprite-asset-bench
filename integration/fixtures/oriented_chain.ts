// A dependency chain of oriented follows: a case drives one worker's arms, and a second worker's
// right hand follows the first worker's left wrist (an anchor with no offset from its joint).
// The follower is listed first on purpose.
import { composition, follow, instance } from "ai-sprite-asset-bench/author";
import { worker } from "../../library/model/humanoid/rig";
import {
  CASE_AT,
  carriedCase,
  DURATION,
  LEFT_OFFSET,
  liftCase,
  RIGHT_OFFSET,
} from "../../productions/m0019/shipping_case";

export { carriedCase, worker };

const arm = (side: "left" | "right") => ({
  name: `${side}_arm`,
  anchor: `grip_${side}`,
});

export const chainScene = composition({
  key: "oriented_chain",
  duration: DURATION,
  instances: [
    instance("helper", worker, {
      position: [0.55, 0, 0.6],
      rotation: [0, -90, 0],
    }),
    instance("actor", worker),
    instance("case", carriedCase, {
      position: CASE_AT,
      play: { animation: liftCase, start: 0 },
    }),
  ],
  constraints: [
    follow(
      "helper",
      "right_arm",
      { instance: "actor", anchor: "left_wrist" },
      0,
      DURATION,
      { anchor: "right_grip", offset: { rotation: [0, 180, 0] } },
    ),
    ...(["left", "right"] as const).map((side) =>
      follow(
        "actor",
        arm(side).name,
        { instance: "case", anchor: arm(side).anchor },
        0,
        DURATION,
        {
          anchor: `${side}_grip`,
          offset: side === "left" ? LEFT_OFFSET : RIGHT_OFFSET,
        },
      ),
    ),
  ],
});
