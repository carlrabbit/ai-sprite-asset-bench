// Visual profiles of the combined references: the common view, and the view delivered before
// M0028-A4 (32 px/m, 35 degrees) for comparison. No physical maps.

import { production } from "ai-sprite-asset-bench/author";
import { AZIMUTH, ELEVATION, LIGHTING, PIXELS_PER_METRE } from "./view";

const profile = (key: string, pixelsPerUnit: number, elevation: number) =>
  production({
    key,
    ...LIGHTING,
    pixelsPerUnit,
    elevation,
    views: [{ name: "front_right", azimuth: AZIMUTH }],
  });

export const common = profile("common", PIXELS_PER_METRE, ELEVATION);
export const previous = profile("previous", 32, 35);
