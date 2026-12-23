// Furnished building reference: four walls sharing one render partition, a separate roof, an
// articulated front door, a table and authored regions. It exercises metric ground maps, projected
// sprite maps and regions, visible component identity and spatial times independent of the frames.
// Meters in the manifest; authoring is in centimeters. The front (door) faces +Z.

import {
  animation,
  composition,
  instance,
  jointRig,
  model,
  physicalAsset,
  production,
  rotate,
} from "ai-sprite-asset-bench/author";

type Cm = readonly [number, number, number];

/** A box from its two corners, in centimeters. */
const piece = (key: string, min: Cm, max: Cm, material: string) => ({
  key,
  minCm: min,
  sizeCm: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] as const,
  material,
});
const part = (
  key: string,
  partition: string,
  pieces: ReturnType<typeof piece>[],
) => ({ key, partition, inline: { pieces } });

const PLASTER = "#C9BCA4";
const TIMBER = "#8A6342";
const SLATE = "#59606B";

/** A table of 1 m x 0.8 m with a 0.75 m high top; it stands on y = 0. */
export const tableModel = model({
  key: "m0024_table",
  regions: [
    {
      id: "top",
      kind: "face",
      role: "tabletop_support",
      positionCm: [-50, 75, 40],
      frame: { up: "+y", front: "+z" },
      sizeCm: [100, 80],
      support: true,
    },
  ],
  pieces: [
    piece("board", [-50, 70, -40], [50, 75, 40], TIMBER),
    piece("leg_a", [-50, 0, -40], [-45, 70, -35], TIMBER),
    piece("leg_b", [45, 0, -40], [50, 70, -35], TIMBER),
    piece("leg_c", [-50, 0, 35], [-45, 70, 40], TIMBER),
    piece("leg_d", [45, 0, 35], [50, 70, 40], TIMBER),
  ],
});

/** 4 m x 3 m outside, 25 cm walls, a 1 m door opening centered in the front wall. */
export const houseModel = model({
  key: "m0024_house",
  partitions: [
    { name: "floor", priority: 0 },
    { name: "furniture", priority: 1 },
    { name: "walls", priority: 2 },
    { name: "door", priority: 3 },
    { name: "roof", priority: 4 },
  ],
  regions: [
    {
      id: "interior",
      kind: "box",
      role: "placement_volume",
      minCm: [-175, 0, -125],
      sizeCm: [350, 250, 250],
    },
    {
      id: "doorway",
      kind: "box",
      role: "door_opening",
      minCm: [-50, 0, 125],
      sizeCm: [100, 210, 25],
    },
    // reaches 1.5 m beyond every wall, roof and color crop
    {
      id: "porch",
      kind: "box",
      role: "access_volume",
      minCm: [-100, 0, 150],
      sizeCm: [200, 200, 150],
    },
    {
      id: "floor",
      kind: "face",
      role: "floor_support",
      positionCm: [-175, 0, 125],
      frame: { up: "+y", front: "+z" },
      sizeCm: [350, 250],
      support: true,
    },
    {
      id: "origin",
      kind: "frame",
      role: "registration_frame",
      positionCm: [0, 0, 0],
    },
  ],
  children: [
    part("floor", "floor", [
      piece("slab", [-175, -5, -125], [175, 0, 125], "#7C756A"),
    ]),
    part("north", "walls", [
      piece("wall", [-200, 0, -150], [200, 250, -125], PLASTER),
    ]),
    part("south", "walls", [
      piece("left", [-200, 0, 125], [-50, 250, 150], PLASTER),
      piece("right", [50, 0, 125], [200, 250, 150], PLASTER),
    ]),
    part("west", "walls", [
      piece("wall", [-200, 0, -125], [-175, 250, 125], PLASTER),
    ]),
    part("east", "walls", [
      piece("wall", [175, 0, -125], [200, 250, 125], PLASTER),
    ]),
    // above the opening; its own component so that movement maps need not include it
    part("lintel", "walls", [
      piece("beam", [-50, 210, 125], [50, 250, 150], PLASTER),
    ]),
    part("roof", "roof", [
      piece("deck", [-225, 250, -175], [225, 265, 175], SLATE),
    ]),
    {
      key: "door",
      partition: "door",
      inline: {
        pieces: [
          piece("leaf", [-50, 0, 140], [50, 210, 145], TIMBER),
          piece("knob", [32, 100, 145], [40, 108, 150], "#D9B94F"),
        ],
        regions: [
          // on the hinge axis: its origin stays put while its axes turn with the door
          {
            id: "hinge_axis",
            kind: "frame",
            role: "hinge_frame",
            positionCm: [-50, 100, 142],
          },
          // carried by the hinge bone through its component
          {
            id: "handle_zone",
            kind: "box",
            role: "access_volume",
            minCm: [20, 80, 150],
            sizeCm: [30, 50, 40],
          },
        ],
      },
    },
    {
      key: "table",
      use: tableModel,
      positionCm: [-100, 0, -60],
      partition: "furniture",
    },
  ],
});

