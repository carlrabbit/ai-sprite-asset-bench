import {
  type Facing,
  model,
  type PieceInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const pine = "#23594B";
const cream = "#F2ECD7";
const gold = "#DDA34D";
const dark = "#303B3B";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({
  key,
  minCm,
  sizeCm,
  material,
});

function sign(text: string, width: number, height: number, scale: number) {
  const glyphWidth = (text.length * 6 - 1) * scale;
  return model({
    key: text.toLowerCase().replaceAll(" ", "_"),
    pieces: [box("board", [0, 0, 0], [width, height, 3], pine)],
    regions: [
      {
        id: "face",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [0, 0, 3],
        sizeCm: [width, height],
        stepCm: 1,
      },
    ],
    effects: [
      {
        region: "face",
        use: "detailing.text",
        parameters: {
          text,
          color: cream,
          scale,
          origin_cm: [Math.floor((width - glyphWidth) / 2), 11],
        },
      },
      {
        region: "face",
        use: "detailing.pattern",
        parameters: {
          kind: "fill",
          color: gold,
          rect_cm: [0, 0, width, 3],
        },
      },
    ],
  });
}

const poster = model({
  key: "market_poster",
  pieces: [
    box("board", [0, 0, 0], [130, 80, 2], cream),
    box("print_bed", [4, 4, 2], [122, 72, 1], "#DBD5BD"),
  ],
  regions: [
    {
      id: "print",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [4, 4, 3],
      sizeCm: [122, 72],
      stepCm: 1,
    },
  ],
  effects: [
    {
      region: "print",
      use: "detailing.pattern",
      parameters: {
        kind: "fill",
        color: pine,
        rect_cm: [0, 35, 122, 72],
      },
    },
    {
      region: "print",
      use: "detailing.pattern",
      parameters: {
        kind: "fill",
        color: gold,
        rect_cm: [17, 12, 105, 15],
      },
    },
    {
      region: "print",
      use: "detailing.text",
      parameters: {
        text: "FRESH",
        color: cream,
        scale: 3,
        origin_cm: [17, 44],
      },
    },
    {
      region: "print",
      use: "detailing.text",
      parameters: {
        text: "MARKET",
        color: pine,
        scale: 2,
        origin_cm: [26, 19],
      },
    },
  ],
});

const lamp = model({
  key: "wall_lamp",
  pieces: [
    box("mount", [0, 0, 0], [24, 20, 3], dark),
    box("hood", [0, 15, 3], [24, 5, 9], dark),
    box("diffuser", [4, 5, 3], [16, 10, 8], "#EBDDB6"),
  ],
});

const clipboard = model({
  key: "inventory_clipboard",
  pieces: [
    box("board", [0, 0, 0], [19, 28, 2], "#A17D4E"),
    box("sheet", [2, 2, 2], [15, 24, 1], cream),
    box("clip", [5, 23, 3], [9, 4, 1], "#A6B1B0"),
  ],
  regions: [
    {
      id: "paper",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [2, 2, 3],
      sizeCm: [15, 24],
      stepCm: 1,
    },
  ],
  effects: [
    {
      region: "paper",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "v",
        period_cm: 4,
        width_cm: 1,
        rect_cm: [3, 2, 13, 19],
        color: "#828C86",
      },
    },
  ],
});

const east: Facing = { up: "+y", front: "+x" };
const west: Facing = { up: "+y", front: "-x" };
const rear: Facing = { up: "+y", front: "-z" };

export const retailSignage = model({
  key: "retail_signage",
  children: [
    {
      key: "dairy",
      use: sign("DAIRY", 215, 35, 3),
      positionCm: [110, 235, 20],
    },
    {
      key: "chilled",
      use: sign("CHILLED", 215, 35, 3),
      positionCm: [335, 235, 20],
    },
    {
      key: "pantry",
      use: sign("PANTRY", 260, 35, 3),
      positionCm: [20, 235, 490],
      orientation: east,
    },
    {
      key: "cold_drinks",
      use: sign("COLD DRINKS", 200, 35, 3),
      positionCm: [980, 235, 310],
      orientation: west,
    },
    {
      key: "stock",
      use: sign("STOCK", 90, 30, 2),
      positionCm: [655, 230, 265],
    },
    {
      key: "inventory",
      use: clipboard,
      positionCm: [650, 200, 165],
      orientation: east,
    },
    {
      key: "east_poster",
      use: poster,
      positionCm: [1000, 125, 695],
      orientation: east,
    },
    {
      key: "west_poster",
      use: poster,
      positionCm: [0, 125, 565],
      orientation: west,
    },
    {
      key: "service_notice",
      use: sign("STAFF", 45, 35, 1),
      positionCm: [1000, 145, 245],
      orientation: east,
    },
    {
      key: "east_lamp_north",
      use: lamp,
      positionCm: [1000, 235, 312],
      orientation: east,
    },
    {
      key: "east_lamp_south",
      use: lamp,
      positionCm: [1000, 235, 692],
      orientation: east,
    },
    // The rear door track and its lamp sit below this panel.
    {
      key: "delivery",
      use: sign("DELIVERY", 160, 30, 2),
      positionCm: [900, 268, 0],
      orientation: rear,
    },
  ],
});
