import {
  defineModel,
  geometry,
  slices,
  slot,
  string,
} from "ai-sprite-asset-bench/author";

/** Stepped bottle outline: rounded body, narrowing shoulder, 4x4 neck, cap. One 1 cm cell per voxel. */
const bottleShape = geometry({
  key: "bottle_shape",
  size: [8, 26, 8],
  cellCm: 1,
  palette: { B: slot("body"), C: slot("cap") },
  operations: [
    slices(
      "y",
      [0, 16],
      [
        "..BBBB..",
        ".BBBBBB.",
        "BBBBBBBB",
        "BBBBBBBB",
        "BBBBBBBB",
        "BBBBBBBB",
        ".BBBBBB.",
        "..BBBB..",
      ].join("\n"),
    ),
    slices(
      "y",
      [17, 19],
      [
        "........",
        "..BBBB..",
        ".BBBBBB.",
        ".BBBBBB.",
        ".BBBBBB.",
        ".BBBBBB.",
        "..BBBB..",
        "........",
      ].join("\n"),
    ),
    slices(
      "y",
      [20, 23],
      [
        "........",
        "........",
        "..BBBB..",
        "..BBBB..",
        "..BBBB..",
        "..BBBB..",
        "........",
        "........",
      ].join("\n"),
    ),
    slices(
      "y",
      [24, 25],
      [
        "........",
        ".CCCCC..",
        ".CCCCC..",
        ".CCCCC..",
        ".CCCCC..",
        ".CCCCC..",
        "........",
        "........",
      ].join("\n"),
    ),
  ],
});

/** Shouldered bottle with a printed label on the front and back. Label colour is appearance only. */
export const bottle = defineModel(
  {
    body: string({
      default: "#536A49",
      description: "Glass or plastic body colour.",
    }),
    cap_color: string({ default: "#DCD2B8", description: "Cap colour." }),
    label: string({ default: "#E9DAB5", description: "Label paper." }),
    accent: string({ default: "#A84633", description: "Label stripe colour." }),
  },
  (p) => ({
    materials: { body: p.body, cap: p.cap_color },
    geometry: [bottleShape],
    regions: [
      {
        id: "front_label",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [2, 3, 8],
        sizeCm: [4, 12],
        stepCm: 1,
      },
      {
        id: "back_label",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [6, 3, 0],
        quarterTurns: [0, 2, 0],
        sizeCm: [4, 12],
        stepCm: 1,
      },
    ],
    effects: [
      {
        region: "front_label",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [0, 0, 4, 12], color: p.label },
      },
      {
        region: "front_label",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [0, 2, 4, 5], color: p.accent },
      },
      {
        region: "back_label",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [0, 0, 4, 12], color: p.label },
      },
      {
        region: "back_label",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "v",
          width_cm: 1,
          period_cm: 2,
          rect_cm: [0, 2, 4, 10],
          color: "#786F5C",
        },
      },
    ],
  }),
);
