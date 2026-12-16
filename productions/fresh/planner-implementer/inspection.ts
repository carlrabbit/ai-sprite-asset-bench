// Inspection-only selections for review evidence. These are not the publication target: the package is
// `fresh` with the common profile. Each export isolates one fixture or product group so that its
// stock, supports and surface detail can be checked at a useful scale.
import { model } from "ai-sprite-asset-bench/author";
import { cereal, chilled, preserve } from "./assortment";
import { checkout, cooler } from "./fixtures";
import { gondolaStocked, produce, singleStocked } from "./layout";

/** Stocked double-faced gondola bay with its west (preserve) and east (cereal) faces. */
export const gondolaDetail = gondolaStocked(
  "gondola_detail",
  preserve(100),
  cereal(200),
);

/** Refrigerated merchandiser with chilled trays, cartons and bottles on five tiers. */
export const coolerDetail = singleStocked(
  "cooler_detail",
  cooler,
  chilled(400, 0),
);

/** Produce table with its six loaded crates, exactly as placed in the store. */
export const produceDetail = produce;

/** Checkout counter in isolation: belt, scanner, register and card reader. */
export const checkoutDetail = checkout;

/** Representative manufactured goods in one row, at intrinsic 1 cm detail. */
export const productRow = model({
  key: "product_row",
  children: [
    { key: "carton", use: "model.container.carton", positionCm: [0, 0, 0] },
    { key: "bottle", use: "model.container.bottle", positionCm: [20, 0, 0] },
    { key: "cereal", use: "model.goods.cereal_box", positionCm: [40, 0, 0] },
    { key: "can", use: "model.container.drink_can", positionCm: [62, 0, 0] },
    { key: "apple", use: "model.goods.apple", positionCm: [82, 0, 0] },
    { key: "orange", use: "model.goods.orange", positionCm: [98, 0, 0] },
    { key: "carrot", use: "model.goods.carrot", positionCm: [113, 0, 0] },
    { key: "loaf", use: "model.goods.loaf", positionCm: [130, 0, 0] },
    { key: "tray", use: "model.goods.chilled_tray", positionCm: [154, 0, 0] },
    {
      key: "case",
      use: "model.container.shipping_case",
      positionCm: [176, 0, 0],
    },
  ],
});
