import {
  defineModel,
  fill,
  geometry,
  slices,
  slot,
  string,
} from "ai-sprite-asset-bench/author";

// Y-slice maps: columns are X increasing, rows are Z increasing. A stepped sphere (8 cm) plus stem and leaf.
const base = [
  "........",
  "........",
  "..AAAA..",
  "..AAAA..",
  "..AAAA..",
  "..AAAA..",
  "........",
  "........",
];
const shoulder = [
  "........",
  "..AAAA..",
  ".AAAAAA.",
  ".AAAAAA.",
  ".AAAAAA.",
  ".AAAAAA.",
  "..AAAA..",
  "........",
];
const middle = [
  ".AAAAAA.",
  ".AAAAAA.",
  "AAAAAAAA",
  "AAAAAAAA",
  "AAAAAAAA",
  "AAAAAAAA",
  ".AAAAAA.",
  ".AAAAAA.",
];

const appleShape = geometry({
  key: "apple_shape",
  size: [8, 10, 8],
  cellCm: 1,
  palette: { A: slot("skin") },
  operations: [
    slices("y", 0, base.join("\n")),
    slices("y", 1, shoulder.join("\n")),
    slices("y", [2, 5], middle.join("\n")),
    slices("y", 6, shoulder.join("\n")),
    slices("y", 7, base.join("\n")),
    fill("#6D4D35", { from: [3, 8, 3], to: [3, 9, 3] }),
    fill("#487440", { from: [4, 8, 3], to: [6, 8, 4] }),
  ],
});

/** Round apple, 8 cm stepped sphere with a short stem and a leaf. */
export const apple = defineModel(
  { skin: string({ default: "#B84937", description: "Skin colour." }) },
  (p) => ({ materials: { skin: p.skin }, geometry: [appleShape] }),
);
