import { model } from "ai-sprite-asset-bench/author";

/** A small retail crate: one brick-red carton. */
export const goodsCrate = model({
  key: "goods_crate",
  pieces: [
    { key: "body", sizeCm: [20, 15, 10], material: "material.brick_red" },
  ],
  intent: { purpose: "stock item displayed on a shelf" },
});
