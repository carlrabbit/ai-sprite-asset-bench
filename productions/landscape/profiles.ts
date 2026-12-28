// The common consumer profile (32 px/m, elevation 35, azimuth 315, world light, depth
// [-16, 16] m) once per family, each with that family's physical ground maps (10 cm, metric
// X/Z union projections of components; no traversal or sight meaning).

import { production } from "ai-sprite-asset-bench/author";

const VISUAL = {
  elevation: 35,
  views: [{ name: "front_right", azimuth: 315 }],
  pixelsPerUnit: 32,
  fps: 10,
  depthRange: [-16, 16] as [number, number],
  lightingSpace: "world" as const,
  ambient: 0.5,
  lights: [
    {
      direction: [-0.35, 0.8, 0.5] as [number, number, number],
      intensity: 0.55,
    },
  ],
  channels: ["color", "depth"] as ("color" | "depth")[],
};

const profile = (key: string, maps: Record<string, readonly string[]>) =>
  production({
    key,
    ...VISUAL,
    spatial: {
      maps: Object.entries(maps).map(([name, components]) => ({
        name,
        space: "ground" as const,
        cellSize: 0.1,
        select: components.map((component) => ({ component })),
      })),
    },
  });

export const ground = profile("ground", { surface: ["ground"] });
export const cliff = profile("cliff", {
  rockface: ["rockface"],
  plateau: ["plateau"],
  apron: ["apron"],
});
export const path = profile("path", {
  rockface: ["rockface"],
  plateau: ["plateau"],
  apron: ["apron"],
  path: ["path"],
});
export const landform = profile("landform", { mass: ["body"] });
export const embankment = profile("embankment", {
  mass: ["body"],
  outcrop: ["outcrop"],
});
export const boulder = profile("boulder", { rock: ["rock"] });
export const ascent = profile("ascent", {
  treads: ["treads"],
  kerbs: ["kerbs"],
});
export const terrace = profile("terrace", { wall: ["wall"], fill: ["fill"] });
export const pad = profile("pad", { surface: ["surface"], edge: ["edge"] });
export const road = profile("road", {
  carriageway: ["carriageway"],
  verges: ["verges"],
});
export const walk = profile("walk", {
  paving: ["paving"],
  shoulders: ["shoulders"],
});
export const woody = profile("woody", {
  wood: ["wood"],
  canopy: ["foliage"],
});
export const tuft = profile("tuft", { foliage: ["foliage"] });
