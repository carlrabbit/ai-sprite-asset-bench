// The common consumer view of the landscape collection, shared by the production profiles and the
// tools that compose and check the packages. Data only.
//
// hv05 (M0028-A4): 50 cm placement steps along X, Y and Z land on whole pixels, as (+11,-7),
// (0,-12) and (+11,+7). Established with `bun run asset -- projection` (docs/PROJECTION.md). Keep
// the expressions: rounded numbers are no longer lattice compatible.

export const PIXELS_PER_METRE = 22 * Math.SQRT2;
export const ELEVATION = (Math.asin(7 / 11) * 180) / Math.PI;
export const AZIMUTH = 315;
/** Placement interval, metres, on which independently produced modules join reliably. */
export const LATTICE_METRES = 0.5;

/** Everything of the visual profile except the camera scale and elevation. */
export const LIGHTING = {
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
