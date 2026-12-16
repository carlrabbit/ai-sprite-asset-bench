import { geometry, slices, slot } from "ai-sprite-asset-bench/author";

/** Cross-section seen from above: X to the right, Z (front) downward. Edit corners here. */
const BODY = `
  ..BBBBB..
  ..BBBBB..
  BBBBBBBBB
  BBBBBBBBB
  BBBBBBBBB
  BBBBBBBBB
  BBBBBBBBB
  ..BBBBB..
  ..BBBBB..
`;

/** The same outline in metal, for the bottom and top rims. */
const RIM = BODY.replaceAll("B", "M");

/** 9 x 12 x 9 cm at 1 cm. The model that uses it assigns "body" and "metal". */
export const canShape = geometry({
  key: "can_shape",
  size: [9, 12, 9],
  cellCm: 1,
  palette: { B: slot("body"), M: slot("metal") },
  operations: [
    slices("y", 0, RIM),
    slices("y", [1, 10], BODY),
    slices("y", 11, RIM),
  ],
});
