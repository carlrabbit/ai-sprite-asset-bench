# Worked example — modular articulated character

**Non-normative design example:** 2026-12-13. A complete set of TypeScript modules. The unit tests extract the five modules from this file, evaluate them as ordinary trusted source and assert concrete voxel and rig results (`tests/unit/domain/example.test.ts`), so the documented example cannot drift from the API. M0003–M0005 realize, evaluate and preview this example in the native editor; the full production package described below is the intended M0006 result. This intentionally exercises metric grids, imports, ordinary helper functions, concrete rig contracts, FK/IK, appearance variants, multi-asset composition and depth-layered production. The simple stylized proportions are illustrative, not an artistic style requirement.

## 1. Shared geometry and materials — geometry.ts

```ts
import { fill, geometry, material, remove } from "ai-sprite-asset-bench/author";

export const skin = material("skin", "#C99C76");
export const cloth = material("cloth", "#557C68");
export const blue_cloth = material("blue_cloth", "#5078A4");
export const trousers = material("trousers", "#4C596C");
export const hair = material("hair", "#62452F");
export const eyes = material("eyes", "#302B28");
export const oak = material("oak", "#9B754C");

/** A solid box in 10 cm cells: an ordinary function, not a template language. */
const block = (key: string, size: [number, number, number], surface: typeof skin) =>
  geometry({ key, size, cellCm: 10, operations: [fill(surface)] });

export const torso = block("torso", [4, 4, 2], skin);
export const arm = block("arm", [1, 3, 1], skin);
export const hand = block("hand", [1, 1, 1], skin);
export const leg = block("leg", [2, 6, 2], trousers);
export const green_shirt = block("green_shirt", [4, 4, 2], cloth);
export const blue_shirt = block("blue_shirt", [4, 4, 2], blue_cloth);
export const green_sleeve = block("green_sleeve", [1, 2, 1], cloth);
export const blue_sleeve = block("blue_sleeve", [1, 2, 1], blue_cloth);

/** A finer 1 cm grid where the face needs it: features are 5 cm. */
export const head = geometry({
  key: "head",
  size: [30, 30, 25],
  cellCm: 1,
  operations: [
    fill(skin),
    // hair on top
    fill(hair, { from: [0, 25, 0], to: [29, 29, 24] }),
    // one eye on each side of the +Z face
    fill(eyes, { from: [5, 15, 20], to: [9, 19, 24] }),
    fill(eyes, { from: [20, 15, 20], to: [24, 19, 24] }),
  ],
});

export const crate = geometry({
  key: "crate_box",
  size: [3, 3, 3],
  cellCm: 10,
  operations: [fill(oak), remove({ from: [1, 1, 1], to: [1, 2, 1] })],
});
```

+Z is the face direction. Body parts use 10 cm cells and the head 1 cm cells: the torso is 40 x 40 x 20 cm and the head 30 x 30 x 25 cm.

## 2. Rig contract and concrete rig — humanoid.ts

```ts
import { rig, rigContract } from "ai-sprite-asset-bench/author";

export const humanoid = rigContract({
  key: "humanoid",
  bones: [
    { name: "root", parent: null },
    { name: "torso", parent: "root" },
    { name: "head", parent: "torso" },
    { name: "right_upper_arm", parent: "torso" },
    { name: "right_forearm", parent: "right_upper_arm" },
    { name: "right_hand", parent: "right_forearm" },
    { name: "left_upper_arm", parent: "torso" },
    { name: "left_forearm", parent: "left_upper_arm" },
    { name: "left_hand", parent: "left_forearm" },
    { name: "right_leg", parent: "root" },
    { name: "left_leg", parent: "root" },
  ],
  anchors: [
    { name: "forward", bone: "root" },
    { name: "right_grip", bone: "right_hand" },
    { name: "left_grip", bone: "left_hand" },
  ],
  chains: [
    { name: "right_arm", root: "right_upper_arm", end: "right_hand" },
    { name: "left_arm", root: "left_upper_arm", end: "left_hand" },
  ],
});

export const worker = rig({
  key: "worker",
  contract: humanoid,
  bones: [
    { name: "root", position: [0, 0, 0] },
    { name: "torso", position: [0, 0.6, 0] },
    { name: "head", position: [0, 0.4, 0] },
    { name: "right_upper_arm", position: [-0.25, 0.35, 0] },
    { name: "right_forearm", position: [0, -0.3, 0] },
    { name: "right_hand", position: [0, -0.3, 0] },
    { name: "left_upper_arm", position: [0.25, 0.35, 0] },
    { name: "left_forearm", position: [0, -0.3, 0] },
    { name: "left_hand", position: [0, -0.3, 0] },
    { name: "right_leg", position: [-0.1, 0.6, 0] },
    { name: "left_leg", position: [0.1, 0.6, 0] },
  ],
  anchors: [
    { name: "forward", position: [0, 0, 0], rotation: [0, 0, 0] },
    { name: "right_grip", position: [0, 0, 0] },
    { name: "left_grip", position: [0, 0, 0] },
  ],
  chains: [
    { name: "right_arm", pole: [-0.64, 0.64, -0.16] },
    { name: "left_arm", pole: [0.64, 0.64, -0.16] },
  ],
});
```

