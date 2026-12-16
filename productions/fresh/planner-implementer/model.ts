import { model } from "ai-sprite-asset-bench/author";
import { furnishings } from "./furnishings";
import { roof, rooftopEquipment } from "./roof";
import { shell } from "./shell";
import { site } from "./site";

/** Freshly authored complete FRESH neighborhood grocery, rooted at rear-left floor corner. */
export default model({
  key: "fresh",
  partitions: [
    { name: "site", priority: 0 },
    { name: "shell", priority: 10 },
    { name: "fixtures", priority: 20 },
    { name: "stock", priority: 30 },
    { name: "roof", priority: 40 },
    { name: "rooftop_equipment", priority: 50 },
  ],
  partition: "site",
  children: [
    { key: "site", use: site, partition: "site" },
    { key: "shell", use: shell, partition: "shell" },
    {
      key: "furnishings",
      use: furnishings,
      partitionMap: { structure: "fixtures", contents: "stock" },
    },
    { key: "roof", use: roof, positionCm: [0, 325, 0], partition: "roof" },
    {
      key: "rooftop_equipment",
      use: rooftopEquipment,
      attach: { to: "roof:equipment_mount", frame: "base" },
      partition: "rooftop_equipment",
    },
  ],
});
