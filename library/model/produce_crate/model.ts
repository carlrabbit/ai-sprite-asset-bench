import {
  defineModel,
  fill,
  geometry,
  remove,
  slot,
  string,
} from "ai-sprite-asset-bench/author";

/** Slatted shell at 1 cm: 2 cm walls with a see-through gap between the two slats. */
const shell = geometry({
  key: "crate_shell",
  size: [50, 14, 36],
  cellCm: 1,
  operations: [
    fill(slot("wood")),
    remove({ from: [2, 2, 2], to: [47, 13, 33] }),
    remove({ from: [4, 6, 0], to: [45, 7, 35] }),
    remove({ from: [0, 6, 4], to: [49, 7, 31] }),
  ],
});

/** Fruit are 10 cm octagonal mounds on a 2 x 4 grid; alternate ones sit a little higher. */
const fruit = [0, 1, 2, 3].flatMap((i) =>
  [0, 1, 2].map((k) => {
    const x = 3 + i * 11 + (k === 1 ? 1 : 0);
    const z = 3 + k * 10;
    const y = 8 + ((i + k) % 2 === 0 ? 3 : 0) + (k === 0 ? -1 : 0);
    const c = (i * 3 + k) % 4 === 0 ? "ripe" : "fruit";
    return { x, y, z, c };
  }),
);
const heap = geometry({
  key: "crate_heap",
  size: [50, 24, 36],
  cellCm: 1,
  operations: [
    fill(slot("fruit"), { from: [2, 2, 2], to: [47, 9, 33] }),
    ...fruit.flatMap(({ x, y, z, c }) => [
      fill(slot(c), { from: [x + 2, y, z], to: [x + 6, y + 7, z + 8] }),
      fill(slot(c), { from: [x, y + 1, z + 2], to: [x + 8, y + 6, z + 6] }),
      fill(slot(c), { from: [x + 1, y + 1, z + 1], to: [x + 7, y + 7, z + 7] }),
      fill(slot("stem"), {
        from: [x + 4, y + 8, z + 4],
        to: [x + 4, y + 8, z + 4],
      }),
    ]),
  ],
});

export const produceCrate = defineModel(
  {
    fruit_color: string({ default: "#C23B2E" }),
    ripe_color: string({ default: "#D9632F" }),
    wood_color: string({ default: "#A87D4A" }),
  },
  (p) => ({
    materials: {
      wood: p.wood_color,
      fruit: p.fruit_color,
      ripe: p.ripe_color,
      stem: "#5B7A32",
    },
    geometry: [shell, heap],
  }),
);
