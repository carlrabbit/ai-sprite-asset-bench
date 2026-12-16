import { type ProductionDef, production } from "ai-sprite-asset-bench/author";

export const exterior = production({
  key: "exterior_oblique",
  elevation: 35,
  views: [{ name: "front_oblique", azimuth: 35 }],
  pixelsPerUnit: 64,
  fps: 1,
  depthRange: [-30, 30],
  channels: ["color"],
  lightingSpace: "world",
  ambient: 0.6,
  lights: [{ direction: [0.55, 0.75, 0.45], intensity: 0.5 }],
});

export const interior = production({
  key: "interior_overhead",
  elevation: 80,
  views: [{ name: "overhead", azimuth: 0 }],
  pixelsPerUnit: 64,
  fps: 1,
  depthRange: [-30, 30],
  channels: ["color"],
  lightingSpace: "world",
  ambient: 0.72,
  lights: [{ direction: [0.55, 0.75, 0.45], intensity: 0.42 }],
});

const detailLighting: Pick<
  ProductionDef,
  "fps" | "depthRange" | "channels" | "lightingSpace" | "ambient" | "lights"
> = {
  fps: 1,
  depthRange: [-6, 6],
  channels: ["color"],
  lightingSpace: "world",
  ambient: 0.74,
  lights: [{ direction: [0.55, 0.75, 0.45], intensity: 0.38 }],
};

export const fixtures = production({
  ...detailLighting,
  key: "fixture_detail",
  elevation: 19,
  pixelsPerUnit: 160,
  views: [
    { name: "face", azimuth: 24 },
    { name: "reverse", azimuth: 196 },
  ],
});

export const produce = production({
  ...detailLighting,
  key: "produce_detail",
  elevation: 42,
  pixelsPerUnit: 176,
  views: [{ name: "face", azimuth: 22 }],
});

export const packages = production({
  ...detailLighting,
  key: "package_detail",
  elevation: 22,
  pixelsPerUnit: 512,
  views: [{ name: "face", azimuth: 12 }],
});
export const interiorOblique = production({
  key: "interior_oblique",
  elevation: 59,
  views: [
    { name: "rear_oblique", azimuth: 216 },
    { name: "east_oblique", azimuth: 55 },
  ],
  pixelsPerUnit: 64,
  fps: 1,
  depthRange: [-30, 30],
  channels: ["color"],
  lightingSpace: "world",
  ambient: 0.72,
  lights: [{ direction: [0.55, 0.75, 0.45], intensity: 0.42 }],
});
