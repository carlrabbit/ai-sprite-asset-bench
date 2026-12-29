// One visual profile per candidate of `lattice.ts`: the delivered profile with only pixels per
// metre and elevation changed. Disposable investigation profiles; no physical maps.

import { production } from "ai-sprite-asset-bench/author";
import { CANDIDATES } from "./lattice";

const profile = (key: string) => {
  const c = CANDIDATES.find((x) => x.key === key);
  if (!c) throw new Error(`no candidate ${key}`);
  return production({
    key,
    elevation: c.elevation,
    views: [{ name: "front_right", azimuth: 315 }],
    pixelsPerUnit: c.pixelsPerUnit,
    fps: 10,
    depthRange: [-16, 16],
    lightingSpace: "world",
    ambient: 0.5,
    lights: [{ direction: [-0.35, 0.8, 0.5], intensity: 0.55 }],
    channels: ["color", "depth"],
  });
};

export const base = profile("base");
export const h1 = profile("h1");
export const h05 = profile("h05");
export const hv05 = profile("hv05");
export const v10 = profile("v10");
export const tf50 = profile("tf50");
export const tf100 = profile("tf100");
export const base64 = profile("base64");
