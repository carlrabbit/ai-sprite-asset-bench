import {
  defineModel,
  geometry,
  slices,
  slot,
  string,
} from "ai-sprite-asset-bench/author";

const appleMiddle = [
  "..AAAA..",
  ".AAAAAA.",
  "AAAAAAAA",
  "AAAAAAAA",
  "AAAAAAAA",
  "AAAAAAAA",
  ".AAAAAA.",
  "..AAAA..",
];
const appleShoulder = [
  "........",
  "..AAAA..",
  ".AAAAAA.",
  ".AAAAAA.",
  ".AAAAAA.",
  ".AAAAAA.",
  "..AAAA..",
  "........",
];
const appleBase = [
  "........",
  "........",
  "..AAAA..",
  "..AAAA..",
  "..AAAA..",
  "..AAAA..",
  "........",
  "........",
];
const orangeShape = geometry({
  key: "orange_shape",
  size: [8, 8, 8],
  cellCm: 1,
  palette: { A: slot("skin") },
  operations: [
    slices("y", 0, appleBase),
    slices("y", 1, appleShoulder),
    slices("y", [2, 5], appleMiddle),
    slices("y", 6, appleShoulder),
    slices("y", 7, appleBase),
  ],
});
export const orange = defineModel(
  { skin: string({ default: "#E6A047" }) },
  (p) => ({ materials: { skin: p.skin }, geometry: [orangeShape] }),
);
// Carrot lies horizontally (tip +Z), body narrows progressively. Stem green is actual geometry.
