import {
  defineModel,
  geometry,
  slices,
  slot,
  string,
} from "ai-sprite-asset-bench/author";

// Y-slice maps: columns are X increasing, rows are Z increasing. Same stepped sphere as the apple, without stem.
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

const orangeShape = geometry({
  key: "orange_shape",
  size: [8, 8, 8],
  cellCm: 1,
  palette: { A: slot("skin") },
  operations: [
    slices("y", 0, base.join("\n")),
    slices("y", 1, shoulder.join("\n")),
    slices("y", [2, 5], middle.join("\n")),
    slices("y", 6, shoulder.join("\n")),
    slices("y", 7, base.join("\n")),
  ],
});

/** Orange, 8 cm stepped sphere. */
export const orange = defineModel(
  { skin: string({ default: "#E6A047", description: "Peel colour." }) },
  (p) => ({ materials: { skin: p.skin }, geometry: [orangeShape] }),
);
