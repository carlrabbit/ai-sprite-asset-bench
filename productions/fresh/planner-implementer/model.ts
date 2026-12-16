import { model } from "ai-sprite-asset-bench/author";
import { floor, frontage, rear, sideEast, sideWest } from "./building";
import { exterior } from "./exterior";
import {
  aisleBay,
  at,
  checkout,
  coldCase,
  produceTable,
  wallBay,
  windowDisplay,
} from "./fixtures";
import { roof } from "./roof";
import { piece, reserveRack, stagedPallet, stockMap } from "./stock";

// Rear-left finished floor datum; the sales floor faces +Z.
const partitionWall = model({
  key: "stockroom_partition",
  pieces: [
    piece("west_wall", [20, 0, 220], [740, 325, 10], "#D0C2A4"),
    piece("east_wall", [900, 0, 220], [80, 325, 10], "#D0C2A4"),
    piece("header", [760, 230, 220], [140, 95, 10], "#D0C2A4"),
    piece("jamb_left", [760, 0, 220], [6, 224, 10], "#7E7C64"),
    piece("jamb_right", [894, 0, 220], [6, 224, 10], "#7E7C64"),
    piece("lintel", [760, 224, 220], [140, 6, 10], "#7E7C64"),
    piece("sales_kick", [20, 0, 230], [740, 12, 2], "#9A927B"),
  ],
});

export default model({
  key: "fresh",
  partitions: [
    { name: "shell", priority: 0 },
    { name: "fixtures", priority: 10 },
    { name: "stock", priority: 20 },
    { name: "exterior", priority: 30 },
    { name: "roof", priority: 40 },
    { name: "rooftop_equipment", priority: 50 },
  ],
  partition: "shell",
  children: [
    { key: "ground", use: floor, partition: "shell" },
    { key: "frontage", use: frontage, partition: "shell" },
    { key: "service_elevation", use: rear, partition: "shell" },
    { key: "west", use: sideWest, partition: "shell" },
    {
      key: "east",
      use: sideEast,
      positionCm: [1000, 0, 780],
      quarterTurns: [0, 2, 0],
      partition: "shell",
    },
    { key: "stockroom", use: partitionWall, partition: "shell" },
    ...[300, 500].flatMap((x, run) =>
      [350, 450].map((z, bay) => ({
        key: `gondola_${run}_${bay}`,
        use: aisleBay(run, bay),
        positionCm: at(x, 0, z + 100),
        quarterTurns: at(0, 1, 0),
        partitionMap: stockMap,
      })),
    ),
    ...[350, 450].map((z) => ({
      key: `wall_${z}`,
      use: wallBay,
      positionCm: at(20, 0, z + 100),
      quarterTurns: at(0, 1, 0),
      partitionMap: stockMap,
    })),
    ...[100, 255, 410].map((x) => ({
      key: `reserve_${x}`,
      use: reserveRack,
      positionCm: at(x, 0, 20),
      partitionMap: stockMap,
    })),
    {
      key: "staging",
      use: stagedPallet,
      positionCm: [620, 0, 25],
      partitionMap: stockMap,
    },
    {
      key: "produce",
      use: produceTable,
      positionCm: [100, 0, 580],
      partitionMap: stockMap,
    },
    {
      key: "window_display",
      use: windowDisplay,
      positionCm: [335, 0, 777],
      quarterTurns: [0, 2, 0],
      partitionMap: stockMap,
    },
    {
      key: "checkout",
      use: checkout,
      positionCm: [500, 0, 650],
      partition: "fixtures",
    },
    {
      key: "chilled_dairy",
      use: coldCase("DAIRY", "#679080"),
      positionCm: [980, 0, 350],
      quarterTurns: [0, 3, 0],
      partitionMap: stockMap,
    },
    {
      key: "chilled_drinks",
      use: coldCase("CHILLED", "#A96B53"),
      positionCm: [980, 0, 450],
      quarterTurns: [0, 3, 0],
      partitionMap: stockMap,
    },
    { key: "street", use: exterior, partition: "exterior" },
    { key: "roof", use: roof, partition: "roof" },
    {
      key: "condenser",
      use: "model.hvac.condenser",
      positionCm: [600, 345, 150],
      partition: "rooftop_equipment",
    },
    {
      key: "cowl",
      use: "model.hvac.cowl",
      positionCm: [390, 345, 190],
      partition: "rooftop_equipment",
    },
  ],
  pieces: [
    piece("front_west_return", [0, 0, 780], [20, 325, 20], "#E2CFAC"),
    piece("front_east_return", [980, 0, 780], [20, 325, 20], "#E2CFAC"),
  ],
});
