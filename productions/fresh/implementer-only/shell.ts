// Walls with real openings. Each wall is authored in its own frame (x along the wall, y up,
// +z outward) and turned into place by the store assembly.
import {
  bool,
  defineModel,
  type EffectInput,
  integer,
  list,
  seed,
} from "ai-sprite-asset-bench/author";
import { wall } from "ai-sprite-asset-bench/author/operations";
import { faceRegion, paint } from "../../../library/model/shared/faces";
import { CLEAR, PALETTE, WALL } from "./site";

/** Exterior wall: green wainscot and weathered plaster outside, painted lining inside. */
export const exteriorWall = defineModel(
  {
    width_cm: integer({ required: true, min: 1 }),
    openings: list(),
    corners: bool({
      default: false,
      description: "Ends are visible building corners.",
    }),
    grain: seed({ default: 1 }),
  },
  (p) => {
    const W = p.width_cm;
    // region heights are whole 10 cm cells; the wall itself ends at CLEAR
    const H = Math.ceil(CLEAR / 10) * 10;
    const outer = (id: string): EffectInput[] => [
      {
        region: id,
        use: "detailing.variation",
        parameters: { seed: p.grain, amplitude: 6, feature_cm: [30, 10] },
      },
      paint(id, PALETTE.green, [0, 0, id === "front" ? W : WALL, 80]),
      paint(id, "#1F4B34", [0, 0, id === "front" ? W : WALL, 10]),
      paint(id, PALETTE.cream, [0, 80, id === "front" ? W : WALL, 90]),
    ];
    return {
      built: wall({
        width_cm: W,
        height_cm: CLEAR,
        thickness_cm: WALL,
        material: PALETTE.plaster,
        openings: p.openings,
      }),
      regions: [
        faceRegion(
          "front",
          "front",
          [0, 0, 0],
          [W, H, WALL],
          10,
          "exterior_surface",
        ),
        faceRegion(
          "lining",
          "back",
          [0, 0, 0],
          [W, H, WALL],
          10,
          "interior_surface",
        ),
        ...(p.corners
          ? [
              faceRegion(
                "left",
                "left",
                [0, 0, 0],
                [W, H, WALL],
                10,
                "exterior_surface",
              ),
              faceRegion(
                "right",
                "right",
                [0, 0, 0],
                [W, H, WALL],
                10,
                "exterior_surface",
              ),
            ]
          : []),
      ],
      effects: [
        ...outer("front"),
        ...(p.corners ? [...outer("left"), ...outer("right")] : []),
        paint("lining", PALETTE.interior),
        paint("lining", "#B8AE98", [0, 0, W, 10]),
        paint("lining", PALETTE.green, [0, 210, W, 220]),
      ],
    };
  },
);

/** Interior partition, painted on both faces; z = 0 and z = 10 are the two faces. */
export const partitionWall = defineModel(
  { width_cm: integer({ required: true, min: 1 }), openings: list() },
  (p) => {
    const W = p.width_cm;
    const H = Math.ceil(CLEAR / 10) * 10;
    return {
      built: wall({
        width_cm: W,
        height_cm: CLEAR,
        thickness_cm: 10,
        material: PALETTE.interior,
        openings: p.openings,
      }),
      regions: [
        faceRegion(
          "front",
          "front",
          [0, 0, 0],
          [W, H, 10],
          10,
          "interior_surface",
        ),
        faceRegion(
          "rear",
          "back",
          [0, 0, 0],
          [W, H, 10],
          10,
          "interior_surface",
        ),
      ],
      effects: ["front", "rear"].flatMap((r) => [
        paint(r, "#B8AE98", [0, 0, W, 10]),
        paint(r, PALETTE.green, [0, 210, W, 220]),
      ]),
    };
  },
);
