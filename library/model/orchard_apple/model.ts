import {
  defineModel,
  geometry,
  slices,
  slot,
  string,
} from "ai-sprite-asset-bench/author";

const widest = `
..SSSS..
.SSSSSS.
SSSSSSSS
SSSSSSSS
SSSSSSSS
SSSSSSSS
.SSSSSS.
..SSSS..
`;
const shoulder = `
........
..SSSS..
.SSSSSS.
.SSSSSS.
.SSSSSS.
.SSSSSS.
..SSSS..
........
`;
const crown = `
........
........
..SSSS..
..S..S..
..S..S..
..SSSS..
........
........
`;
const shape = geometry({
  key: "apple",
  size: [8, 10, 8],
  cellCm: 1,
  palette: { S: slot("skin"), T: slot("stem"), L: slot("leaf") },
  operations: [
    slices("y", 0, shoulder),
    slices("y", [1, 6], widest),
    slices("y", 7, shoulder),
    slices("y", 8, crown),
    slices(
      "y",
      9,
      `
........
........
........
...TLL..
...TL...
........
........
........
`,
    ),
  ],
});
export const asset = defineModel(
  { skin: string({ default: "#AA4438" }) },
  ({ skin }) => ({
    materials: { skin, stem: "#624936", leaf: "#648244" },
    geometry: [shape],
  }),
);
