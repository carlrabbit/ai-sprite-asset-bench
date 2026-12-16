import { model } from "ai-sprite-asset-bench/author";

export const roof = model({
  key: "fresh_roof",
  pieces: [
    {
      key: "roof_slab",
      sizeCm: [1000, 20, 800],
      material: "#858A84",
      cellCm: 10,
    },
    {
      key: "parapet_front",
      minCm: [0, 20, 780],
      sizeCm: [1000, 50, 20],
      material: "#D9CDB4",
      cellCm: 10,
    },
    {
      key: "parapet_back",
      minCm: [0, 20, 0],
      sizeCm: [1000, 50, 20],
      material: "#D9CDB4",
      cellCm: 10,
    },
    {
      key: "parapet_west",
      minCm: [0, 20, 20],
      sizeCm: [20, 50, 760],
      material: "#D9CDB4",
      cellCm: 10,
    },
    {
      key: "parapet_east",
      minCm: [980, 20, 20],
      sizeCm: [20, 50, 760],
      material: "#D9CDB4",
      cellCm: 10,
    },
    {
      key: "parapet_cap_front",
      minCm: [0, 70, 778],
      sizeCm: [1000, 5, 24],
      material: "#B9BDB2",
    },
    {
      key: "parapet_cap_back",
      minCm: [0, 70, -2],
      sizeCm: [1000, 5, 24],
      material: "#B9BDB2",
    },
    {
      key: "parapet_cap_west",
      minCm: [-2, 70, 20],
      sizeCm: [24, 5, 760],
      material: "#B9BDB2",
    },
    {
      key: "parapet_cap_east",
      minCm: [978, 70, 20],
      sizeCm: [24, 5, 760],
      material: "#B9BDB2",
    },

    // Raised hatch curb, gasket and hinged panel make the roof access legible.
    {
      key: "hatch_rim_w",
      minCm: [400, 20, 380],
      sizeCm: [6, 8, 100],
      material: "#34463F",
    },
    {
      key: "hatch_rim_e",
      minCm: [514, 20, 380],
      sizeCm: [6, 8, 100],
      material: "#34463F",
    },
    {
      key: "hatch_rim_s",
      minCm: [406, 20, 380],
      sizeCm: [108, 8, 6],
      material: "#34463F",
    },
    {
      key: "hatch_rim_n",
      minCm: [406, 20, 474],
      sizeCm: [108, 8, 6],
      material: "#34463F",
    },
    {
      key: "hatch_panel",
      minCm: [406, 28, 386],
      sizeCm: [108, 4, 88],
      material: "#AEB8B1",
    },
    {
      key: "hatch_handle",
      minCm: [454, 32, 390],
      sizeCm: [14, 4, 4],
      material: "#34463F",
    },
    {
      key: "hatch_hinge_0",
      minCm: [414, 26, 474],
      sizeCm: [12, 4, 6],
      material: "#B9BDB2",
    },
    {
      key: "hatch_hinge_1",
      minCm: [494, 26, 474],
      sizeCm: [12, 4, 6],
      material: "#B9BDB2",
    },

    // West gutter drains directly into the exterior downpipe.
    {
      key: "west_gutter",
      minCm: [-10, 12, 20],
      sizeCm: [10, 8, 760],
      material: "#46534D",
    },
    {
      key: "gutter_outlet",
      minCm: [-10, 8, 750],
      sizeCm: [12, 5, 12],
      material: "#34463F",
    },

    // Recessed indoor fixtures are visible when the roof is removed.
    {
      key: "ceiling_light_a_case",
      minCm: [160, -8, 388],
      sizeCm: [150, 8, 16],
      material: "#46534D",
    },
    {
      key: "ceiling_light_a_diffuser",
      minCm: [164, -4, 389],
      sizeCm: [142, 4, 14],
      material: "#E9DFC5",
    },
    {
      key: "ceiling_light_b_case",
      minCm: [610, -8, 388],
      sizeCm: [150, 8, 16],
      material: "#46534D",
    },
    {
      key: "ceiling_light_b_diffuser",
      minCm: [614, -4, 389],
      sizeCm: [142, 4, 14],
      material: "#E9DFC5",
    },
    {
      key: "ceiling_light_stock_case",
      minCm: [780, -8, 88],
      sizeCm: [100, 8, 16],
      material: "#46534D",
    },
    {
      key: "ceiling_light_stock_diffuser",
      minCm: [784, -4, 89],
      sizeCm: [92, 4, 14],
      material: "#E9DFC5",
    },
  ],
  regions: [
    {
      id: "equipment_mount",
      kind: "frame",
      role: "equipment_frame",
      positionCm: [0, 20, 0],
      frame: { up: "+y", front: "+z" },
    },
    {
      id: "roof_membrane",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [0, 20, 800],
      frame: { up: "+y", front: "+z" },
      sizeCm: [1000, 800],
      stepCm: 10,
    },
  ],
  effects: [
    {
      region: "roof_membrane",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "u",
        period_cm: 50,
        width_cm: 10,
        color: "#747C77",
      },
    },
    {
      region: "roof_membrane",
      use: "detailing.variation",
      parameters: { seed: 721, amplitude: 3, feature_cm: [50, 50] },
    },
  ],
  intent: {
    purpose:
      "independently removable membrane roof with capped parapet, service hatch, gutter and recessed ceiling lights",
  },
});

