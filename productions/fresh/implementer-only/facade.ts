// FRESH branding and street-side fittings that belong to this store only.
import { model } from "ai-sprite-asset-bench/author";
import {
  faceRegion,
  lettering,
  paint,
  textCells,
} from "../../../library/model/shared/faces";
import { PALETTE } from "./site";

/** Apple emblem, one character per centimeter: body, highlight, leaf and stem. */
function apple(): string[] {
  const size = 40;
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, x) => {
      const y = size - 1 - row;
      const inLobe = (cx: number) =>
        ((x - cx) / 12) ** 2 + ((y - 15) / 15) ** 2 <= 1;
      if (
        y >= 29 &&
        ((x - 27) / 8) ** 2 + ((y - 34 - (x - 27) / 3) / 3.5) ** 2 <= 1
      )
        return "L";
      if (x >= 19 && x <= 21 && y >= 27 && y <= 36) return "S";
      if (inLobe(14) || inLobe(25))
        return (x - 11) ** 2 + (y - 21) ** 2 <= 12 ? "H" : "R";
      return ".";
    }).join(""),
  );
}

const BOARD_W = 320;
const BOARD_H = 56;

/** Front +Z; 320 x 56 cm fascia board with raised cream border, emblem and lettering. */
export const freshSign = model({
  key: "fresh_sign",
  pieces: [
    { key: "board", sizeCm: [BOARD_W, BOARD_H, 6], material: "#1F4B34" },
    {
      key: "trim_top",
      minCm: [0, BOARD_H - 3, 6],
      sizeCm: [BOARD_W, 3, 2],
      material: PALETTE.cream,
    },
    {
      key: "trim_bottom",
      minCm: [0, 0, 6],
      sizeCm: [BOARD_W, 3, 2],
      material: PALETTE.cream,
    },
  ],
  regions: [
    faceRegion(
      "face",
      "front",
      [0, 0, 0],
      [BOARD_W, BOARD_H, 6],
      1,
      "signage_surface",
    ),
  ],
  effects: [
    {
      region: "face",
      use: "detailing.pattern",
      parameters: {
        kind: "rows",
        rows: apple(),
        symbols: { R: "#D23A2E", H: "#F08A6A", L: "#7FBF4D", S: "#8A5A2E" },
        origin_cm: [14, 8],
      },
    },
    lettering("face", "FRESH", [66, 7], PALETTE.cream, 6),
    lettering(
      "face",
      "LOCAL",
      [BOARD_W - 56 - Math.ceil(textCells("LOCAL") / 2), 32],
      "#E9C24A",
    ),
    lettering(
      "face",
      "GROCERY",
      [BOARD_W - 56 - Math.ceil(textCells("GROCERY") / 2), 18],
      "#E9C24A",
    ),
    paint("face", "#E9C24A", [BOARD_W - 78, 27, BOARD_W - 34, 29]),
  ],
});

/** Painted plate above the delivery door. */
export const deliverySign = model({
  key: "delivery_sign",
  pieces: [{ key: "plate", sizeCm: [130, 32, 3], material: "#E9C24A" }],
  regions: [
    faceRegion("face", "front", [0, 0, 0], [130, 32, 3], 1, "signage_surface"),
  ],
  effects: [
    lettering(
      "face",
      "GOODS",
      [Math.floor((130 - textCells("GOODS", 4)) / 2), 2],
      PALETTE.dark,
      4,
    ),
  ],
});

/** Wall lantern: bracket, lamp body and lit glass. Front +Z. */
export const wallLamp = model({
  key: "wall_lamp",
  pieces: [
    {
      key: "plate",
      minCm: [3, 8, 0],
      sizeCm: [8, 18, 3],
      material: PALETTE.dark,
    },
    {
      key: "arm",
      minCm: [5, 22, 3],
      sizeCm: [4, 4, 10],
      material: PALETTE.dark,
    },
    {
      key: "cap",
      minCm: [0, 18, 8],
      sizeCm: [14, 4, 14],
      material: PALETTE.dark,
    },
    {
      key: "glass",
      minCm: [2, 2, 10],
      sizeCm: [10, 16, 10],
      material: "#FFE7A3",
    },
    {
      key: "base",
      minCm: [1, 0, 9],
      sizeCm: [12, 2, 12],
      material: PALETTE.dark,
    },
  ],
});

