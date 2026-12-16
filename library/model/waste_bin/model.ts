import {
  model,
  type PieceInput,
  type RegionInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const b = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });

/** Street waste bin, 45x45x80 cm: lidded housing with a recessed opening and a printed front panel. */
export const wasteBin = model({
  key: "waste_bin",
  pieces: [
    b("plinth", [4, 0, 4], [37, 5, 37], "#303B3B"),
    b("base", [0, 5, 0], [45, 5, 45], "#23594B"),
    b("back", [0, 10, 0], [45, 58, 4], "#23594B"),
    b("left", [0, 10, 4], [4, 58, 41], "#23594B"),
    b("right", [41, 10, 4], [4, 58, 41], "#23594B"),
    b("front_lower", [4, 10, 41], [37, 41, 4], "#23594B"),
    b("opening_back", [4, 51, 30], [37, 17, 4], "#303B3B"),
    b("lid", [0, 68, 0], [45, 5, 45], "#303B3B"),
    b("lid_top", [3, 73, 3], [39, 4, 39], "#A6B1B0"),
  ],
  regions: [
    {
      id: "front",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [4, 10, 45],
      sizeCm: [37, 41],
      stepCm: 1,
    } as RegionInput,
  ],
  effects: [
    {
      region: "front",
      use: "detailing.text",
      parameters: {
        text: "BIN",
        origin_cm: [10, 22],
        scale: 1,
        color: "#E8DFC8",
      },
    },
  ],
});
