// FRESH assortment: which products stand on which tiers, with reviewed visible densities.
// Production-local. Products are catalog references (library/model), so each family keeps its own source.
// Counts are intended visible density for this shop, not a quota: supported population places them deterministically
// on the actual support volume, and any shortfall is reported by the placement explanation.
import type {
  CandidateInput,
  ChildInput,
  ModelRef,
} from "ai-sprite-asset-bench/author";

export type Tier = {
  readonly candidates: readonly CandidateInput[];
  readonly count: number;
  readonly seed: number;
  readonly gap?: number;
};

export const c = (
  use: ModelRef,
  parameters?: Record<string, unknown>,
): CandidateInput => ({ use, parameters });
export const tier = (
  count: number,
  seed: number,
  ...candidates: CandidateInput[]
): Tier => ({ count, seed, candidates });

/** Native supported population on one named support region; rows group by candidate kind. */
export const populate = (key: string, region: string, t: Tier): ChildInput => ({
  key,
  partition: "stock",
  place: {
    use: "placement.supported_population",
    region,
    candidates: t.candidates,
    count: t.count,
    stepCm: 1,
    options: { gap_cm: t.gap ?? 1, inset_u_cm: 1, inset_v_cm: 1, group: "row" },
    select: { use: "selection.uniform", options: { seed: t.seed } },
    requireAll: true,
  },
});

// ---- Product families (library catalog ids, local colour and mark choices) -------------------------

export const cans = [
  c("model.container.drink_can", {
    body_color: "#B64938",
    label_color: "#F2D8A5",
    mark: "T",
  }),
  c("model.container.drink_can", {
    body_color: "#A0A75A",
    label_color: "#F4E6C6",
    mark: "P",
  }),
  c("model.container.drink_can", {
    body_color: "#E1BD6A",
    label_color: "#B64938",
    mark: "B",
  }),
];
export const bottles = [
  c("model.container.bottle", { body: "#526846", accent: "#A84633" }),
  c("model.container.bottle", { body: "#936747", accent: "#587B68" }),
];
export const boxes = [
  c("model.goods.cereal_box", {
    paper: "#E9C07C",
    accent: "#A84B32",
    mark: "O",
  }),
  c("model.goods.cereal_box", {
    paper: "#DDDBBD",
    accent: "#5C8871",
    mark: "W",
  }),
];
export const milk = [
  c("model.container.carton", {
    paper: "#F1E9CD",
    accent: "#638DAD",
    mark: "M",
  }),
  c("model.container.carton", {
    paper: "#F1E9CD",
    accent: "#71956B",
    mark: "M",
  }),
];
export const juice = [
  c("model.container.carton", {
    paper: "#F1E9CD",
    accent: "#D18D40",
    mark: "J",
  }),
  c("model.container.carton", {
    paper: "#F1E9CD",
    accent: "#A84B32",
    mark: "J",
  }),
];
export const trays = [
  c("model.goods.chilled_tray", { contents: "#C88176" }),
  c("model.goods.chilled_tray", { contents: "#D8C6A0" }),
];
export const shipping = [
  c("model.container.shipping_case", { paper: "#AC8B61", mark: "F" }),
  c("model.container.shipping_case", { paper: "#C5AB82", mark: "S" }),
];
export const loaf = c("model.goods.loaf");

// ---- Tier recipes ----------------------------------------------------------------------------------

// Each face has four distinct tiers; top clear height is 20 cm, so no tall cartons or bottles there.
// Rows start at the outward support edge. Families vary across bays, not randomly across the scene.
export const preserve = (s: number): Tier[] => [
  tier(2, s, ...shipping),
  tier(15, s + 1, ...cans),
  tier(15, s + 2, ...bottles),
  tier(13, s + 3, ...cans),
];
export const cereal = (s: number): Tier[] => [
  tier(8, s, ...boxes),
  tier(10, s + 1, ...boxes),
  tier(9, s + 2, ...boxes),
  tier(12, s + 3, ...cans),
];
export const bakery = (s: number): Tier[] => [
  tier(6, s, loaf),
  tier(6, s + 1, loaf),
  tier(9, s + 2, ...boxes),
  tier(6, s + 3, loaf),
];
export const beverage = (s: number): Tier[] => [
  tier(15, s, ...juice),
  tier(16, s + 1, ...bottles),
  tier(15, s + 2, ...juice),
  tier(14, s + 3, ...cans),
];
export const wallStock = (s: number): Tier[] => [
  tier(2, s, ...shipping),
  tier(12, s + 1, ...cans),
  tier(10, s + 2, ...boxes),
  tier(10, s + 3, ...boxes),
  tier(8, s + 4, ...cans),
];
export const chilled = (s: number, variant: number): Tier[] => [
  tier(8, s, ...trays),
  tier(16, s + 1, ...(variant === 0 ? milk : juice)),
  // Tier 3 clear height is 24 cm: cartons fit, tall bottles do not.
  tier(15, s + 2, ...(variant === 0 ? milk : bottles)),
  tier(12, s + 3, ...(variant === 0 ? milk : juice)),
  tier(8, s + 4, ...trays),
];
export const reserve = (): Tier[] => [
  tier(3, 701, ...shipping),
  tier(3, 702, ...shipping),
  tier(3, 703, ...shipping),
  tier(2, 704, ...shipping),
];

/** Produce for the table and the outdoor stand: intrinsic round fruit, potato, lettuce and carrots. */
export const appleTier = tier(
  14,
  601,
  c("model.goods.apple", { skin: "#B84937" }),
  c("model.goods.apple", { skin: "#CF6845" }),
  c("model.goods.apple", { skin: "#8CA755" }),
);
export const orangeTier = tier(
  14,
  602,
  c("model.goods.orange", { skin: "#E6A047" }),
  c("model.goods.orange", { skin: "#E2B55D" }),
);
export const fruits: Tier[] = [
  appleTier,
  orangeTier,
  tier(10, 603, c("model.goods.potato")),
  tier(6, 604, c("model.goods.lettuce")),
  tier(6, 605, c("model.goods.carrot")),
  tier(
    12,
    606,
    c("model.goods.apple", { skin: "#A8AC57" }),
    c("model.goods.apple", { skin: "#D2BA68" }),
  ),
];