/** Downpipe on a wall (z = 0), with a hopper under the parapet and a shoe at the bottom. */
export const downpipe = model({
  key: "downpipe",
  pieces: [
    { key: "shoe", minCm: [3, 0, 0], sizeCm: [8, 8, 16], material: "#6C7476" },
    { key: "pipe", minCm: [3, 8, 0], sizeCm: [8, 298, 8], material: "#8C9698" },
    {
      key: "hopper",
      minCm: [0, 306, 0],
      sizeCm: [14, 16, 12],
      material: "#6C7476",
    },
    {
      key: "clip_low",
      minCm: [1, 80, 0],
      sizeCm: [12, 4, 9],
      material: "#555C5E",
    },
    {
      key: "clip_high",
      minCm: [1, 220, 0],
      sizeCm: [12, 4, 9],
      material: "#555C5E",
    },
  ],
});

/** Electricity meter cabinet with conduit. Front +Z. */
export const meterBox = model({
  key: "meter_box",
  pieces: [
    {
      key: "cabinet",
      minCm: [0, 0, 0],
      sizeCm: [50, 70, 16],
      material: "#A9AFAE",
    },
    {
      key: "door",
      minCm: [4, 4, 16],
      sizeCm: [42, 62, 2],
      material: "#BFC4C2",
    },
    {
      key: "latch",
      minCm: [38, 32, 18],
      sizeCm: [4, 8, 2],
      material: "#30383A",
    },
    {
      key: "conduit",
      minCm: [8, 70, 2],
      sizeCm: [5, 120, 5],
      material: "#777F81",
    },
  ],
  regions: [faceRegion("door", "front", [4, 4, 16], [42, 62, 2])],
  effects: [
    paint("door", "#E3B52F", [14, 42, 28, 54]),
    paint("door", "#2D2A26", [20, 45, 22, 51]),
  ],
});

/** Pavement A-board: two leaning panels with a chalk message. Front +Z. */
export const chalkBoard = model({
  key: "chalk_board",
  pieces: [
    {
      key: "foot_front",
      minCm: [0, 0, 24],
      sizeCm: [60, 30, 4],
      material: "#8C6238",
    },
    {
      key: "face_front",
      minCm: [0, 30, 18],
      sizeCm: [60, 56, 6],
      material: "#2F3A36",
    },
    {
      key: "foot_rear",
      minCm: [0, 0, 0],
      sizeCm: [60, 30, 4],
      material: "#8C6238",
    },
    {
      key: "face_rear",
      minCm: [0, 30, 4],
      sizeCm: [60, 56, 6],
      material: "#2F3A36",
    },
    {
      key: "head",
      minCm: [0, 86, 6],
      sizeCm: [60, 6, 16],
      material: "#8C6238",
    },
  ],
  regions: [faceRegion("face", "front", [0, 30, 18], [60, 56, 6])],
  effects: [
    lettering(
      "face",
      "TODAY",
      [Math.floor((60 - textCells("TODAY")) / 2), 40],
      "#F3EDDA",
    ),
    lettering(
      "face",
      "APPLES",
      [Math.floor((60 - textCells("APPLES")) / 2), 26],
      "#F08A6A",
    ),
    lettering(
      "face",
      "BREAD",
      [Math.floor((60 - textCells("BREAD")) / 2), 12],
      "#E9C24A",
    ),
  ],
});

/** Delivery hand truck, parked upright. Front +Z (toe plate). */
export const handTruck = model({
  key: "hand_truck",
  pieces: [
    {
      key: "wheel_left",
      minCm: [0, 0, 0],
      sizeCm: [6, 20, 20],
      material: "#23282A",
    },
    {
      key: "wheel_right",
      minCm: [44, 0, 0],
      sizeCm: [6, 20, 20],
      material: "#23282A",
    },
    { key: "axle", minCm: [6, 8, 8], sizeCm: [38, 4, 4], material: "#70787A" },
    {
      key: "rail_left",
      minCm: [8, 4, 14],
      sizeCm: [4, 116, 4],
      material: "#C2452F",
    },
    {
      key: "rail_right",
      minCm: [38, 4, 14],
      sizeCm: [4, 116, 4],
      material: "#C2452F",
    },
    {
      key: "bar_low",
      minCm: [12, 40, 14],
      sizeCm: [26, 4, 4],
      material: "#C2452F",
    },
    {
      key: "bar_high",
      minCm: [12, 80, 14],
      sizeCm: [26, 4, 4],
      material: "#C2452F",
    },
    {
      key: "grip",
      minCm: [8, 116, 14],
      sizeCm: [34, 4, 4],
      material: "#23282A",
    },
    { key: "toe", minCm: [8, 0, 18], sizeCm: [34, 3, 24], material: "#70787A" },
  ],
});
