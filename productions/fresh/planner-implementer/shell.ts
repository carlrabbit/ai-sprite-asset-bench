import { model, type PieceInput } from "ai-sprite-asset-bench/author";
import { wall } from "ai-sprite-asset-bench/author/operations";

const frontUpper = model({
  key: "fresh_front_upper_masonry",
  built: wall({
    width_cm: 1000,
    height_cm: 270,
    thickness_cm: 20,
    cell_cm: 10,
    material: "#D9CDB4",
    openings: [
      { id: "display_west", min_cm: [90, 30], size_cm: [240, 150] },
      { id: "display_east", min_cm: [390, 30], size_cm: [240, 150] },
      { id: "entry", min_cm: [760, 0], size_cm: [160, 180] },
    ],
  }),
  effects: [
    {
      region: "front_surface",
      use: "detailing.pattern",
      parameters: {
        kind: "brick",
        brick_cm: [30, 15],
        mortar_cm: 1,
        colors: ["#D9CDB4", "#F0E7D5"],
      },
    },
    {
      region: "front_surface",
      use: "detailing.variation",
      parameters: { seed: 614, amplitude: 5, feature_cm: [30, 15] },
    },
  ],
  intent: { purpose: "cream running-bond storefront masonry above the plinth" },
});

const frontPlinth = model({
  key: "fresh_front_terracotta_plinth",
  built: wall({
    width_cm: 1000,
    height_cm: 50,
    thickness_cm: 20,
    cell_cm: 10,
    material: "#A56B53",
    openings: [{ id: "entry", min_cm: [760, 0], size_cm: [160, 50] }],
  }),
  effects: [
    {
      region: "front_surface",
      use: "detailing.pattern",
      parameters: {
        kind: "brick",
        brick_cm: [60, 25],
        mortar_cm: 1,
        colors: ["#A56B53", "#744A3D"],
      },
    },
  ],
});

const rearUpper = model({
  key: "fresh_rear_upper_masonry",
  built: wall({
    width_cm: 1000,
    height_cm: 270,
    thickness_cm: 20,
    cell_cm: 10,
    material: "#D9CDB4",
    openings: [{ id: "delivery", min_cm: [80, 0], size_cm: [160, 180] }],
  }),
  effects: [
    {
      region: "front_surface",
      use: "detailing.pattern",
      parameters: {
        kind: "brick",
        brick_cm: [30, 15],
        mortar_cm: 1,
        colors: ["#D9CDB4", "#F0E7D5"],
      },
    },
    {
      region: "front_surface",
      use: "detailing.variation",
      parameters: { seed: 615, amplitude: 4, feature_cm: [30, 15] },
    },
  ],
});

const rearPlinth = model({
  key: "fresh_rear_terracotta_plinth",
  built: wall({
    width_cm: 1000,
    height_cm: 50,
    thickness_cm: 20,
    cell_cm: 10,
    material: "#A56B53",
    openings: [{ id: "delivery", min_cm: [80, 0], size_cm: [160, 50] }],
  }),
  effects: [
    {
      region: "front_surface",
      use: "detailing.pattern",
      parameters: {
        kind: "brick",
        brick_cm: [60, 25],
        mortar_cm: 1,
        colors: ["#A56B53", "#744A3D"],
      },
    },
  ],
});

const sideUpper = model({
  key: "fresh_side_upper_masonry",
  built: wall({
    width_cm: 800,
    height_cm: 270,
    thickness_cm: 20,
    cell_cm: 10,
    material: "#D9CDB4",
  }),
  effects: [
    {
      region: "front_surface",
      use: "detailing.pattern",
      parameters: {
        kind: "brick",
        brick_cm: [30, 15],
        mortar_cm: 1,
        colors: ["#D9CDB4", "#F0E7D5"],
      },
    },
    {
      region: "front_surface",
      use: "detailing.variation",
      parameters: { seed: 616, amplitude: 4, feature_cm: [30, 15] },
    },
  ],
});

