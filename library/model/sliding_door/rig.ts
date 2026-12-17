import { jointRig, physicalAsset } from "ai-sprite-asset-bench/author";
import { slidingDoor } from "./model";

export const slidingDoorRig = jointRig({
  key: "sliding_door",
  joints: [
    ["root", null, [0, 0, 0]],
    ["slide_joint", "root", [-45, 0, 2]],
  ],
  anchors: [
    { name: "pull", bone: "slide_joint", position: [0.31, 1.06, 0.04] },
  ],
});

export const slider = physicalAsset({
  key: "slider",
  model: slidingDoor,
  rig: slidingDoorRig,
  bindings: { leaf: "slide_joint" },
});
