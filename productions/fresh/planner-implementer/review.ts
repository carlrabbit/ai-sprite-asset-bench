import { model } from "ai-sprite-asset-bench/author";
import {
  cereal,
  chilled,
  gondolaStocked,
  preserve,
  produce,
  singleStocked,
} from "./assortment";

export const pantryBay = gondolaStocked(
  "pantry_bay",
  preserve(100),
  cereal(200),
);
export const chilledBay = singleStocked(
  "chilled_bay",
  "model.refrigerated_merchandiser",
  chilled(400, 0),
);
export const produceDisplay = produce;
export const checkoutDetail = model({
  key: "checkout_detail",
  children: [
    { key: "counter", use: "model.checkout_counter" },
    {
      key: "bagging",
      use: "model.bagging_table",
      orientation: { up: "+y", front: "+x" },
      positionCm: [65, 0, 0],
    },
  ],
});

export const packageFacings = model({
  key: "package_facings",
  children: [
    { key: "milk", use: "model.gable_carton" },
    { key: "bottle", use: "model.capped_drink_bottle", positionCm: [13, 0, 0] },
    {
      key: "bottle_variant",
      use: "model.capped_drink_bottle",
      parameters: { accent: "#587B68", label: "#E6B668" },
      positionCm: [26, 0, 0],
    },
    { key: "cereal", use: "model.cereal_box", positionCm: [39, 0, 0] },
    { key: "can", use: "model.container.drink_can", positionCm: [60, 0, 0] },
    { key: "tray", use: "model.chilled_food_tray", positionCm: [73, 0, 0] },
  ],
});
