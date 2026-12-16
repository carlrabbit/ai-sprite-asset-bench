// FRESH assortment: which products stand on which tiers, with reviewed visible densities.
// Production-local. Products are catalog references (library/model), so each family keeps its own source.
// Counts are intended visible density for this shop, not a quota: supported population places them deterministically
// on the actual support volume, and any shortfall is reported by the placement explanation.
//
// Visible variation is chosen by index, not by the selection seed: each tier holds one candidate, picked from its
// family by bay (or crate) and tier index modulo the family length. Adjacent bays and alternate tiers therefore
// change colour deliberately, and a tier never mixes families. The seed only decides which of the one candidate
// occupies a single-candidate population, so it has no visual effect here.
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

/** The family member for an index: a single-candidate array, so a tier shows exactly one variant. */
const pick = (
  family: readonly CandidateInput[],
  index: number,
): CandidateInput[] => [family[index % family.length] as CandidateInput];

/** Distinct seed per bay and tier, so each population's selection is reproducible on its own. */
const seedOf = (bay: number, t: number): number => 1000 + 10 * bay + t;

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
// Rows start at the outward support edge. `bay` selects variants: the same recipe in successive bays shows
// different colours, and within a bay the tiers alternate families.
export const preserve = (bay: number): Tier[] => [
  tier(2, seedOf(bay, 0), ...pick(shipping, bay)),
  tier(15, seedOf(bay, 1), ...pick(cans, bay)),
  tier(15, seedOf(bay, 2), ...pick(bottles, bay)),
  tier(13, seedOf(bay, 3), ...pick(cans, bay + 1)),
];
export const cereal = (bay: number): Tier[] => [
  tier(8, seedOf(bay, 0), ...pick(boxes, bay)),
  tier(10, seedOf(bay, 1), ...pick(boxes, bay + 1)),
  tier(9, seedOf(bay, 2), ...pick(boxes, bay)),
  tier(12, seedOf(bay, 3), ...pick(cans, bay + 2)),
];
export const bakery = (bay: number): Tier[] => [
  tier(6, seedOf(bay, 0), loaf),
  tier(6, seedOf(bay, 1), loaf),
  tier(9, seedOf(bay, 2), ...pick(boxes, bay + 1)),
  tier(6, seedOf(bay, 3), loaf),
];
export const beverage = (bay: number): Tier[] => [
  tier(15, seedOf(bay, 0), ...pick(juice, bay)),
  tier(16, seedOf(bay, 1), ...pick(bottles, bay)),
  tier(15, seedOf(bay, 2), ...pick(juice, bay + 1)),
  tier(14, seedOf(bay, 3), ...pick(cans, bay)),
];
export const wallStock = (bay: number): Tier[] => [
  tier(2, seedOf(bay, 0), ...pick(shipping, bay)),
  tier(12, seedOf(bay, 1), ...pick(cans, bay + 1)),
  tier(10, seedOf(bay, 2), ...pick(boxes, bay)),
  tier(10, seedOf(bay, 3), ...pick(boxes, bay + 1)),
  tier(8, seedOf(bay, 4), ...pick(cans, bay + 2)),
];
/** Refrigerated tiers: trays at the ends, cartons and bottles between. `variant` 0 starts with milk, 1 with juice. */
export const chilled = (bay: number, variant: number): Tier[] => {
  const dairy = variant === 0 ? milk : juice;
  return [
    tier(8, seedOf(bay, 0), ...pick(trays, bay)),
    tier(16, seedOf(bay, 1), ...pick(dairy, bay)),
    // Tier 3 clear height is 24 cm: cartons fit, tall bottles do not.
    tier(
      15,
      seedOf(bay, 2),
      ...(variant === 0 ? pick(milk, bay + 1) : pick(bottles, bay)),
    ),
    tier(12, seedOf(bay, 3), ...pick(dairy, bay + 1)),
    tier(8, seedOf(bay, 4), ...pick(trays, bay + 1)),
  ];
};
export const reserve = (): Tier[] => [
  tier(3, 701, ...pick(shipping, 0)),
  tier(3, 702, ...pick(shipping, 1)),
  tier(3, 703, ...pick(shipping, 0)),
  tier(2, 704, ...pick(shipping, 1)),
];

/** Produce for the table and the outdoor stand: intrinsic round fruit, potato, lettuce and carrots. */
const apple = (skin: string) => c("model.goods.apple", { skin });
const orange = (skin: string) => c("model.goods.orange", { skin });
/** Red apples: the first table crate and the left stand crate. */
export const appleTier = tier(14, 601, apple("#B84937"));
/** Orange fruit: the second table crate and the right stand crate. */
export const orangeTier = tier(14, 602, orange("#E6A047"));
export const fruits: Tier[] = [
  appleTier,
  orangeTier,
  tier(10, 603, c("model.goods.potato")),
  tier(6, 604, c("model.goods.lettuce")),
  tier(6, 605, c("model.goods.carrot")),
  // Back-bin crate of green-gold apples, a different variety from the red crate.
  tier(12, 606, apple("#A8AC57")),
];
