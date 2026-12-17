// FRESH neighborhood grocery, 10 x 8 m. The assembly places the building, its openings and
// fittings, the interior and the street; each render partition is one removable or layerable group.
import { model } from "ai-sprite-asset-bench/author";
import { stripedAwning } from "../../../library/model/awning/model";
import { bench } from "../../../library/model/bench/model";
import { glazedWindow } from "../../../library/model/glazed_window/model";
import { hingedDoor } from "../../../library/model/hinged_door/model";
import { pallet } from "../../../library/model/pallet/model";
import { planter } from "../../../library/model/planter/model";
import { produceStand } from "../../../library/model/produce_stand/model";
import { slidingEntrance } from "../../../library/model/sliding_entrance/model";
import { wasteBin } from "../../../library/model/waste_bin/model";
import {
  chalkBoard,
  deliverySign,
  downpipe,
  freshSign,
  handTruck,
  meterBox,
  wallLamp,
} from "./facade";
import { interior } from "./interior";
import { roof, roofPlant } from "./roof";
import { exteriorWall, partitionWall } from "./shell";
import { apron, floor, HALF_D, HALF_W, pavement, WALL } from "./site";
import { apples, cargo, citrus, stock } from "./stock";

/** Opening in a wall's own frame: `x` from the wall's left end seen from outside. */
const opening = (id: string, x: number, y: number, w: number, h: number) => ({
  id,
  min_cm: [x, y],
  size_cm: [w, h],
});
/** Front wall frame: local x = world x + HALF_W. Back wall: local x = HALF_W - world x. */
const front = (worldX: number) => worldX + HALF_W;
const back = (worldX: number) => HALF_W - worldX;
/** Side walls span between the front and back walls. */
const SIDE_SPAN = 2 * (HALF_D - WALL);
const right = (worldZ: number) => HALF_D - WALL - worldZ;
const left = (worldZ: number) => HALF_D - WALL + worldZ;

