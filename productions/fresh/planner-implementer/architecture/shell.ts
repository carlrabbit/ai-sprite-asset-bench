import type { ChildInput } from "ai-sprite-asset-bench/author";
import { retailSignage } from "./retail-signage";
import {
  eastWall,
  rearWall,
  serviceDetails,
  stockPartitions,
  westWall,
} from "./service";
import { canopy, storefront } from "./storefront";

export const shellChildren: ChildInput[] = [
  { key: "storefront", use: storefront, positionCm: [0, 0, 780] },
  {
    key: "rear",
    use: rearWall,
    positionCm: [1000, 0, 20],
    orientation: { up: "+y", front: "-z" },
  },
  {
    key: "west",
    use: westWall,
    positionCm: [20, 0, 20],
    orientation: { up: "+y", front: "-x" },
  },
  {
    key: "east",
    use: eastWall,
    positionCm: [980, 0, 780],
    orientation: { up: "+y", front: "+x" },
  },
  { key: "stock_partitions", use: stockPartitions },
  { key: "retail_signage", use: retailSignage },
  { key: "service_details", use: serviceDetails },
  { key: "canopy", use: canopy, positionCm: [45, 236, 804] },
];
