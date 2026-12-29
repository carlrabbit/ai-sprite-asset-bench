// The assets of the raster investigation: independent parts and combined references.

import { model, physicalAsset } from "ai-sprite-asset-bench/author";
import { ENTRIES } from "../landscape/catalogue";
import { REAL_IDS, REFERENCES } from "./plan";
import { COLOURS, SCENES } from "./scenes";

type Model = ReturnType<typeof model>;
const models = new Map<string, Model>();

for (const [key, parts] of Object.entries(SCENES))
  parts.forEach((part, i) => {
    const name = `part_${key}_${i}`;
    models.set(
      name,
      model({
        key: name,
        pieces: part.boxes.map((b, n) => ({
          key: `b${n}`,
          minCm: [...b.minCm] as [number, number, number],
          sizeCm: [...b.sizeCm] as [number, number, number],
          material: COLOURS[i % COLOURS.length] as string,
        })),
      }),
    );
  });
for (const id of REAL_IDS) {
  const entry = ENTRIES.find((e) => e.id === id);
  if (!entry) throw new Error(`no landscape asset ${id}`);
  models.set(`real_${id}`, entry.build().model as Model);
}

const part = (name: string): Model => {
  const found = models.get(name);
  if (!found) throw new Error(`no part ${name}`);
  return found;
};

export const ASSETS = [
  ...[...models].map(([name, m]) => physicalAsset({ key: name, model: m })),
  ...REFERENCES.map((r) =>
    physicalAsset({
      key: r.asset,
      model: model({
        key: r.asset,
        children: r.parts.map((p, i) => ({
          key: `n${i}`,
          use: part(p.asset),
          positionCm: p.at.map((v) => Math.round(v * 100)) as [
            number,
            number,
            number,
          ],
        })),
      }),
    }),
  ),
];
