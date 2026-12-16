// M0006 production seed: a tiny authored asset whose partitions have independently known depths.
// Expected pixels, depths and metadata are derived by hand from this source (and the camera
// contract), never from the renderer.
//
// Front view (azimuth 0, elevation 0, +Z toward the camera, screen-right +X, 4 pixels per unit),
// cells are 1 unit, the image is 8 x 4 pixels at offset [0, -4]:
//
//        x in [0,1]  (pixels 0..3)                    x in [1,2]  (pixels 4..7)
//   body   front cell, green, face z=3  (q 57343)      rear slab, red, face z=1 (q 40959)
//          (hides the rear slab's left half)
//   cover  -                                           blue cell z in [1,2], face z=2 (q 49151)
//   decal  a (yellow) and b (magenta) cells z in [2,3], face z=3, coplanar with body.front
//
// priorities: body 0, cover 1, decal 2 (sublayers a and b inherit it). Back view (azimuth 180):
// screen-right is -X, depth is -z: the rear slab is nearest everywhere in `body`, hiding its own
// front cell, so the same partition shows different color and depth than from the front.

import {
  animation,
  appearance,
  asset,
  bundleOf,
  geometry,
  layer,
  material,
  mergeBundles,
  part,
  point,
  production,
  rig,
  rigContract,
  sublayer,
  translate,
} from "../../../src/author/index";
import type { Bundle } from "../../../src/domain";
import { exampleBundle } from "../realization/example";

export const MATERIAL_RGB: Record<string, [number, number, number]> = {
  red: [0xc0, 0x40, 0x20],
  green: [0x20, 0xa0, 0x40],
  blue: [0x20, 0x40, 0xc0],
  yellow: [0xe0, 0xc0, 0x20],
  magenta: [0xc0, 0x20, 0xc0],
};

