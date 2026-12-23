// Test-only sources on top of the reference productions: a level view in which near walls hide far
// ones, coincident surfaces of two components, a native IK case with identity and spatial output,
// and profiles that must be refused.

import { model, physicalAsset, production } from "ai-sprite-asset-bench/author";
import { openCupboardOrientedScene } from "../../../productions/m0019/cupboard";

export * from "../../../productions/spatial_reference/building";
export { openCupboardOrientedScene };

const flat = {
  pixelsPerUnit: 24,
  fps: 1,
  depthRange: [-10, 10] as [number, number],
  lightingSpace: "world" as const,
  ambient: 1,
  lights: [],
};

/** Level views of the yard: one side wall hides the other. */
export const level = production({
  key: "yard_level",
  elevation: 0,
  views: [{ name: "east", azimuth: 90 }],
  channels: ["color", "identity"],
  ...flat,
});

const block = (key: string, material: string, minX: number) => ({
  key,
  partition: "one",
  inline: {
    pieces: [
      {
        key: "a",
        minCm: [minX, 0, 0] as const,
        sizeCm: [100, 100, 50] as const,
        material,
      },
    ],
    ...(key === "red"
      ? {
          regions: [
            {
              id: "face",
              kind: "planar_region" as const,
              role: "exterior_surface",
              positionCm: [0, 0, 50] as const,
              sizeCm: [100, 100] as const,
              stepCm: 1 as const,
            },
          ],
          effects: [
            {
              region: "face",
              use: "detailing.pattern",
              parameters: {
                kind: "fill",
                rect_cm: [0, 0, 100, 50],
                color: "#00FF00",
              },
            },
          ],
        }
      : {}),
  },
});

/** Two components whose front faces coincide between x = 0.5 and 1. */
export const coincident = physicalAsset({
  key: "coincident",
  model: model({
    key: "m0024_coincident",
    partitions: [{ name: "one", priority: 0 }],
    children: [block("red", "#FF0000", 0), block("blue", "#0000FF", 50)],
  }),
});

export const front = production({
  key: "coincident_front",
  elevation: 0,
  views: [{ name: "front", azimuth: 0 }],
  channels: ["color", "identity"],
  ...flat,
});

/** For the cupboard interaction (native IK): carried regions must follow the solved hand. */
export const carried = production({
  key: "carried",
  elevation: 30,
  views: [{ name: "oblique", azimuth: 45 }],
  channels: ["color", "identity"],
  ...flat,
  spatial: {
    times: [0, 0.9, 1.337],
    maps: [
      {
        name: "actor",
        space: "ground",
        cellSize: 0.2,
        select: [{ instance: "actor", component: "" }],
      },
    ],
  },
});

export const unknownSelection = production({
  key: "unknown_selection",
  spatial: {
    maps: [
      {
        name: "m",
        space: "ground",
        cellSize: 0.5,
        select: [{ component: "cellar" }],
      },
    ],
  },
});

export const lateTime = production({
  key: "late_time",
  spatial: { times: [0, 7] },
});