The character faces +Z; anatomical right is -X and left is +X. The forward anchor marks that rest orientation without overriding the asset frame. The arm has two 0.3 m segments and a joint at the hand origin. The leg parts are rigid in this example; the full language is not limited to this rig.

## 3. Appearance and variants — worker.ts

```ts
import { appearance, asset, layer, part, sublayer } from "ai-sprite-asset-bench/author";
import {
  arm,
  blue_shirt,
  blue_sleeve,
  green_shirt,
  green_sleeve,
  hand,
  head,
  leg,
  torso,
} from "./geometry";
import { worker } from "./humanoid";

const body = layer("body", 0, [
  part("torso", torso, { attach: "torso", position: [-0.2, 0, -0.1] }),
  part("head", head, { attach: "head", position: [-0.15, 0, -0.125] }),
  part("right_upper", arm, { attach: "right_upper_arm", position: [-0.05, -0.3, -0.05] }),
  part("right_lower", arm, { attach: "right_forearm", position: [-0.05, -0.3, -0.05] }),
  part("right_hand", hand, { attach: "right_hand", position: [-0.05, -0.1, -0.05] }),
  part("left_upper", arm, { attach: "left_upper_arm", position: [-0.05, -0.3, -0.05] }),
  part("left_lower", arm, { attach: "left_forearm", position: [-0.05, -0.3, -0.05] }),
  part("left_hand", hand, { attach: "left_hand", position: [-0.05, -0.1, -0.05] }),
]);
const legs = layer("legs", 20, [
  part("right_leg", leg, { attach: "right_leg", position: [-0.1, -0.6, -0.1] }),
  part("left_leg", leg, { attach: "left_leg", position: [-0.1, -0.6, -0.1] }),
]);

export const worker_green = appearance({
  key: "worker_green",
  rig: worker,
  layers: [body, legs, layer("shirt", 40, [], [
      sublayer("torso", [
        part("shirt_body", green_shirt, { attach: "torso", position: [-0.2, 0, -0.1] }),
      ]),
      sublayer("sleeves", [
        part("right_sleeve", green_sleeve, { attach: "right_upper_arm", position: [-0.05, -0.2, -0.05] }),
        part("left_sleeve", green_sleeve, { attach: "left_upper_arm", position: [-0.05, -0.2, -0.05] }),
      ]),
    ])],
});

/** The variant is ordinary composition: the same layers with another shirt. */
export const worker_blue = appearance({
  key: "worker_blue",
  rig: worker,
  layers: [body, legs, layer("shirt", 40, [], [
      sublayer("torso", [
        part("shirt_body", blue_shirt, { attach: "torso", position: [-0.2, 0, -0.1] }),
      ]),
      sublayer("sleeves", [
        part("right_sleeve", blue_sleeve, { attach: "right_upper_arm", position: [-0.05, -0.2, -0.05] }),
        part("left_sleeve", blue_sleeve, { attach: "left_upper_arm", position: [-0.05, -0.2, -0.05] }),
      ]),
    ])],
});

const footprint = { min: [-0.2, 0, -0.1], max: [0.2, 0, 0.1] } as const;
export const green_worker = asset({ key: "green_worker", appearance: worker_green, footprint });
export const blue_worker = asset({ key: "blue_worker", appearance: worker_blue, footprint });
```

Both shirts share exactly the body geometry surface dimensions to illustrate deterministic depth ties: shirt priority wins. Real garments may have different shape and finer density; priority is not a substitute for actual depth. Shirt sublayers remain independent of bone hierarchy. Both variants reuse identical body/legs outputs when animation and production inputs match.

## 4. Shared motion library — motion.ts

```ts
import { animation, pose, reach, rotate } from "ai-sprite-asset-bench/author";
import { humanoid } from "./humanoid";

export const ready = pose({
  key: "ready",
  contract: humanoid,
  rotations: [{ bone: "head", value: [0, 0, 0] }],
});

export const reachClip = animation({
  key: "reach",
  contract: humanoid,
  duration: 0.8,
  loop: false,
  basePose: ready,
  tracks: [
    rotate("head", [
      [0, [0, 0, 0]],
      [0.4, [0, 15, 0]],
      [0.8, [0, 15, 0]],
    ]),
    reach(
      "right_arm",
      "asset",
      [
        [0, [-0.25, 0.35, 0]],
        [0.4, [-0.28, 0.72, 0.28]],
        [0.8, [-0.28, 0.72, 0.28]],
      ],
      { interpolation: "linear" },
    ),
  ],
  events: [{ time: 0.4, name: "contact" }],
});
```

