// Deterministic candidate selection over an ordered eligible list with an explicit seed.

import type { Picker } from "../../author/physical";
import { Xorshift32 } from "../rng";
import { AuthoringError } from "../types";

export type SelectMode = "first" | "uniform" | "weighted";

export interface SelectSpec {
  readonly mode?: SelectMode;
  readonly seed?: number;
  /** Nonnegative finite weights, one per eligible item (weighted mode). */
  readonly weights?: readonly number[];
}

/** Validate weights: finite, non-negative, positive total, matching the item count. */
export function checkWeights(weights: readonly number[], n: number): number {
  if (weights.length !== n)
    throw new AuthoringError(
      "selection.bad-weights",
      `expected ${n} weights, got ${weights.length}`,
    );
  let total = 0;
  for (const w of weights) {
    if (typeof w !== "number" || !Number.isFinite(w) || w < 0)
      throw new AuthoringError(
        "selection.bad-weights",
        `weights must be finite and non-negative; got ${String(w)}`,
      );
    total += w;
  }
  if (!(total > 0))
    throw new AuthoringError(
      "selection.bad-weights",
      "weights must have a positive total",
    );
  return total;
}

/** A stateful selector: one deterministic draw per call, in call order. */
export class Selector {
  private readonly rng: Xorshift32 | null;
  constructor(
    private readonly n: number,
    readonly spec: SelectSpec = {},
    shared?: Xorshift32,
  ) {
    if (!(Number.isSafeInteger(n) && n >= 0))
      throw new AuthoringError(
        "selection.bad-count",
        "eligible count must be a non-negative integer",
      );
    const mode = spec.mode ?? "first";
    if (mode === "weighted") checkWeights(spec.weights ?? [], n);
    if (
      (mode === "uniform" || mode === "weighted") &&
      spec.seed === undefined &&
      !shared
    )
      throw new AuthoringError(
        "selection.no-seed",
        `'${mode}' selection needs an explicit seed`,
      );
    this.rng =
      mode === "first" ? null : (shared ?? new Xorshift32(spec.seed as number));
  }
  /** Index of the next selected item; -1 when there are no eligible items. */
  pick(): number {
    if (this.n === 0) return -1;
    const mode = this.spec.mode ?? "first";
    if (mode === "first" || !this.rng) return 0;
    if (mode === "uniform") return this.rng.index(this.n);
    const w = this.spec.weights as readonly number[];
    const total = w.reduce((a, b) => a + b, 0);
    const sample = this.rng.unit() * total;
    let cum = 0;
    for (let i = 0; i < w.length; i++) {
      cum += w[i] as number;
      if (cum > sample) return i;
    }
    // Floating-point guard: last item with positive weight.
    for (let i = w.length - 1; i >= 0; i--) if ((w[i] as number) > 0) return i;
    return -1;
  }
}

/** Draw `count` times; each draw is repeated `groupSize` times (whole groups of one kind). */
class GroupedPicker {
  private left = 0;
  private current = -1;
  constructor(
    private readonly base: Selector,
    private readonly groupSize: number,
  ) {}
  pick(): number {
    if (this.left === 0) {
      this.current = this.base.pick();
      this.left = this.groupSize;
    }
    this.left--;
    return this.current;
  }
}

const weightsOf = (
  o: Record<string, unknown>,
): readonly number[] | undefined =>
  Array.isArray(o.weights) ? (o.weights as number[]) : undefined;

/** selection.uniform: equal probability, explicit seed. */
export const uniformSelection = (
  n: number,
  o: Record<string, unknown>,
): Picker => new Selector(n, { mode: "uniform", seed: o.seed as number });
/** selection.weighted: probability proportional to non-negative weights, explicit seed. */
export const weightedSelection = (
  n: number,
  o: Record<string, unknown>,
): Picker =>
  new Selector(n, {
    mode: "weighted",
    seed: o.seed as number,
    weights: weightsOf(o) ?? [],
  });
/**
 * selection.grouped: one draw (uniform, or weighted when weights are given) is used for
 * `group_size` consecutive placements, so a whole group shares one candidate.
 */
export const groupedSelection = (
  n: number,
  o: Record<string, unknown>,
): Picker => {
  const size = (o.group_size as number | undefined) ?? 1;
  if (!Number.isSafeInteger(size) || size < 1)
    throw new AuthoringError(
      "selection.bad-group",
      `group_size must be a positive integer; got ${String(size)}`,
    );
  const w = weightsOf(o);
  return new GroupedPicker(
    new Selector(n, {
      mode: w ? "weighted" : "uniform",
      seed: o.seed as number,
      ...(w ? { weights: w } : {}),
    }),
    size,
  );
};

/** `count` independent selections. */
export function selectMany(
  n: number,
  count: number,
  spec: SelectSpec,
): number[] {
  const s = new Selector(n, spec);
  return Array.from({ length: count }, () => s.pick());
}

/** One kind per group, repeated for every member of the group (kind fixed for the group). */
export function selectGrouped(
  n: number,
  groups: number,
  spec: SelectSpec,
): number[] {
  return selectMany(n, groups, spec);
}
