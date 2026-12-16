import {
  defineModel,
  fill,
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
const appleShape = geometry({
  key: "apple_shape",
  size: [8, 10, 8],
  cellCm: 1,
  palette: { A: slot("skin") },
  operations: [
    slices("y", 0, appleBase),
    slices("y", 1, appleShoulder),
    slices("y", [2, 5], appleMiddle),
    slices("y", 6, appleShoulder),
    slices("y", 7, appleBase),
    fill("#6D4D35", { from: [3, 8, 3], to: [3, 9, 3] }),
    fill("#487440", { from: [4, 8, 3], to: [6, 8, 4] }),
  ],
});
export const apple = defineModel(
  { skin: string({ default: "#B84937" }) },
  (p) => ({ materials: { skin: p.skin }, geometry: [appleShape] }),
);
