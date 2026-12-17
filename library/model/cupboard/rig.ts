import { jointRig, physicalAsset } from "ai-sprite-asset-bench/author";
import { cupboard } from "./model";

export const cupboardRig = jointRig({
  key: "hinged_door",
  joints: [
    ["root", null, [0, 0, 0]],
    ["hinge", "root", [-36, 0, 22.5]],
  ],
  anchors: [
    // both filled from the handle's authored frames
    { name: "handle", bone: "hinge" },
    { name: "wrist_contact", bone: "hinge" },
  ],
});

export const cabinet = physicalAsset({
  key: "cabinet",
  model: cupboard,
  rig: cupboardRig,
  bindings: { door: "hinge" },
  anchors: {
    handle: "door/handle:grip",
    wrist_contact: "door/handle:wrist",
  },
});