The final hand target is about 0.37 m from the shoulder (-0.25,0.95,0), within the 0.6 m chain reach; actual native solver behavior and pole stability remain unverified. FK head motion and IK arm motion are combined. The same clip references a semantic contract and can be evaluated against other compatible rigs; already-rendered layers require concrete rig equality.

## 5. Static prop, coordinated composition and production — scene.ts

```ts
import {
  appearance,
  asset,
  composition,
  follow,
  instance,
  layer,
  part,
  production,
  rig,
  rigContract,
} from "ai-sprite-asset-bench/author";
import { crate } from "./geometry";
import { reachClip } from "./motion";
import { blue_worker, green_worker } from "./worker";

export const prop = rigContract({
  key: "prop",
  bones: [{ name: "root", parent: null }],
  anchors: [{ name: "handle", bone: "root" }],
});
export const crate_rig = rig({
  key: "crate_rig",
  contract: prop,
  bones: [{ name: "root", position: [0, 0, 0] }],
  anchors: [{ name: "handle", position: [0.15, 0.3, 0.15] }],
});
export const crate_appearance = appearance({
  key: "crate_appearance",
  rig: crate_rig,
  layers: [layer("body", 0, [part("crate", crate, { attach: "root" })])],
});
export const crate_asset = asset({
  key: "crate",
  appearance: crate_appearance,
  bounds: { min: [0, 0, 0], max: [0.3, 0.3, 0.3] },
});

export const green_reach = composition({
  key: "green_reach",
  duration: 0.8,
  instances: [
    instance("actor", green_worker, { play: { animation: reachClip, start: 0 } }),
    instance("prop", crate_asset, { position: [-0.43, 0.42, 0.13] }),
  ],
  constraints: [
    follow("actor", "right_arm", { instance: "prop", anchor: "handle" }, 0.4, 0.8),
  ],
});

export const blue_reach = composition({
  key: "blue_reach",
  duration: 0.8,
  instances: [
    instance("actor", blue_worker, { play: { animation: reachClip, start: 0 } }),
    instance("prop", crate_asset, { position: [-0.43, 0.42, 0.13] }),
  ],
  constraints: [
    follow("actor", "right_arm", { instance: "prop", anchor: "handle" }, 0.4, 0.8),
  ],
});

export const game = production({
  key: "game",
  elevation: 45,
  views: [
    { name: "front", azimuth: 0 },
    { name: "front_left", azimuth: 45 },
    { name: "left", azimuth: 90 },
    { name: "back_left", azimuth: 135 },
    { name: "back", azimuth: 180 },
    { name: "back_right", azimuth: 225 },
    { name: "right", azimuth: 270 },
    { name: "front_right", azimuth: 315 },
  ],
  pixelsPerUnit: 80,
  fps: 10,
  depthRange: [-3.2, 3.2],
  lightingSpace: "world",
  ambient: 1,
  channels: ["color", "depth"],
});

export * from "./worker";
```

Here the prop handle is at (-0.28,0.72,0.28), matching the last authored target; follow overrides the IK target during contact. A moved or animated prop could supply a moving anchor. This prop is elevated deliberately to illustrate contact rather than realistic furniture placement.

## 6. Expected production result

Select either composition and the same game profile through the production operation; repeat the call for the other composition when producing both. The explicit view list is equivalent to directions 8. The profile uses flat color (ambient 1, no directional lights); a lit profile could declare light direction and intensity in the selected lighting_space. A standardized front/left/back/right preview at elevation 0 is independent of this production profile. The nonloop duration 0.8 seconds yields eight timed frames at 0.0 through 0.7 seconds and a terminal hold at 0.8 seconds, eight viewing directions. Actor partitions: body, legs, shirt/torso, shirt/sleeves; prop partition: body. There are 9 x 8 x 5 = 360 logical layer-frame-direction entries per composition, with matching color/depth where nonempty. Each nonempty entry publishes its individual color PNG and corresponding depth PNG. Empty entries have no image files. Model-owned partitions are preserved, offsets preserve common registration, and any atlas packing occurs in the consuming engine. The second composition changes only shirt appearance, allowing the other partitions to be reused in principle; deduplication/caching is not a requirement.

At direction 0 (front), camera azimuth is 0 and elevation is 45 degrees and scale 80 pixels/unit. Depth is shared within [-3.2,3.2] and encoded using the production contract; no per-layer normalization. The shirt wins exact body depth ties by priority, while actual nearer surfaces still win where limbs and props overlap. The manifest contains frame timing, layer priorities, root/anchor samples, contact event and authored footprint/bounds. No runtime voxel or rig evaluation is needed.

This is a walkthrough, not evidence of a Blockbench-rendered asset. Future milestone validation uses real assets and the actual host, not claim success based on the document alone.
