// The framework's reusable operation algorithms, for library operation and model definitions:
// `import { ... } from "ai-sprite-asset-bench/author/operations"`.

export { EFFECTS } from "../authoring/effects";
export {
  enclosure,
  frame,
  shelving,
  slab,
  wall,
} from "../authoring/ops/construct";
export {
  boundaryPlacement,
  gridPlacement,
  linearPlacement,
  seededPlacement,
  supportedPlacement,
} from "../authoring/ops/placement";
export {
  groupedSelection,
  uniformSelection,
  weightedSelection,
} from "../authoring/ops/selection";
