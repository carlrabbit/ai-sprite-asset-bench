// The store's assortment (configured library goods) and the helper that stocks a named shelf.
import type { CandidateInput, ChildInput } from "ai-sprite-asset-bench/author";
import { configure } from "ai-sprite-asset-bench/author";
import { bottle } from "../../../library/model/bottle/model";
import { breadLoaf } from "../../../library/model/bread_loaf/model";
import { drinkCan } from "../../../library/model/drink_can/model";
import { jar } from "../../../library/model/jar/model";
import { produceCrate } from "../../../library/model/produce_crate/model";
import { retailCarton } from "../../../library/model/retail_carton/model";
import { shippingCarton } from "../../../library/model/shipping_carton/model";

/** One shelf family: interchangeable candidates of one footprint width. */
export interface Family {
  readonly width: number;
  readonly candidates: readonly CandidateInput[];
}

const family = (
  width: number,
  uses: readonly CandidateInput["use"][],
): Family => ({
  width,
  candidates: uses.map((use) => ({ use })),
});

const carton = (
  size: readonly [number, number, number],
  body_color: string,
  mark: string,
  band_color = "#9B2F24",
) =>
  configure(retailCarton, {
    width_cm: size[0],
    height_cm: size[1],
    depth_cm: size[2],
    body_color,
    band_color,
    mark,
  });

export const cereal = family(16, [
  carton([16, 26, 7], "#D99A2B", "O"),
  carton([16, 26, 7], "#3D7EA6", "C", "#F2C14E"),
  carton([16, 26, 7], "#8E4A86", "M"),
]);
export const snacks = family(14, [
  carton([14, 20, 6], "#C9462F", "K", "#F2C14E"),
  carton([14, 20, 6], "#4F8A4C", "V"),
  carton([14, 20, 6], "#E0B23A", "Z"),
]);
export const pasta = family(10, [
  carton([10, 22, 6], "#2C5C9A", "P"),
  carton([10, 22, 6], "#2E6B50", "R", "#E9C24A"),
]);
export const household = family(18, [
  carton([18, 28, 10], "#2F86B8", "W", "#F4F4F4"),
  carton([18, 28, 10], "#E5E8EA", "A", "#3C9A62"),
  carton([18, 28, 10], "#E8793A", "S", "#2C5C9A"),
]);
export const tissue = family(22, [
  carton([22, 13, 12], "#A9D3DE", "T", "#3D7EA6"),
  carton([22, 13, 12], "#E8C7D4", "T", "#8E4A86"),
]);
export const milk = family(8, [
  configure(retailCarton, {
    width_cm: 8,
    height_cm: 25,
    depth_cm: 8,
    top: "gable",
    body_color: "#F2F3EE",
    label_color: "#4F8FC4",
    band_color: "#4F8FC4",
    ink_color: "#FFFFFF",
    mark: "M",
  }),
  configure(retailCarton, {
    width_cm: 8,
    height_cm: 25,
    depth_cm: 8,
    top: "gable",
    body_color: "#F2F3EE",
    label_color: "#C9462F",
    band_color: "#C9462F",
    ink_color: "#FFFFFF",
    mark: "M",
  }),
]);
export const juice = family(8, [
  configure(retailCarton, {
    width_cm: 8,
    height_cm: 24,
    depth_cm: 8,
    top: "gable",
    body_color: "#F09A2A",
    band_color: "#3E7D3A",
    mark: "J",
  }),
  configure(retailCarton, {
    width_cm: 8,
    height_cm: 24,
    depth_cm: 8,
    top: "gable",
    body_color: "#A93250",
    band_color: "#3E7D3A",
    mark: "J",
  }),
]);
export const soda = family(8, [
  configure(bottle, {
    liquid_color: "#7A2E22",
    label_color: "#D8382E",
    accent_color: "#F4F1E4",
  }),
  configure(bottle, { liquid_color: "#E2913A", label_color: "#F6C445" }),
]);
export const water = family(8, [
  configure(bottle, {
    liquid_color: "#A8D4E6",
    cap_color: "#2F6FB0",
    label_color: "#2F6FB0",
    accent_color: "#FFFFFF",
  }),
  configure(bottle, { liquid_color: "#4E8F5A" }),
]);
export const cans = family(9, [
  configure(drinkCan, { label_color: "#C03020", mark: "K" }),
  configure(drinkCan, {
    body_color: "#2F7A52",
    label_color: "#E9C24A",
    mark: "P",
  }),
  configure(drinkCan, {
    body_color: "#2C5C9A",
    label_color: "#F4EFE2",
    mark: "T",
  }),
]);
export const jars = family(9, [
  configure(jar, { contents_color: "#A8323C" }),
  configure(jar, { contents_color: "#D88A24" }),
  configure(jar, { contents_color: "#5F7F2E" }),
]);
export const bread = family(26, [
  configure(breadLoaf, {}),
  configure(breadLoaf, { crust_color: "#8A5327", crumb_color: "#C89A62" }),
  configure(breadLoaf, { crust_color: "#C9903F", crumb_color: "#F0DBA6" }),
]);
export const apples = family(50, [
  configure(produceCrate, {}),
  configure(produceCrate, { fruit_color: "#79A93A", ripe_color: "#A9C247" }),
]);
export const citrus = family(50, [
  configure(produceCrate, { fruit_color: "#EE8A1E", ripe_color: "#F4A82A" }),
  configure(produceCrate, { fruit_color: "#E8C92F", ripe_color: "#F0DC5A" }),
]);
export const greens = family(50, [
  configure(produceCrate, { fruit_color: "#4F8A35", ripe_color: "#7DB04A" }),
  configure(produceCrate, { fruit_color: "#7A3E78", ripe_color: "#9A5696" }),
]);
export const cargo = family(40, [
  configure(shippingCarton, {}),
  configure(shippingCarton, { card_color: "#A67C4E", grain_seed: 29 }),
]);

export interface Fill {
  /** Items across one row; default: as many as the clear width holds. */
  readonly count?: number;
  readonly rows?: number;
  readonly gap?: number;
}

/** How many items of `width` stand side by side in `clear` cm with `gap` between them. */
export const across = (clear: number, width: number, gap: number): number =>
  Math.floor((clear + gap) / (width + gap));

/**
 * Stock shelf `region` of the earlier child `fixture`. The count is derived from the shelf's clear
 * width and required in full, so a change that no longer fits fails instead of thinning out.
 */
export function stock(
  fixture: string,
  region: string,
  clearWidth: number,
  goods: Family,
  seed: number,
  fill: Fill = {},
): ChildInput {
  const gap = fill.gap ?? 2;
  const count =
    fill.count ?? across(clearWidth, goods.width, gap) * (fill.rows ?? 1);
  return {
    key: `${fixture}_${region}`,
    place: {
      use: "placement.supported_population",
      region: `${fixture}:${region}`,
      candidates: goods.candidates,
      count,
      options: { gap_cm: gap },
      select: { use: "selection.grouped", options: { seed, group_size: 2 } },
      requireAll: true,
    },
    partition: "stock",
  };
}
