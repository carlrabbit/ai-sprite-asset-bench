import {
  defineModel,
  geometry,
  slices,
  slot,
  string,
} from "ai-sprite-asset-bench/author";

const PIPE = `
  ..PPPP..
  .PPPPPP.
  .PPPPPP.
  .PPPPPP.
  .PPPPPP.
  ..PPPP..
  ........
  ........
`;
const stack = geometry({
  key: "vent_stack",
  size: [8, 34, 8],
  cellCm: 1,
  originCm: [-11, -3, -12],
  palette: { P: slot("metal") },
  operations: [slices("y", [0, 33], PIPE)],
});

export const roofVent = defineModel(
  { metal_color: string({ default: "#B6BCBB" }) },
  (p) => ({
    materials: { metal: p.metal_color },
    geometry: [stack],
    pieces: [
      { key: "flashing", sizeCm: [30, 3, 30], material: "#4A4F52" },
      {
        key: "cap_base",
        minCm: [8, 37, 9],
        sizeCm: [14, 3, 12],
        material: "#656C6F",
      },
      {
        key: "cap",
        minCm: [6, 40, 7],
        sizeCm: [18, 5, 16],
        material: p.metal_color,
      },
    ],
  }),
);
