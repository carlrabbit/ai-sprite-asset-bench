// Independently produced character layers: body, clothing and equipment of one clothed adult,
// sharing the rig, the clip and the profile, plus the combined figure as one reference layer.
//
// Partition mapping regroups what a model exports but cannot leave anything out, so selective
// production is ordinary TypeScript: every production keeps every component (stable component
// paths, bindings and grip anchors) and empties the geometry of the layers it does not carry.

import {
  animation,
  type ChildInput,
  model,
  physicalAsset,
  production,
  rotate,
} from "ai-sprite-asset-bench/author";
import { ADULT_FRAMES, figureModel } from "../../library/model/humanoid/model";
import { SEGMENTS } from "../../library/model/humanoid/parts";
import {
  humanoidBindings,
  humanoidRig,
} from "../../library/model/humanoid/rig";

export type LayerName = "body" | "clothing" | "equipment";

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

/** `shared` puts all layers into one render partition (the combined reference). */
function outfit(layers: readonly LayerName[], shared: boolean) {
  const has = (layer: LayerName): boolean => layers.includes(layer);
  const figure = figureModel(
    SEGMENTS.map((s) => ({
      ...s,
      boxes: has(BODY.has(s.partition) ? "body" : "clothing") ? s.boxes : [],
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
  return model({
    key: `m0024_outfit_${layers.join("_")}${shared ? "_shared" : ""}`,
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

const published = (key: string, layers: readonly LayerName[], shared = false) =>
  physicalAsset({
    key,
    model: outfit(layers, shared),
    rig: humanoidRig,
    bindings,
    anchors: {
      left_grip: "figure/left_hand:grip",
      right_grip: "figure/right_hand:grip",
    },
  });

export const body = published("body", ["body"]);
export const clothing = published("clothing", ["clothing"]);
export const equipment = published("equipment", ["equipment"]);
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
  true,
);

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
