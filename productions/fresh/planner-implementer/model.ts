// FRESH production entry. Select with --spec productions/fresh/planner-implementer/model.ts#fresh.
// The full store and its roof-off and roof-only variants share one component list, filtered by partition,
// so the same geometry and origin register in every export.
import { model } from "ai-sprite-asset-bench/author";
import { allChildren, partitions } from "./layout";

export const fresh = model({
  key: "fresh",
  partition: "ground",
  partitions,
  children: allChildren,
});

/** Roof and rooftop equipment removed; the interior is visible from above. */
export const freshRoofOff = model({
  key: "fresh_roof_off",
  partition: "ground",
  partitions,
  children: allChildren.filter(
    (ch) => ch.partition !== "roof" && ch.partition !== "rooftop_equipment",
  ),
});

/** Roof retained, rooftop equipment removed. */
export const freshRoofOnly = model({
  key: "fresh_roof_without_equipment",
  partition: "ground",
  partitions,
  children: allChildren.filter((ch) => ch.partition !== "rooftop_equipment"),
});

export default fresh;
