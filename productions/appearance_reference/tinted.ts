// A dressed figure with two independently tintable whites (a typed material on the shirt, a
// library material assigned through a slot on the trousers), ordinary white shoes, a colored belt
// and strap that are never tinted, and neutral gray detail on the shirt.

import {
  composition,
  instance,
  type MaterialInput,
  material,
  model,
  physicalAsset,
  production,
  slot,
} from "ai-sprite-asset-bench/author";
import { ADULT_FRAMES } from "../../library/model/humanoid/model";
import { type Paint, SEGMENTS } from "../../library/model/humanoid/parts";
import {
  humanoidBindings,
  humanoidRig,
} from "../../library/model/humanoid/rig";
import { swing } from "../spatial_reference/modular";

export const fabric = material("fabric", "#FFFFFF", { recolorable: true });

type Cm = readonly [number, number, number];
const box = (key: string, min: Cm, max: Cm, use: MaterialInput) => ({
  key,
  minCm: min,
  sizeCm: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] as const,
  material: use,
});

const PAINT: Record<Paint, MaterialInput> = {
  skin: "#C99C76",
  hair: "#51402E",
  shirt: slot("shirt"),
  sleeve: slot("shirt"),
  trousers: slot("trousers"),
  belt: "#B03028",
  shoe: "#FFFFFF",
  sole: "#1E1C1A",
  eye: "#2A2320",
};

/** Gray fill and gray variation: both stay neutral under a multiplied tint. */
const detail = {
  regions: [
    {
      id: "front",
      kind: "planar_region" as const,
      role: "exterior_surface",
      positionCm: ADULT_FRAMES.chest.positionCm,
      sizeCm: ADULT_FRAMES.chest.sizeCm,
      stepCm: 1 as const,
    },
  ],
  effects: [
    {
      region: "front",
      use: "detailing.variation",
      parameters: { seed: 7, amplitude: 24, feature_cm: [4, 4] },
    },
    {
      region: "front",
      use: "detailing.pattern",
      parameters: { kind: "fill", rect_cm: [4, 4, 14, 12], color: "#808080" },
    },
  ],
};

/** The hand frame the rig's grip anchors are filled from. */
const grip = (hand: string) => {
  const [x, y, z] = ADULT_FRAMES.leftGripCm;
  return {
    regions: [
      {
        id: "grip",
        kind: "frame" as const,
        role: "hand_frame",
        positionCm: [hand.startsWith("left") ? x : -x, y, z] as const,
      },
    ],
  };
};

function figure(
  key: string,
  shirt: MaterialInput,
  trousers: MaterialInput,
  detailed: boolean,
) {
  return physicalAsset({
    key,
    model: model({
      key: `m0026_${key}`,
      partitions: [
        { name: "body", priority: 0 },
        { name: "clothing", priority: 1 },
        { name: "gear", priority: 2 },
      ],
      children: [
        ...SEGMENTS.map((s) => ({
          key: s.key,
          partition:
            s.partition === "body" || s.partition === "hair"
              ? "body"
              : "clothing",
          inline: {
            materials: { shirt, trousers },
            pieces: s.boxes.map(([paint, b], i) =>
              box(
                `${paint}${i}`,
                [b[0], b[1], b[2]],
                [b[3], b[4], b[5]],
                PAINT[paint],
              ),
            ),
            ...(detailed && s.key === "chest" ? detail : {}),
            ...(s.key.endsWith("_hand") ? grip(s.key) : {}),
          },
        })),
        // a strap across the shirt: an ordinary occluder in front of a tintable surface
        {
          key: "strap",
          partition: "gear",
          inline: {
            pieces: [box("band", [-3, 119, 11], [3, 145, 14], "#2F6F9F")],
          },
        },
      ],
    }),
    rig: humanoidRig,
    bindings: { ...humanoidBindings, strap: "chest" },
    anchors: {
      left_grip: "left_hand:grip",
      right_grip: "right_hand:grip",
    },
  });
}

export const tinted = figure("tinted", fabric, "material.tintable_white", true);
export const tinted_plain = figure(
  "tinted_plain",
  fabric,
  "material.tintable_white",
  false,
);
/** What tinting `tinted_plain` should look like: the same figure painted in the tint colors. */
export const SHIRT_TINT = "#3366CC";
export const TROUSER_TINT = "#CC8833";
export const painted = figure("painted", SHIRT_TINT, TROUSER_TINT, false);

/** The same whites as ordinary materials: what recolorability must not change. */
export const ordinary = figure(
  "ordinary",
  material("fabric_plain", "#FFFFFF"),
  material("trim_plain", "#FFFFFF"),
  false,
);

const marching = (key: string, asset: typeof tinted) =>
  composition({
    key,
    duration: 1,
    instances: [
      instance("figure", asset, { play: { animation: swing, start: 0 } }),
    ],
  });

export const tinted_march = marching("tinted_march", tinted);
export const plain_march = marching("plain_march", tinted_plain);
export const painted_march = marching("painted_march", painted);
export const ordinary_march = marching("ordinary_march", ordinary);

export const tint_review = production({
  key: "tint_review",
  elevation: 20,
  views: [
    { name: "front", azimuth: 0 },
    { name: "oblique", azimuth: 40 },
  ],
  orientations: [
    { name: "authored", rotation: [0, 0, 0] },
    { name: "turned", rotation: [0, 90, 0] },
  ],
  pixelsPerUnit: 80,
  fps: 4,
  depthRange: [-4, 4],
  lightingSpace: "world",
  ambient: 0.7,
  lights: [{ direction: [0.4, 0.8, 0.5], intensity: 0.3 }],
  channels: ["color", "depth", "identity"],
});
