// Physical assets built from concrete voxel geometry, for source-qualified lowering tests: gray
// and recolorable cells, a painted twin of each tinted asset and a twin in ordinary white.

import {
  animation,
  composition,
  geometry,
  instance,
  jointRig,
  type MaterialInput,
  material,
  model,
  physicalAsset,
  rotate,
  slot,
} from "ai-sprite-asset-bench/author";

export const cloth = material("cloth", "#FFFFFF", { recolorable: true });
/** A local key spelling the library material's key: another material. */
export const local = material("tintable_white", "#FFFFFF", {
  recolorable: true,
});
const LIBRARY = "material.tintable_white";

const point = (use: MaterialInput, x: number, y: number) =>
  ({ op: "point", material: use, at: [x, y, 0] }) as const;

/** One gray L of three 10 cm cells in a 2 x 2 allocation. */
const corner = geometry({
  key: "corner",
  size: [2, 2, 1],
  cellCm: 10,
  operations: [
    point("#808080", 0, 0),
    point("#808080", 1, 0),
    point("#808080", 0, 1),
  ],
});

/** Two slot-painted cells beside an ordinary gray one and one named directly. */
const row = (direct: MaterialInput) =>
  geometry({
    key: "tinted",
    size: [4, 1, 1],
    cellCm: 10,
    operations: [
      point(slot("a"), 0, 0),
      point(slot("b"), 1, 0),
      point("#808080", 2, 0),
      point(direct, 3, 0),
    ],
  });

/** A column of one material, off its own origin. */
const column = (use: MaterialInput) =>
  geometry({
    key: "column",
    size: [1, 3, 1],
    cellCm: 10,
    originCm: [10, 0, 0],
    operations: [point(use, 0, 0), point(use, 0, 1), point(use, 0, 2)],
  });

interface Whites {
  readonly a: MaterialInput;
  readonly b: MaterialInput;
  readonly direct: MaterialInput;
}

const block = (
  key: string,
  x: number,
  shape: typeof corner,
  materials: Record<string, MaterialInput> = {},
) => ({
  key,
  positionCm: [x, 0, 0] as const,
  inline: { materials, geometry: [{ key: "g", geometry: shape }] },
});

export const plain = physicalAsset({
  key: "plain",
  model: model({
    key: "voxel_plain",
    children: [block("block", 0, corner)],
  }),
});

const figure = (key: string, w: Whites) =>
  physicalAsset({
    key,
    model: model({
      key: `voxel_${key}`,
      children: [
        block("base", 0, corner),
        block("again", 40, corner),
        block("top", 80, row(w.direct), { a: w.a, b: w.b }),
        block("side", 140, column(w.a)),
      ],
    }),
  });

export const hinge = jointRig({
  key: "hinge",
  joints: [
    ["root", null, [0, 0, 0]],
    ["lid", "root", [40, 0, 0]],
  ],
});

const jointedOf = (key: string, use: MaterialInput) =>
  physicalAsset({
    key,
    rig: hinge,
    model: model({
      key: `voxel_${key}`,
      partitions: [
        { name: "body", priority: 0 },
        { name: "gear", priority: 1 },
      ],
      children: [
        { ...block("base", 0, corner), partition: "body" },
        { ...block("again", 40, column(use)), partition: "gear" },
      ],
    }),
    bindings: { base: "root", again: "lid" },
  });

const RECOLORABLE: Whites = { a: cloth, b: local, direct: LIBRARY };
/** What tinting the recolorable assets with these colors should look like. */
export const TINTS = {
  cloth: "#3366CC",
  local: "#CC8833",
  library: "#2E8B57",
};
const PAINT: Whites = { a: TINTS.cloth, b: TINTS.local, direct: TINTS.library };

export const mixed = figure("mixed", RECOLORABLE);
export const painted = figure("painted", PAINT);
/** The same whites as ordinary materials. */
export const ordinary = figure("ordinary", {
  a: material("cloth_plain", "#FFFFFF"),
  b: material("local_plain", "#FFFFFF"),
  direct: material("trim_plain", "#FFFFFF"),
});
export const jointed = jointedOf("jointed", cloth);
export const jointed_painted = jointedOf("jointed_painted", TINTS.cloth);

export const open = animation({
  key: "open",
  contract: hinge.contract,
  duration: 1,
  loop: false,
  tracks: [
    rotate("lid", [
      [0, [0, 0, 0]],
      [1, [0, 0, 60]],
    ]),
  ],
});

const roomOf = (key: string, tinted: typeof mixed, moving: typeof jointed) =>
  composition({
    key,
    duration: 1,
    instances: [
      instance("first", plain),
      instance("second", tinted, { position: [0, 0.6, 0] }),
      instance("third", moving, {
        position: [0, 1.2, 0],
        play: { animation: open, start: 0 },
      }),
    ],
  });

export const room = roomOf("room", mixed, jointed);
export const room_painted = roomOf("room_painted", painted, jointed_painted);
