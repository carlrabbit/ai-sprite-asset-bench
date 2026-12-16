import { geometry, slices, slot } from "ai-sprite-asset-bench/author";

const appleMiddle = `
  ...FFFFFF.
  .FFFFFFFF.
  FFFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  .FFFFFFFF.
  ...FFFFFF.
`;
const appleTop = `
  .....FFFF.
  ....FFFFFF
  ...FFFFFF.
  ..FFFFFFFF
  ..FFFFFFFF
  ..FFFFFFFF
  ..FFFFFFFF
  ...FFFFFF.
  ....FFFFFF
  .....FFFF.
`;
const stemMap = `
  ..........
  ..........
  ..........
  ..........
  ....LL....
  ....LL....
  ..........
  ..........
  ..........
  ..........
`;
export const appleShape = geometry({
  key: "apple_shape",
  size: [10, 14, 10],
  cellCm: 1,
  palette: { F: slot("skin"), L: slot("leaf") },
  operations: [
    slices("y", [0, 8], appleMiddle),
    slices("y", [9, 11], appleTop),
    slices("y", [12, 13], stemMap),
  ],
});

const pearLower = `
  ...FFFFFF.
  .FFFFFFFF.
  FFFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  .FFFFFFFF.
  ...FFFFFF.
`;
const pearUpper = `
  ......FF..
  .....FFFF.
  ....FFFFFF
  ...FFFFFF.
  ...FFFFFF.
  ...FFFFFF.
  ...FFFFFF.
  ....FFFFFF
  .....FFFF.
  ......FF..
`;
export const pearShape = geometry({
  key: "pear_shape",
  size: [10, 14, 10],
  cellCm: 1,
  palette: { F: slot("skin"), L: slot("leaf") },
  operations: [
    slices("y", [0, 6], pearLower),
    slices("y", [7, 11], pearUpper),
    slices("y", [12, 13], stemMap),
  ],
});

const citrusBody = `
  ....FFFFFF
  ..FFFFFFFF
  .FFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  .FFFFFFFFF
  ...FFFFFF.
`;
const citrusCrown = `
  ....FFFFFF
  ..FFFFFFFF
  .FFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  FFFFFFFFFF
  .FFFFNNFF.
  ...FFFFFF.
`;
export const citrusShape = geometry({
  key: "citrus_shape",
  size: [10, 9, 10],
  cellCm: 1,
  palette: { F: slot("skin"), N: slot("leaf") },
  operations: [slices("y", [0, 7], citrusBody), slices("y", 8, citrusCrown)],
});