export default model({
  key: "fresh",
  partitions: [
    { name: "ground", priority: 0 },
    { name: "shell", priority: 1 },
    { name: "openings", priority: 2 },
    { name: "facade", priority: 3 },
    { name: "fixtures", priority: 4 },
    { name: "stock", priority: 5 },
    { name: "props", priority: 6 },
    { name: "roof", priority: 7 },
    { name: "roof_plant", priority: 8 },
  ],
  partition: "shell",
  intent: { purpose: "static neighborhood grocery shop FRESH" },
  children: [
    { key: "floor", use: floor, partition: "ground" },
    { key: "pavement", use: pavement, partition: "ground" },
    { key: "apron", use: apron, partition: "ground" },

    // ---- shell -------------------------------------------------------------------------------
    {
      key: "wall_front",
      use: exteriorWall,
      parameters: {
        width_cm: 2 * HALF_W,
        corners: true,
        grain: 2,
        openings: [
          opening("window_a", front(-430), 60, 190, 185),
          opening("window_b", front(-210), 60, 190, 185),
          opening("entrance", front(40), 0, 240, 235),
          opening("window_c", front(310), 60, 140, 185),
        ],
      },
      positionCm: [-HALF_W, 0, HALF_D - WALL],
      partition: "shell",
    },
    {
      key: "wall_back",
      use: exteriorWall,
      parameters: {
        width_cm: 2 * HALF_W,
        corners: true,
        grain: 3,
        openings: [
          opening("delivery", back(280), 0, 120, 220),
          opening("stock_window", back(440), 200, 100, 70),
        ],
      },
      quarterTurns: [0, 2, 0],
      positionCm: [HALF_W, 0, -(HALF_D - WALL)],
      partition: "shell",
    },
    {
      key: "wall_right",
      use: exteriorWall,
      parameters: {
        width_cm: SIDE_SPAN,
        grain: 4,
        openings: [
          opening("till_window", right(270), 190, 120, 80),
          opening("aisle_window", right(80), 210, 160, 80),
        ],
      },
      quarterTurns: [0, 1, 0],
      positionCm: [HALF_W - WALL, 0, HALF_D - WALL],
      partition: "shell",
    },
    {
      key: "wall_left",
      use: exteriorWall,
      parameters: {
        width_cm: SIDE_SPAN,
        grain: 5,
        openings: [
          opening("high_a", left(-150), 215, 130, 80),
          opening("high_b", left(40), 215, 130, 80),
        ],
      },
      quarterTurns: [0, 3, 0],
      positionCm: [-(HALF_W - WALL), 0, -(HALF_D - WALL)],
      partition: "shell",
    },
    {
      key: "stockroom_front",
      use: partitionWall,
      parameters: {
        width_cm: 370,
        openings: [opening("staff", 60, 0, 100, 215)],
      },
      positionCm: [110, 0, -130],
      partition: "shell",
    },
    {
      key: "stockroom_side",
      use: partitionWall,
      parameters: { width_cm: 250 },
      quarterTurns: [0, 1, 0],
      positionCm: [110, 0, -130],
      partition: "shell",
    },

    // ---- openings ----------------------------------------------------------------------------
    {
      key: "window_a",
      use: glazedWindow,
      parameters: { width_cm: 190, height_cm: 185 },
      positionCm: [-430, 60, HALF_D - 10],
      partition: "openings",
    },
    {
      key: "window_b",
      use: glazedWindow,
      parameters: { width_cm: 190, height_cm: 185 },
      positionCm: [-210, 60, HALF_D - 10],
      partition: "openings",
    },
    {
      key: "window_c",
      use: glazedWindow,
      parameters: { width_cm: 140, height_cm: 185 },
      positionCm: [310, 60, HALF_D - 10],
      partition: "openings",
    },
    {
      key: "entrance",
      use: slidingEntrance,
      positionCm: [40, 0, HALF_D - 16],
      partition: "openings",
    },
    {
      key: "till_window",
      use: glazedWindow,
      parameters: { width_cm: 120, height_cm: 80 },
      quarterTurns: [0, 1, 0],
      positionCm: [HALF_W - 10, 190, 270],
      partition: "openings",
    },
    {
      key: "aisle_window",
      use: glazedWindow,
      parameters: { width_cm: 160, height_cm: 80 },
      quarterTurns: [0, 1, 0],
      positionCm: [HALF_W - 10, 210, 80],
      partition: "openings",
    },
    {
      key: "high_a",
      use: glazedWindow,
      parameters: { width_cm: 130, height_cm: 80 },
      quarterTurns: [0, 3, 0],
      positionCm: [-(HALF_W - 10), 215, -150],
      partition: "openings",
    },
    {
      key: "high_b",
      use: glazedWindow,
      parameters: { width_cm: 130, height_cm: 80 },
      quarterTurns: [0, 3, 0],
      positionCm: [-(HALF_W - 10), 215, 40],
      partition: "openings",
    },
    {
      key: "stock_window",
      use: glazedWindow,
      parameters: { width_cm: 100, height_cm: 70, lights: 1 },
      quarterTurns: [0, 2, 0],
      positionCm: [440, 200, -(HALF_D - 10)],
      partition: "openings",
    },
    {
      key: "staff_door",
      use: hingedDoor,
      parameters: {
        width_cm: 100,
        height_cm: 215,
        depth_cm: 10,
        state: "open_back",
        label: "STAFF",
      },
      positionCm: [170, 0, -130],
      partition: "openings",
    },
    {
      key: "delivery_door",
      use: hingedDoor,
      parameters: {
        width_cm: 120,
        height_cm: 220,
        depth_cm: 20,
        state: "open_back",
        label: "STOCK",
        leaf_color: "#3F6B55",
      },
      positionCm: [160, 0, -HALF_D],
      partition: "openings",
    },

    // ---- facade ------------------------------------------------------------------------------
    {
      key: "sign",
      use: freshSign,
      positionCm: [0, 266, HALF_D],
      partition: "facade",
    },
    {
      key: "awning_windows",
      use: stripedAwning,
      parameters: { width_cm: 460 },
      positionCm: [-460, 232, HALF_D],
      partition: "facade",
    },
    {
      key: "awning_till",
      use: stripedAwning,
      parameters: { width_cm: 160 },
      positionCm: [300, 232, HALF_D],
      partition: "facade",
    },
    {
      key: "lamp_left",
      use: wallLamp,
      positionCm: [13, 195, HALF_D],
      partition: "facade",
    },
    {
      key: "lamp_right",
      use: wallLamp,
      positionCm: [283, 195, HALF_D],
      partition: "facade",
    },
    {
      key: "delivery_sign",
      use: deliverySign,
      quarterTurns: [0, 2, 0],
      positionCm: [285, 232, -HALF_D],
      partition: "facade",
    },
    {
      key: "delivery_lamp",
      use: wallLamp,
      quarterTurns: [0, 2, 0],
      positionCm: [320, 180, -HALF_D],
      partition: "facade",
    },
    {
      key: "downpipe_front",
      use: downpipe,
      positionCm: [HALF_W - 18, 0, HALF_D],
      partition: "facade",
    },
    {
      key: "downpipe_back",
      use: downpipe,
      quarterTurns: [0, 2, 0],
      positionCm: [-(HALF_W - 18), 0, -HALF_D],
      partition: "facade",
    },
    {
      key: "meter",
      use: meterBox,
      quarterTurns: [0, 1, 0],
      positionCm: [HALF_W, 70, -200],
      partition: "facade",
    },

    // ---- interior ----------------------------------------------------------------------------
    ...interior(),

    // ---- street and service yard -------------------------------------------------------------
    {
      key: "bench",
      use: bench,
      positionCm: [-440, 0, 430],
      partition: "props",
    },
    {
      key: "planter_left",
      use: planter,
      positionCm: [-12, 0, 412],
      partition: "props",
    },
    {
      key: "planter_right",
      use: planter,
      parameters: { bloom_color: "#D8577A" },
      positionCm: [288, 0, 412],
      partition: "props",
    },
    {
      key: "street_stand",
      use: produceStand,
      parameters: { sign: "LOCAL" },
      positionCm: [-240, 0, 418],
      partition: "props",
    },
    stock("street_stand", "front_deck", 160, citrus, 800, { gap: 3 }),
    stock("street_stand", "rear_deck", 160, apples, 801, { gap: 3 }),
    {
      key: "board",
      use: chalkBoard,
      positionCm: [-50, 0, 500],
      partition: "props",
    },
    {
      key: "bin_general",
      use: wasteBin,
      positionCm: [420, 0, 420],
      partition: "props",
    },
    {
      key: "bin_recycle",
      use: wasteBin,
      parameters: { body_color: "#2F5E8C", lid_color: "#1F3F60", label: "CAN" },
      positionCm: [472, 0, 420],
      partition: "props",
    },
    {
      key: "yard_bin_card",
      use: wasteBin,
      parameters: {
        width_cm: 70,
        height_cm: 115,
        body_color: "#2F5E8C",
        lid_color: "#1F3F60",
        label: "PAPER",
      },
      quarterTurns: [0, 2, 0],
      positionCm: [135, 0, -420],
      partition: "props",
    },
    {
      key: "yard_bin_waste",
      use: wasteBin,
      parameters: { width_cm: 70, height_cm: 115, label: "WASTE" },
      quarterTurns: [0, 2, 0],
      positionCm: [135, 0, -500],
      partition: "props",
    },
    {
      key: "yard_pallet",
      use: pallet,
      positionCm: [310, 0, -550],
      partition: "props",
    },
    stock("yard_pallet", "deck", 120, cargo, 802, { gap: 0, count: 5 }),
    {
      key: "yard_pallet_empty_a",
      use: pallet,
      orientation: { up: "+y", front: "+x" },
      positionCm: [435, 0, -430],
      partition: "props",
    },
    {
      key: "yard_pallet_empty_b",
      use: pallet,
      orientation: { up: "+y", front: "+x" },
      positionCm: [435, 14, -430],
      partition: "props",
    },
    {
      key: "hand_truck",
      use: handTruck,
      quarterTurns: [0, 1, 0],
      positionCm: [285, 0, -400],
      partition: "props",
    },

    // ---- roof --------------------------------------------------------------------------------
    { key: "roof", use: roof, partition: "roof" },
    { key: "roof_plant", use: roofPlant, partition: "roof_plant" },
  ],
});