export const houseRig = jointRig({
  key: "m0024_house_rig",
  joints: [
    ["root", null, [0, 0, 0]],
    ["hinge", "root", [-50, 0, 142]],
  ],
});

/** The house with its door on a hinge; `open_door` moves it without `--animation`. */
export const house = physicalAsset({
  key: "house",
  model: houseModel,
  rig: houseRig,
  bindings: { door: "hinge" },
});

/** The same structure as a static asset on one bone: spatial-only production needs no editor. */
export const shell = physicalAsset({ key: "shell", model: houseModel });

export const table = physicalAsset({ key: "table", model: tableModel });

/** Opens outward (toward +Z) at a constant 90 degrees per second. */
export const openDoor = animation({
  key: "open_door",
  contract: houseRig.contract,
  duration: 1,
  loop: false,
  tracks: [
    rotate("hinge", [
      [0, [0, 0, 0]],
      [1, [0, -90, 0]],
    ]),
  ],
  events: [{ time: 0.5, name: "door_half_open" }],
});

/** The house and two instances of one table asset: equal assets, distinct identities. */
export const yard = composition({
  key: "yard",
  duration: 1,
  instances: [
    instance("house", house, { play: { animation: openDoor, start: 0 } }),
    instance("stall_a", table, { position: [3, 0, 0] }),
    instance("stall_b", table, { position: [3, 0, 1.5], rotation: [0, 37, 0] }),
  ],
});

/** Off the 5 fps lattice on purpose. */
export const SPATIAL_TIMES = [0, 0.137, 0.55, 1];
export const CELL_METERS = 0.25;

const walls = ["north", "south", "west", "east"].map((component) => ({
  instance: "house",
  component,
}));
const inHouse = (component: string) => ({ instance: "house", component });

/** Named selections; `instance` is the composition's instance name. */
export const spatial = {
  times: SPATIAL_TIMES,
  maps: [
    {
      name: "movement",
      space: "ground" as const,
      cellSize: CELL_METERS,
      select: [...walls, inHouse("door"), inHouse("table")],
    },
    {
      name: "vision",
      space: "ground" as const,
      cellSize: CELL_METERS,
      select: [...walls, inHouse("door")],
    },
    {
      name: "footprint",
      space: "ground" as const,
      cellSize: CELL_METERS,
      select: [inHouse("")],
    },
    {
      name: "interior",
      space: "ground" as const,
      cellSize: CELL_METERS,
      select: [{ instance: "house", region: "interior" }],
    },
    {
      name: "walls_screen",
      space: "sprite" as const,
      select: walls,
    },
    {
      name: "porch_screen",
      space: "sprite" as const,
      select: [{ instance: "house", region: "porch" }],
    },
  ],
};

const sampling = {
  pixelsPerUnit: 48,
  fps: 5,
  depthRange: [-10, 10] as [number, number],
  lightingSpace: "world" as const,
  ambient: 0.7,
  lights: [
    {
      direction: [0.4, 0.8, 0.5] as [number, number, number],
      intensity: 0.3,
    },
  ],
  channels: ["color" as const, "depth" as const, "identity" as const],
  orientations: [
    { name: "front", rotation: [0, 0, 0] as [number, number, number] },
    { name: "turned", rotation: [0, 37, 0] as [number, number, number] },
  ],
  spatial,
};

/** For the composition `yard`. */
export const oblique = production({
  key: "yard_oblique",
  elevation: 35,
  views: [
    { name: "south", azimuth: 0 },
    { name: "corner", azimuth: 45 },
  ],
  ...sampling,
});

export const overhead = production({
  key: "yard_overhead",
  elevation: 90,
  views: [{ name: "top", azimuth: 0 }],
  ...sampling,
});

/** Physical facts only, for the static asset `shell` (or `table`-less assets of it). */
export const survey = production({
  key: "shell_survey",
  orientations: sampling.orientations,
  spatial: {
    maps: [
      {
        name: "footprint",
        space: "ground",
        cellSize: CELL_METERS,
        select: [{ component: "" }],
      },
      {
        name: "walls",
        space: "ground",
        cellSize: CELL_METERS,
        select: ["north", "south", "west", "east"].map((component) => ({
          component,
        })),
      },
      {
        name: "porch",
        space: "ground",
        cellSize: CELL_METERS,
        select: [{ region: "porch" }],
      },
    ],
  },
});