export const rooftopEquipment = model({
  key: "fresh_rooftop_equipment",
  pieces: [
    {
      key: "condenser_foot_w",
      minCm: [130, 0, 100],
      sizeCm: [200, 8, 12],
      material: "#34463F",
    },
    {
      key: "condenser_foot_e",
      minCm: [130, 0, 208],
      sizeCm: [200, 8, 12],
      material: "#34463F",
    },
    {
      key: "condenser_support_w",
      minCm: [134, 8, 108],
      sizeCm: [8, 12, 104],
      material: "#46534D",
    },
    {
      key: "condenser_support_e",
      minCm: [318, 8, 108],
      sizeCm: [8, 12, 104],
      material: "#46534D",
    },
    {
      key: "condenser_case",
      minCm: [140, 20, 108],
      sizeCm: [180, 78, 104],
      material: "#CFD5CE",
    },
    {
      key: "condenser_top",
      minCm: [145, 98, 113],
      sizeCm: [170, 6, 94],
      material: "#8C9691",
    },
    {
      key: "condenser_grille_frame_l",
      minCm: [145, 30, 212],
      sizeCm: [5, 48, 2],
      material: "#46534D",
    },
    {
      key: "condenser_grille_frame_r",
      minCm: [310, 30, 212],
      sizeCm: [5, 48, 2],
      material: "#46534D",
    },
    {
      key: "condenser_grille_frame_t",
      minCm: [150, 73, 212],
      sizeCm: [160, 5, 2],
      material: "#46534D",
    },
    {
      key: "condenser_grille_frame_b",
      minCm: [150, 30, 212],
      sizeCm: [160, 5, 2],
      material: "#46534D",
    },

    {
      key: "vent_mount_front",
      minCm: [630, 0, 540],
      sizeCm: [110, 15, 12],
      material: "#46534D",
    },
    {
      key: "vent_mount_back",
      minCm: [630, 0, 623],
      sizeCm: [110, 15, 12],
      material: "#46534D",
    },
    {
      key: "vent_hood",
      minCm: [645, 15, 550],
      sizeCm: [80, 55, 75],
      material: "#AEB8B1",
    },
    {
      key: "vent_cap",
      minCm: [635, 70, 542],
      sizeCm: [100, 8, 92],
      material: "#46534D",
    },
    {
      key: "vent_louver_frame_l",
      minCm: [651, 26, 625],
      sizeCm: [4, 36, 2],
      material: "#46534D",
    },
    {
      key: "vent_louver_frame_r",
      minCm: [715, 26, 625],
      sizeCm: [4, 36, 2],
      material: "#46534D",
    },
    {
      key: "service_duct",
      minCm: [820, 0, 160],
      sizeCm: [50, 65, 50],
      material: "#7F8982",
    },
    {
      key: "service_cowl",
      minCm: [812, 65, 152],
      sizeCm: [66, 8, 66],
      material: "#46534D",
    },
  ],
  regions: [
    {
      id: "base",
      kind: "frame",
      role: "mounting_frame",
      positionCm: [0, 0, 0],
      frame: { up: "+y", front: "+z" },
    },
    {
      id: "condenser_grille",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [150, 35, 212],
      sizeCm: [160, 38],
      stepCm: 1,
    },
    {
      id: "vent_louvers",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [655, 26, 625],
      sizeCm: [60, 36],
      stepCm: 1,
    },
  ],
  effects: [
    {
      region: "condenser_grille",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "v",
        period_cm: 8,
        width_cm: 3,
        color: "#52635A",
      },
    },
    {
      region: "vent_louvers",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "v",
        period_cm: 7,
        width_cm: 3,
        color: "#46534D",
      },
    },
  ],
  intent: {
    purpose:
      "roof mounted condenser with housed face grille, raised louvered vent and service duct",
  },
});
