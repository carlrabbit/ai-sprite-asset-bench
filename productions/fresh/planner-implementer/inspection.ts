// Inspection-only selections for review evidence. These are not the publication target: the package is
// `fresh` with the common profile. Each export isolates one fixture or product group so that its
// stock, supports and surface detail can be checked at a useful scale.
import { model } from "ai-sprite-asset-bench/author";
import { cereal, chilled, preserve } from "./assortment";
import { bagging, checkout } from "./fixtures";
import { gondolaStocked, produce, singleStocked } from "./layout";

const OPEN_COOLER = "model.fixture.open_cooler";

/** Stocked double-faced gondola bay with its west (preserve) and east (cereal) faces. */
export const gondolaDetail = gondolaStocked(
  "gondola_detail",
  preserve(0),
  cereal(0),
);

/** Refrigerated merchandiser with chilled trays, cartons and bottles on five tiers. */
export const coolerDetail = singleStocked(
  "cooler_detail",
  OPEN_COOLER,
  chilled(0, 0),
);

/** Produce table with its six loaded crates, exactly as placed in the store. */
export const produceDetail = produce;

/**
 * Checkout counter with the bagging table, in the store's own relative placement: the counter stays at its
 * store origin and the bagging table sits 85 cm east and 65 cm south of it, leaving the cashier's working strip.
 */
export const checkoutDetail = model({
  key: "checkout_detail",
  children: [
    {
      key: "checkout",
      use: checkout,
      positionCm: [0, 0, 0],
      orientation: { up: "+y", front: "-x" },
    },
    { key: "bagging", use: bagging, positionCm: [85, 0, 65] },
  ],
});

/** Rooftop condenser in isolation: the fan on the top face and the grille casing. */
export const condenserDetail = model({
  key: "condenser_detail",
  children: [
    {
      key: "condenser",
      use: "model.appliance.condenser",
      positionCm: [0, 0, 0],
    },
  ],
});

/** Representative manufactured goods in one row, at intrinsic 1 cm detail, all standing on the same line. */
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

/** Two drink cans with identical bodies and different label colours: same geometry, different label effect. */
export const canLabelPair = model({
  key: "can_label_pair",
  children: [
    {
      key: "label_cream",
      use: "model.container.drink_can",
      parameters: { body_color: "#A0A75A", label_color: "#F2D8A5", mark: "P" },
      positionCm: [0, 0, 0],
    },
    {
      key: "label_red",
      use: "model.container.drink_can",
      parameters: { body_color: "#A0A75A", label_color: "#B64938", mark: "P" },
      positionCm: [20, 0, 0],
    },
  ],
});
