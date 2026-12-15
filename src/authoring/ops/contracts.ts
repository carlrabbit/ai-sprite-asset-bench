// Kind-specific operation interfaces. A reusable operation is selected by its canonical manifest
// id; the registry resolves that manifest's `implementation` and the resolver binds typed
// parameters from the manifest before invoking it. There is no universal callable interface.

import type { Grid } from "../effects";
import type { ComponentGeometry } from "../types";
import type { PlaceCommon, PlaceResult } from "./placement";

/** One deterministic draw per call, in call order (-1 when there is nothing eligible). */
export interface Picker {
  pick(): number;
}

export interface OperationFn {
  /** Physical construction: bound parameters -> geometry, regions and properties. */
  construction: (params: Record<string, unknown>) => ComponentGeometry;
  /**
   * Placement: operation-specific *context* (region, resolved candidates, reservations,
   * orientations, count, selector) is separate from the configurable *options* bound from the manifest.
   */
  placement: (
    context: PlaceCommon,
    options: Record<string, unknown>,
  ) => PlaceResult;
  /** Selection: a picker over `n` eligible candidates configured by bound options. */
  selection: (n: number, options: Record<string, unknown>) => Picker;
  /** Surface detailing: writes into the prepared effect grid of its region; `at` labels diagnostics. */
  detailing: (
    grid: Grid,
    parameters: Record<string, unknown>,
    at: string,
  ) => unknown;
}
export type OperationKind = keyof OperationFn;
