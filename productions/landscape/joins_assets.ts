// The combined native references of the join checks: every scene of `joins_scenes.ts` as one
// physical asset, so the producer itself decides visibility across all its modules.

import { model, physicalAsset } from "ai-sprite-asset-bench/author";
import { ENTRIES } from "./catalogue";
import { JOIN_SCENES } from "./joins_scenes";

type Model = ReturnType<typeof model>;
const built = new Map<string, Model>();
const part = (id: string): Model => {
  let found = built.get(id);
  if (!found) {
    const entry = ENTRIES.find((e) => e.id === id);
    if (!entry) throw new Error(`no landscape asset ${id}`);
    found = entry.build().model as Model;
    built.set(id, found);
  }
  return found;
};

export const ASSETS = JOIN_SCENES.map((scene) =>
  physicalAsset({
    key: `all_${scene.key}`,
    model: model({
      key: `all_${scene.key}`,
      children: scene.placements.map(([id, x, y, z], n) => ({
        key: `n${n}`,
        use: part(id),
        positionCm: [x, y, z].map((v) => Math.round(v * 100)) as [
          number,
          number,
          number,
        ],
      })),
    }),
  }),
);
