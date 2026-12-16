// Supplementary inspection profiles only. The publication profile is fresh.ts#fresh_game and is never changed here.
import { production } from "ai-sprite-asset-bench/author";

const lighting = {
  ambient: 0.6,
  lightingSpace: "world" as const,
  lights: [
    {
      direction: [0.55, 0.75, 0.45] as [number, number, number],
      intensity: 0.5,
    },
  ],
};

export const frontOblique = production({
  key: "front_oblique",
  elevation: 35,
  views: [{ name: "front_oblique", azimuth: 40 }],
  pixelsPerUnit: 64,
  fps: 1,
  depthRange: [-30, 30],
  channels: ["color"],
  ...lighting,
});

export const overhead = production({
  key: "overhead",
  elevation: 80,
  views: [{ name: "overhead", azimuth: 0 }],
  pixelsPerUnit: 32,
  fps: 1,
  depthRange: [-30, 30],
  channels: ["color"],
  ...lighting,
});

export const fixtureDetail = production({
  key: "fixture_detail",
  elevation: 30,
  views: [
    { name: "front", azimuth: 0 },
    { name: "back", azimuth: 180 },
  ],
  pixelsPerUnit: 128,
  fps: 1,
  depthRange: [-30, 30],
  channels: ["color"],
  ...lighting,
});

export const productDetail = production({
  key: "product_detail",
  elevation: 25,
  views: [{ name: "front", azimuth: 0 }],
  pixelsPerUnit: 512,
  fps: 1,
  depthRange: [-30, 30],
  channels: ["color"],
  ...lighting,
});

// A2 review views: rear and side facades of the full store, the checkout working strip and the condenser fan.

export const rearOblique = production({
  key: "rear_oblique",
  elevation: 35,
  views: [{ name: "rear_oblique", azimuth: 220 }],
  pixelsPerUnit: 64,
  fps: 1,
  depthRange: [-30, 30],
  channels: ["color"],
  ...lighting,
});

export const facades = production({
  key: "facades",
  elevation: 8,
  views: [
    { name: "west", azimuth: 270 },
    { name: "east", azimuth: 90 },
  ],
  pixelsPerUnit: 40,
  fps: 1,
  depthRange: [-30, 30],
  channels: ["color"],
  ...lighting,
});

export const checkoutDetailView = production({
  key: "checkout_detail_view",
  elevation: 40,
  views: [
    { name: "customer", azimuth: 270 },
    { name: "cashier", azimuth: 90 },
  ],
  pixelsPerUnit: 128,
  fps: 1,
  depthRange: [-30, 30],
  channels: ["color"],
  ...lighting,
});

export const condenserDetailView = production({
  key: "condenser_detail_view",
  elevation: 50,
  views: [{ name: "top", azimuth: 0 }],
  pixelsPerUnit: 128,
  fps: 1,
  depthRange: [-30, 30],
  channels: ["color"],
  ...lighting,
});

/** Merchandise row framed whole: the same row at a lower density so no product is cut by the image edge. */
export const productRowView = production({
  key: "product_row_view",
  elevation: 25,
  views: [{ name: "front", azimuth: 0 }],
  pixelsPerUnit: 384,
  fps: 1,
  depthRange: [-30, 30],
  channels: ["color"],
  ...lighting,
});
