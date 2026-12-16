// Small evidence studies of the reusables; not part of the store assembly.
import { model } from "ai-sprite-asset-bench/author";
import { glazedWindow } from "../../../../library/model/glazed_window/model";
import { retailBay } from "../../../../library/model/retail_bay/model";
import { retailCarton } from "../../../../library/model/retail_carton/model";
import { freshSign } from "../facade";
import { exteriorWall } from "../shell";
import { cereal, jars, pasta, stock } from "../stock";

/** Same size, different print: occupancy and depth must be identical. */
const cartons = (key: string, parameters: Record<string, string>) =>
  model({
    key,
    children: [0, 1, 2].map((i) => ({
      key: `carton_${i}`,
      use: retailCarton,
      parameters: { width_cm: 40, height_cm: 60, depth_cm: 20, ...parameters },
      positionCm: [i * 50, 0, 0] as const,
    })),
  });
export const cartonsAmber = cartons("cartons_amber", { mark: "A" });
export const cartonsBlue = cartons("cartons_blue", {
  body_color: "#24578C",
  label_color: "#DDE8F2",
  band_color: "#1B3652",
  mark: "B",
});

/** Two widths of wall opening and window: opening, glass, mullions and wall move together. */
export const windowWidths = model({
  key: "window_widths",
  children: [120, 220].flatMap((width, i) => [
    {
      key: `wall_${width}`,
      use: exteriorWall,
      parameters: {
        width_cm: width + 60,
        openings: [{ id: "window", min_cm: [30, 60], size_cm: [width, 140] }],
      },
      positionCm: [i * 240, 0, 0] as const,
    },
    {
      key: `window_${width}`,
      use: glazedWindow,
      parameters: { width_cm: width, height_cm: 140 },
      positionCm: [i * 240 + 30, 60, 12] as const,
    },
  ]),
});

/** One stocked double bay and the shop sign at a scale that shows their authored detail. */
export const detail = model({
  key: "detail",
  partitions: [
    { name: "fixtures", priority: 0 },
    { name: "stock", priority: 1 },
  ],
  partition: "fixtures",
  children: [
    {
      key: "bay",
      use: retailBay,
      parameters: { width_cm: 100, depth_cm: 45, height_cm: 150, tiers: 3 },
    },
    stock("bay", "front_0", 94, jars, 1, { rows: 2, gap: 1 }),
    stock("bay", "front_1", 94, pasta, 2),
    stock("bay", "front_2", 94, cereal, 3),
    { key: "sign", use: freshSign, positionCm: [120, 0, 0] },
  ],
});