const sidePlinth = model({
  key: "fresh_side_terracotta_plinth",
  built: wall({
    width_cm: 800,
    height_cm: 50,
    thickness_cm: 20,
    cell_cm: 10,
    material: "#A56B53",
  }),
  effects: [
    {
      region: "front_surface",
      use: "detailing.pattern",
      parameters: {
        kind: "brick",
        brick_cm: [60, 25],
        mortar_cm: 1,
        colors: ["#A56B53", "#744A3D"],
      },
    },
  ],
});

const interiorWall = model({
  key: "fresh_stockroom_divider",
  built: wall({
    width_cm: 1000,
    height_cm: 320,
    thickness_cm: 20,
    cell_cm: 10,
    material: "#D4CBB7",
    openings: [{ id: "staff_passage", min_cm: [760, 0], size_cm: [160, 230] }],
  }),
  effects: [
    {
      region: "front_surface",
      use: "detailing.variation",
      parameters: { seed: 617, amplitude: 3, feature_cm: [40, 30] },
    },
  ],
  intent: {
    purpose: "full-height stockroom divider with traversable staff opening",
  },
});

const slidingDoor80 = model({
  key: "fresh_sliding_door_80",
  pieces: [
    { key: "leaf", sizeCm: [80, 220, 6], material: "#245440" },
    {
      key: "inset_panel",
      minCm: [7, 18, 6],
      sizeCm: [66, 184, 1],
      material: "#35654D",
    },
    {
      key: "panel_inset",
      minCm: [13, 26, 7],
      sizeCm: [54, 168, 1],
      material: "#285842",
    },
    {
      key: "rail_bottom",
      minCm: [3, 5, 7],
      sizeCm: [74, 4, 2],
      material: "#D3C7A9",
    },
    {
      key: "rail_top",
      minCm: [3, 211, 7],
      sizeCm: [74, 4, 2],
      material: "#D3C7A9",
    },
    {
      key: "handle_backplate",
      minCm: [67, 94, 7],
      sizeCm: [3, 18, 2],
      material: "#B9BDB2",
    },
    {
      key: "handle",
      minCm: [65, 98, 9],
      sizeCm: [2, 10, 3],
      material: "#B9BDB2",
    },
  ],
  intent: {
    purpose:
      "full-height retail slider leaf with framed inset panel and handle",
  },
});

const signboard = model({
  key: "fresh_signboard",
  pieces: [
    { key: "board", sizeCm: [420, 70, 18], material: "#234B38" },
    {
      key: "frame_top",
      minCm: [0, 66, 18],
      sizeCm: [420, 4, 3],
      material: "#34463F",
    },
    {
      key: "frame_bottom",
      minCm: [0, 0, 18],
      sizeCm: [420, 4, 3],
      material: "#34463F",
    },
    {
      key: "frame_left",
      minCm: [0, 4, 18],
      sizeCm: [4, 62, 3],
      material: "#34463F",
    },
    {
      key: "frame_right",
      minCm: [416, 4, 18],
      sizeCm: [4, 62, 3],
      material: "#34463F",
    },
    {
      key: "leaf_a",
      minCm: [27, 24, 18],
      sizeCm: [33, 6, 3],
      material: "#A7B96D",
    },
    {
      key: "leaf_b",
      minCm: [34, 30, 18],
      sizeCm: [31, 7, 3],
      material: "#78995A",
    },
    {
      key: "leaf_c",
      minCm: [43, 37, 18],
      sizeCm: [25, 7, 3],
      material: "#A7B96D",
    },
    {
      key: "leaf_d",
      minCm: [50, 44, 18],
      sizeCm: [17, 6, 3],
      material: "#78995A",
    },
    {
      key: "leaf_stem",
      minCm: [43, 15, 18],
      sizeCm: [4, 23, 3],
      material: "#D0BC77",
    },
  ],
  regions: [
    {
      id: "face",
      kind: "planar_region",
      role: "signage_surface",
      positionCm: [0, 0, 18],
      sizeCm: [420, 70],
      stepCm: 1,
    },
  ],
  effects: [
    {
      region: "face",
      use: "detailing.text",
      parameters: {
        text: "FRESH",
        origin_cm: [120, 7],
        scale: 8,
        color: "#F4EBDD",
      },
    },
  ],
  intent: {
    purpose:
      "framed forest-green FRESH fascia with large cream letters and leaf emblem",
  },
});

