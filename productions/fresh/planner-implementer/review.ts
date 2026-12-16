import { model } from "ai-sprite-asset-bench/author";
import {
  chilledBay,
  gondolaRow,
  produce,
  rearCoolerSchedules,
  stockedCheckout,
  stockedPromotion,
} from "./assortment";

export const pantryBay = model({
  key: "pantry_run",
  children: gondolaRow("a").map((use, i) => ({
    key: `bay_${i}`,
    use,
    positionCm: [100 * i, 0, 0],
  })),
});
export const coldBay = chilledBay(
  "chilled_bay",
  "model.refrigerated_merchandiser",
  rearCoolerSchedules[2],
  426,
);
export const produceDisplay = produce;
export const checkoutDetail = stockedCheckout;
export const promotionDetail = model({
  key: "promotion_detail",
  children: [
    {
      key: "display",
      use: stockedPromotion,
      orientation: { up: "+y", front: "-x" },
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