export function productionDefs() {
  const red = material("red", "#C04020");
  const green = material("green", "#20A040");
  const blue = material("blue", "#2040C0");
  const yellow = material("yellow", "#E0C020");
  const magenta = material("magenta", "#C020C0");
  const slab = geometry({
    key: "slab",
    size: [2, 1, 1],
    cellCm: 100,
    operations: [point(red, [0, 0, 0]), point(red, [1, 0, 0])],
  });
  const green_cell = geometry({
    key: "green_cell",
    size: [1, 1, 1],
    cellCm: 100,
    operations: [point(green, [0, 0, 0])],
  });
  const blue_cell = geometry({
    key: "blue_cell",
    size: [1, 1, 1],
    cellCm: 100,
    operations: [point(blue, [0, 0, 0])],
  });
  const yellow_cell = geometry({
    key: "yellow_cell",
    size: [1, 1, 1],
    cellCm: 100,
    operations: [point(yellow, [0, 0, 0])],
  });
  const magenta_cell = geometry({
    key: "magenta_cell",
    size: [1, 1, 1],
    cellCm: 100,
    operations: [point(magenta, [0, 0, 0])],
  });
  const stack_contract = rigContract({
    key: "stack_contract",
    bones: [{ name: "root", parent: null }],
    anchors: [{ name: "origin", bone: "root" }],
  });
  const stack_rig = rig({
    key: "stack_rig",
    contract: stack_contract,
    bones: [{ name: "root", position: [0, 0, 0] }],
    anchors: [{ name: "origin", position: [0, 0, 0] }],
  });
  const stack_appearance = appearance({
    key: "stack_appearance",
    rig: stack_rig,
    layers: [
      layer("body", 0, [
        part("rear", slab, { attach: "root", position: [0, 0, 0] }),
        part("front", green_cell, { attach: "root", position: [0, 0, 2] }),
      ]),
      layer("cover", 1, [
        part("cover_cell", blue_cell, { attach: "root", position: [1, 0, 1] }),
      ]),
      layer(
        "decal",
        2,
        [],
        [
          sublayer("b", [
            part("b_cell", magenta_cell, {
              attach: "root",
              position: [0, 0, 2],
            }),
          ]),
          sublayer("a", [
            part("a_cell", yellow_cell, {
              attach: "root",
              position: [0, 0, 2],
            }),
          ]),
        ],
      ),
    ],
  });
  const stack = asset({ key: "stack", appearance: stack_appearance });
  const drift = animation({
    key: "drift",
    contract: stack_contract,
    duration: 0.8,
    loop: true,
    tracks: [
      translate("root", [
        [0, [0, 0, 0]],
        [0.8, [2, 0, 0]],
      ]),
    ],
    events: [
      { time: 0, name: "step", payload: "L" },
      { time: 0.4, name: "mid" },
      { time: 0.8, name: "step", payload: "L" },
      { time: 0.8, name: "end" },
    ],
  });
  const drift_once = animation({
    key: "drift_once",
    contract: stack_contract,
    duration: 0.8,
    loop: false,
    tracks: [
      translate("root", [
        [0, [0, 0, 0]],
        [0.8, [2, 0, 0]],
      ]),
    ],
  });
  const approach = animation({
    key: "approach",
    contract: stack_contract,
    duration: 0.8,
    loop: false,
    tracks: [
      translate("root", [
        [0, [0, 0, 0]],
        [0.8, [0, 0, 3]],
      ]),
    ],
  });
  const sprites = production({
    key: "sprites",
    elevation: 0,
    views: [
      { name: "front", azimuth: 0 },
      { name: "back", azimuth: 180 },
    ],
    pixelsPerUnit: 4,
    fps: 2.5,
    depthRange: [-4, 4],
    channels: ["color", "depth"],
  });
  const sprites_color = production({
    key: "sprites_color",
    elevation: 0,
    views: [{ name: "front", azimuth: 0 }],
    pixelsPerUnit: 4,
    fps: 2.5,
    depthRange: [-4, 4],
    channels: ["color"],
  });
  const narrow = production({
    key: "narrow",
    elevation: 0,
    views: [{ name: "front", azimuth: 0 }],
    pixelsPerUnit: 4,
    fps: 2.5,
    depthRange: [-1, 1],
    channels: ["color", "depth"],
  });
  const oblique = production({
    key: "oblique",
    elevation: 30,
    views: [{ name: "iso", azimuth: 45 }],
    pixelsPerUnit: 8,
    fps: 2.5,
    depthRange: [-4, 4],
    channels: ["color", "depth"],
  });
  const edge_out = production({
    key: "edge_out",
    elevation: 0,
    views: [{ name: "front", azimuth: 0 }],
    pixelsPerUnit: 4,
    fps: 2.5,
    depthRange: [-4, 2.99999],
    channels: ["color", "depth"],
  });
  const edge_on = production({
    key: "edge_on",
    elevation: 0,
    views: [{ name: "front", azimuth: 0 }],
    pixelsPerUnit: 4,
    fps: 2.5,
    depthRange: [-4, 3],
    channels: ["color", "depth"],
  });
  const collapsed = production({
    key: "collapsed",
    elevation: 0,
    views: [{ name: "front", azimuth: 0 }],
    pixelsPerUnit: 4,
    fps: 2.5,
    depthRange: [1, 1.00000001],
    channels: ["color", "depth"],
  });
  const occluded_far = production({
    key: "occluded_far",
    elevation: 0,
    views: [{ name: "front", azimuth: 0 }],
    pixelsPerUnit: 4,
    fps: 2.5,
    depthRange: [0.5, 3.5],
    channels: ["color", "depth"],
  });
  return [
    red,
    green,
    blue,
    yellow,
    magenta,
    slab,
    green_cell,
    blue_cell,
    yellow_cell,
    magenta_cell,
    stack_contract,
    stack_rig,
    stack_appearance,
    stack,
    drift,
    drift_once,
    approach,
    sprites,
    sprites_color,
    narrow,
    oblique,
    edge_out,
    edge_on,
    collapsed,
    occluded_far,
  ];
}
export const productionSeed = (): Bundle =>
  bundleOf("stack.ts", productionDefs());

/** Test-only profile for the unchanged worked example: two directions, low scale, 2.5 fps. */
export function exampleProfile() {
  const quick = production({
    key: "quick",
    elevation: 45,
    views: [
      { name: "front", azimuth: 0 },
      { name: "back", azimuth: 180 },
    ],
    pixelsPerUnit: 10,
    fps: 2.5,
    depthRange: [-3.2, 3.2],
    lightingSpace: "world",
    ambient: 1,
    channels: ["color", "depth"],
  });
  return quick;
}

/** The worked example plus the test-only profile. */
export const exampleWithProfile = (): Bundle =>
  mergeBundles([exampleBundle(), bundleOf("profiles.ts", [exampleProfile()])]);