export const shell = model({
  key: "fresh_shell",
  pieces: [
    // Continuous plinth cap, upper edge trim and intentional window/door surrounds.
    {
      key: "front_plinth_cap_w",
      minCm: [0, 50, 799],
      sizeCm: [760, 4, 4],
      material: "#34463F",
    },
    {
      key: "front_plinth_cap_e",
      minCm: [920, 50, 799],
      sizeCm: [80, 4, 4],
      material: "#34463F",
    },
    {
      key: "rear_plinth_cap_w",
      minCm: [0, 50, -3],
      sizeCm: [760, 4, 4],
      material: "#34463F",
    },
    {
      key: "rear_plinth_cap_e",
      minCm: [920, 50, -3],
      sizeCm: [80, 4, 4],
      material: "#34463F",
    },
    {
      key: "west_plinth_cap",
      minCm: [-3, 50, 0],
      sizeCm: [4, 4, 800],
      material: "#34463F",
    },
    {
      key: "east_plinth_cap",
      minCm: [999, 50, 0],
      sizeCm: [4, 4, 800],
      material: "#34463F",
    },
    {
      key: "front_head_trim",
      minCm: [0, 319, 799],
      sizeCm: [1000, 6, 4],
      material: "#34463F",
    },
    {
      key: "rear_head_trim",
      minCm: [0, 319, -3],
      sizeCm: [1000, 6, 4],
      material: "#34463F",
    },
    {
      key: "front_head_cap",
      minCm: [0, 320, 780],
      sizeCm: [1000, 5, 20],
      material: "#D9CDB4",
      cellCm: 1,
    },
    {
      key: "rear_head_cap",
      minCm: [0, 320, 0],
      sizeCm: [1000, 5, 20],
      material: "#D9CDB4",
      cellCm: 1,
    },
    {
      key: "west_head_cap",
      minCm: [0, 320, 0],
      sizeCm: [20, 5, 800],
      material: "#D9CDB4",
      cellCm: 1,
    },
    {
      key: "east_head_cap",
      minCm: [980, 320, 0],
      sizeCm: [20, 5, 800],
      material: "#D9CDB4",
      cellCm: 1,
    },
    {
      key: "divider_head_cap",
      minCm: [0, 320, 200],
      sizeCm: [1000, 5, 20],
      material: "#D4CBB7",
      cellCm: 1,
    },
    {
      key: "west_corner_trim",
      minCm: [-2, 54, 0],
      sizeCm: [4, 265, 800],
      material: "#34463F",
    },
    {
      key: "east_corner_trim",
      minCm: [998, 54, 0],
      sizeCm: [4, 265, 800],
      material: "#34463F",
    },

    ...[90, 390].flatMap((x, i) => [
      {
        key: `window_${i}_trim_left`,
        minCm: [x - 10, 70, 800],
        sizeCm: [10, 170, 5],
        material: "#245440",
      },
      {
        key: `window_${i}_trim_right`,
        minCm: [x + 240, 70, 800],
        sizeCm: [10, 170, 5],
        material: "#245440",
      },
      {
        key: `window_${i}_trim_sill`,
        minCm: [x, 70, 800],
        sizeCm: [240, 10, 5],
        material: "#245440",
      },
      {
        key: `window_${i}_trim_head`,
        minCm: [x, 230, 800],
        sizeCm: [240, 10, 5],
        material: "#245440",
      },
      {
        key: `window_${i}_mullion_v`,
        minCm: [x + 118, 85, 799],
        sizeCm: [4, 140, 2],
        material: "#34463F",
      },
      {
        key: `window_${i}_mullion_h`,
        minCm: [x + 5, 153, 799],
        sizeCm: [230, 4, 2],
        material: "#34463F",
      },
    ]),
    {
      key: "entry_jamb_w",
      minCm: [750, 0, 799],
      sizeCm: [10, 230, 5],
      material: "#E9DFC5",
    },
    {
      key: "entry_jamb_e",
      minCm: [920, 0, 799],
      sizeCm: [10, 230, 5],
      material: "#E9DFC5",
    },
    {
      key: "entry_head",
      minCm: [760, 230, 799],
      sizeCm: [160, 10, 5],
      material: "#E9DFC5",
    },
    {
      key: "front_slider_track",
      minCm: [680, 230, 800],
      sizeCm: [320, 8, 8],
      material: "#34463F",
    },
    {
      key: "front_track_cover",
      minCm: [680, 238, 800],
      sizeCm: [320, 4, 10],
      material: "#B9BDB2",
    },
    {
      key: "front_trolley_w",
      minCm: [715, 222, 802],
      sizeCm: [16, 8, 8],
      material: "#B9BDB2",
    },
    {
      key: "front_trolley_e",
      minCm: [955, 222, 802],
      sizeCm: [16, 8, 8],
      material: "#B9BDB2",
    },

    {
      key: "rear_slider_track",
      minCm: [680, 226, -6],
      sizeCm: [320, 6, 6],
      material: "#34463F",
    },
    {
      key: "divider_slider_track",
      minCm: [680, 226, 220],
      sizeCm: [320, 6, 6],
      material: "#34463F",
    },

    // Green retractable canopy with an actual front valance and paired side returns.
    {
      key: "canopy_top",
      minCm: [70, 245, 795],
      sizeCm: [680, 10, 100],
      material: "#2E654B",
    },
    {
      key: "canopy_valance",
      minCm: [70, 220, 887],
      sizeCm: [680, 25, 8],
      material: "#2E654B",
    },
    {
      key: "canopy_return_w",
      minCm: [70, 220, 795],
      sizeCm: [8, 25, 100],
      material: "#2E654B",
    },
    {
      key: "canopy_return_e",
      minCm: [742, 220, 795],
      sizeCm: [8, 25, 100],
      material: "#2E654B",
    },
    {
      key: "canopy_support_w",
      minCm: [103, 205, 798],
      sizeCm: [8, 28, 12],
      material: "#34463F",
    },
    {
      key: "canopy_support_e",
      minCm: [709, 205, 798],
      sizeCm: [8, 28, 12],
      material: "#34463F",
    },
    {
      key: "canopy_brace_w",
      minCm: [103, 205, 798],
      sizeCm: [24, 5, 45],
      material: "#34463F",
    },
    {
      key: "canopy_brace_e",
      minCm: [693, 205, 798],
      sizeCm: [24, 5, 45],
      material: "#34463F",
    },

    // A real downpipe continues into a visible shoe and outlet at the paving.
    {
      key: "downpipe_upper",
      minCm: [-8, 60, 730],
      sizeCm: [7, 277, 7],
      material: "#34463F",
    },
    {
      key: "downpipe_lower",
      minCm: [-8, 8, 730],
      sizeCm: [7, 52, 7],
      material: "#34463F",
    },
    {
      key: "downpipe_elbow",
      minCm: [-8, 8, 730],
      sizeCm: [18, 7, 7],
      material: "#34463F",
    },
    {
      key: "downpipe_outlet",
      minCm: [-8, 0, 730],
      sizeCm: [18, 8, 7],
      material: "#34463F",
    },

    // Glazed-look entry light in an opaque/cutout compatible fixture.
    {
      key: "door_light_backplate",
      minCm: [958, 240, 799],
      sizeCm: [24, 22, 4],
      material: "#34463F",
    },
    {
      key: "door_light_case",
      minCm: [961, 243, 803],
      sizeCm: [18, 16, 5],
      material: "#B9BDB2",
    },
    {
      key: "door_light_face",
      minCm: [964, 246, 808],
      sizeCm: [12, 10, 2],
      material: "#E9DFC5",
    },
  ] as PieceInput[],
  children: [
    { key: "front_plinth", use: frontPlinth, positionCm: [0, 0, 780] },
    { key: "front_upper", use: frontUpper, positionCm: [0, 50, 780] },
    {
      key: "front_window_w",
      use: "model.window.frame",
      parameters: {
        width_cm: 240,
        height_cm: 150,
        frame_cm: 5,
        depth_cm: 20,
        material: "material.dark_wood",
      },
      positionCm: [90, 80, 780],
    },
    {
      key: "front_window_e",
      use: "model.window.frame",
      parameters: {
        width_cm: 240,
        height_cm: 150,
        frame_cm: 5,
        depth_cm: 20,
        material: "material.dark_wood",
      },
      positionCm: [390, 80, 780],
    },
    {
      key: "rear_plinth",
      use: rearPlinth,
      positionCm: [1000, 0, 20],
      orientation: { up: "+y", front: "-z" },
    },
    {
      key: "rear_upper",
      use: rearUpper,
      positionCm: [1000, 50, 20],
      orientation: { up: "+y", front: "-z" },
    },
    {
      key: "west_side_plinth",
      use: sidePlinth,
      positionCm: [20, 0, 0],
      orientation: { up: "+y", front: "-x" },
    },
    {
      key: "west_side_upper",
      use: sideUpper,
      positionCm: [20, 50, 0],
      orientation: { up: "+y", front: "-x" },
    },
    {
      key: "east_side_plinth",
      use: sidePlinth,
      positionCm: [980, 0, 800],
      orientation: { up: "+y", front: "+x" },
    },
    {
      key: "east_side_upper",
      use: sideUpper,
      positionCm: [980, 50, 800],
      orientation: { up: "+y", front: "+x" },
    },
    { key: "divider", use: interiorWall, positionCm: [0, 0, 200] },
    {
      key: "front_door_leaf_left",
      use: slidingDoor80,
      positionCm: [680, 0, 800],
    },
    {
      key: "front_door_leaf_right",
      use: slidingDoor80,
      positionCm: [920, 0, 800],
    },
    {
      key: "rear_door_leaf_left",
      use: slidingDoor80,
      positionCm: [680, 0, -6],
    },
    {
      key: "rear_door_leaf_right",
      use: slidingDoor80,
      positionCm: [920, 0, -6],
    },
    {
      key: "divider_door_leaf_left",
      use: slidingDoor80,
      positionCm: [680, 0, 220],
    },
    {
      key: "divider_door_leaf_right",
      use: slidingDoor80,
      positionCm: [920, 0, 220],
    },
    { key: "sign", use: signboard, positionCm: [290, 255, 800] },
  ],
  regions: [
    {
      id: "entry_opening",
      kind: "box",
      role: "opening_volume",
      positionCm: [760, 0, 780],
      sizeCm: [160, 230, 20],
    },
    {
      id: "delivery_opening",
      kind: "box",
      role: "opening_volume",
      positionCm: [760, 0, 0],
      sizeCm: [160, 230, 20],
    },
    {
      id: "staff_passage",
      kind: "box",
      role: "opening_volume",
      positionCm: [760, 0, 200],
      sizeCm: [160, 230, 20],
    },
    {
      id: "west_display_opening",
      kind: "box",
      role: "window_opening",
      positionCm: [95, 85, 780],
      sizeCm: [230, 140, 20],
    },
    {
      id: "east_display_opening",
      kind: "box",
      role: "window_opening",
      positionCm: [395, 85, 780],
      sizeCm: [230, 140, 20],
    },
    {
      id: "canopy_top_surface",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [70, 255, 895],
      frame: { up: "+y", front: "+z" },
      sizeCm: [680, 100],
      stepCm: 1,
    },
    {
      id: "canopy_front_surface",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [70, 245, 895],
      frame: { up: "+z", front: "-y" },
      sizeCm: [680, 25],
      stepCm: 1,
    },
    {
      id: "sign_mount",
      kind: "frame",
      role: "mounting_frame",
      positionCm: [500, 255, 800],
      frame: { up: "+y", front: "+z" },
    },
  ],
  effects: [
    {
      region: "canopy_top_surface",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "u",
        period_cm: 80,
        width_cm: 40,
        color: "#E8DEBD",
      },
    },
    {
      region: "canopy_front_surface",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "u",
        period_cm: 80,
        width_cm: 40,
        color: "#E8DEBD",
      },
    },
  ],
  intent: {
    purpose:
      "finished FRESH facade with traversable openings, framed displays, full-size slider doors, signed striped awning and masonry plinth",
  },
});
