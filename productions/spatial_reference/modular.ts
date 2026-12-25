// Independently produced character layers: body, clothing and equipment of one clothed adult,
// sharing the rig, the clip and the profile, plus the combined figure as one reference layer.
//
// Partition mapping regroups what a model exports but cannot leave anything out, so selective
// production is ordinary TypeScript: every production keeps every component (stable component
// paths, bindings and grip anchors) and empties the geometry of the layers it does not carry.

import {
  animation,
  type ChildInput,
  composition,
  instance,
  model,
  physicalAsset,
  production,
  rotate,
} from "ai-sprite-asset-bench/author";
import { ADULT_FRAMES, figureModel } from "../../library/model/humanoid/model";
import { type Paint, SEGMENTS } from "../../library/model/humanoid/parts";
import {
  humanoidBindings,
  humanoidRig,
} from "../../library/model/humanoid/rig";

export type LayerName = "body" | "clothing" | "equipment";

// Compatibility sets are the author's assertion of what is meant to be worn together; nothing is
// derived from the rig or the motion. The pack and staff are also cut to suit a larger adult.
export const ADULT = "humanoid.adult.standard";
export const LARGE_ADULT = "humanoid.adult.large";
export const CHILD = "humanoid.child.standard";

/** The figure's partitions that belong to the body; the others are clothing. */
const BODY = new Set(["body", "hair"]);

type Cm = readonly [number, number, number];
const box = (key: string, min: Cm, max: Cm, material: string) => ({
  key,
  minCm: min,
  sizeCm: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] as const,
  material,
});

/** A pack behind the chest and a staff in the right hand, in the figure's rest coordinates. */
const EQUIPMENT: readonly {
  readonly key: string;
  readonly bone: string;
  readonly pieces: ReturnType<typeof box>[];
}[] = [
  {
    key: "pack",
    bone: "chest",
    pieces: [box("bag", [-13, 112, -23], [13, 142, -11], "#8C5A2E")],
  },
  {
    key: "staff",
    bone: "right_hand",
    pieces: [box("shaft", [-24, 30, 6], [-21, 150, 9], "#6B4F36")],
  },
];

type Repaint = Partial<Record<Paint, Paint>>;

/** `shared` puts all layers into one render partition (the combined reference). */
function outfit(
  layers: readonly LayerName[],
  shared: boolean,
  repaint: Repaint = {},
) {
  const has = (layer: LayerName): boolean => layers.includes(layer);
  const figure = figureModel(
    SEGMENTS.map((s) => ({
      ...s,
      boxes: has(BODY.has(s.partition) ? "body" : "clothing")
        ? s.boxes.map(([paint, b]) => [repaint[paint] ?? paint, b] as const)
        : [],
    })),
    ADULT_FRAMES,
  );
  const target = (layer: LayerName): string => (shared ? "figure" : layer);
  const children: ChildInput[] = [
    {
      key: "figure",
      use: figure,
      partitionMap: {
        body: target("body"),
        hair: target("body"),
        trousers: target("clothing"),
        shirt: target("clothing"),
        shoes: target("clothing"),
      },
    },
    ...EQUIPMENT.map((e) => ({
      key: e.key,
      partition: target("equipment"),
      inline: { pieces: has("equipment") ? e.pieces : [] },
    })),
  ];
  const dyed = Object.keys(repaint).length > 0;
  return model({
    key: `m0024_outfit_${layers.join("_")}${shared ? "_shared" : ""}${dyed ? "_dyed" : ""}`,
    partitions: shared
      ? [{ name: "figure", priority: 0 }]
      : [
          { name: "body", priority: 0 },
          { name: "clothing", priority: 1 },
          { name: "equipment", priority: 2 },
        ],
    children,
  });
}

const bindings = Object.fromEntries([
  ...Object.entries(humanoidBindings).map(([k, v]) => [`figure/${k}`, v]),
  ...EQUIPMENT.map((e) => [e.key, e.bone]),
]);

