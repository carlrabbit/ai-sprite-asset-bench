// Profiles kept apart from the assets, selected with `--profile-source`.

import { production } from "ai-sprite-asset-bench/author";

/** Facts only: published without an editor for a static target. */
export const roster = production({
  key: "roster",
  spatial: {
    maps: [
      {
        name: "footprint",
        space: "ground",
        cellSize: 0.5,
        select: [{ component: "" }],
      },
    ],
  },
});

/** A second visual profile: same lattice as `layered`, another camera. */
export const layered_front = production({
  key: "layered_front",
  elevation: 10,
  views: [{ name: "front", azimuth: 0 }],
  pixelsPerUnit: 80,
  fps: 4,
  depthRange: [-4, 4],
  lightingSpace: "world",
  ambient: 0.7,
  channels: ["color", "depth"],
});