const published = (
  key: string,
  layers: readonly LayerName[],
  {
    shared = false,
    repaint,
    compatibility = [ADULT],
  }: {
    shared?: boolean;
    repaint?: Repaint;
    compatibility?: readonly string[];
  } = {},
) =>
  physicalAsset({
    key,
    model: outfit(layers, shared, repaint),
    compatibility,
    rig: humanoidRig,
    bindings,
    anchors: {
      left_grip: "figure/left_hand:grip",
      right_grip: "figure/right_hand:grip",
    },
  });

export const body = published("body", ["body"]);
export const clothing = published("clothing", ["clothing"]);
/** Another appearance of the same set: interchangeable with `clothing` by declaration. */
export const clothing_dyed = published("clothing_dyed", ["clothing"], {
  repaint: { shirt: "trousers", sleeve: "trousers" },
});
export const equipment = published("equipment", ["equipment"], {
  compatibility: [LARGE_ADULT, ADULT],
});
/** Everything, each layer still its own partition. */
export const complete = published("complete", [
  "body",
  "clothing",
  "equipment",
]);
/** Everything in one partition: what one renderer sees with mutual occlusion. */
export const combined = published(
  "combined",
  ["body", "clothing", "equipment"],
  { shared: true },
);

/** A child-sized figure without a rig: it shares no set with the adult layers. */
export const child_body = physicalAsset({
  key: "child_body",
  compatibility: [CHILD],
  model: model({
    key: "m0026_child",
    children: [
      {
        key: "torso",
        inline: {
          pieces: [
            box("legs", [-8, 0, -5], [8, 45, 5], "#4A5568"),
            box("chest", [-11, 45, -7], [11, 80, 7], "#B7794A"),
            box("head", [-9, 80, -8], [9, 100, 8], "#D9A57E"),
          ],
        },
      },
    ],
  }),
});

/** Declares no set at all, which is valid for an ordinary asset. */
export const crate = physicalAsset({
  key: "crate",
  model: model({
    key: "m0026_crate",
    children: [
      {
        key: "box",
        inline: {
          pieces: [box("box", [-20, 0, -20], [20, 40, 20], "#8C6A3F")],
        },
      },
    ],
  }),
});

/** Arms swing past the body and the staff crosses the legs, so occlusion changes over the clip. */
export const swing = animation({
  key: "swing",
  contract: humanoidRig.contract,
  duration: 1,
  loop: true,
  tracks: [
    rotate("right_upper_arm", [
      [0, [-70, 0, 0]],
      [0.5, [45, 0, 0]],
      [1, [-70, 0, 0]],
    ]),
    rotate("left_upper_arm", [
      [0, [45, 0, 0]],
      [0.5, [-70, 0, 0]],
      [1, [45, 0, 0]],
    ]),
    rotate("chest", [
      [0, [0, -20, 0]],
      [0.5, [0, 20, 0]],
      [1, [0, -20, 0]],
    ]),
  ],
});

/** Two packs of one asset among disjoint and undeclared neighbours, standing still. */
export const lineup = composition({
  key: "lineup",
  instances: [
    instance("wearer", body),
    instance("jacket", clothing),
    instance("pack_a", equipment),
    instance("pack_b", equipment, { position: [1, 0, 0] }),
    instance("bystander", child_body, { position: [2, 0, 0] }),
    instance("cargo", crate, { position: [3, 0, 0] }),
  ],
});

/** The same packs playing one clip from different starts. */
export const march = composition({
  key: "march",
  duration: 1,
  instances: [
    instance("wearer", body, { play: { animation: swing, start: 0 } }),
    instance("jacket", clothing, { play: { animation: swing, start: 0 } }),
    instance("pack_b", equipment, {
      position: [1, 0, 0],
      play: { animation: swing, start: 0.25 },
    }),
    instance("cargo", crate, { position: [2, 0, 0] }),
  ],
});

export const layered = production({
  key: "layered",
  elevation: 25,
  views: [
    { name: "oblique", azimuth: 35 },
    { name: "side", azimuth: 90 },
  ],
  pixelsPerUnit: 80,
  fps: 4,
  depthRange: [-4, 4],
  lightingSpace: "world",
  ambient: 0.7,
  lights: [{ direction: [0.4, 0.8, 0.5], intensity: 0.3 }],
  channels: ["color", "depth", "identity"],
});
