// Bounded settle loop for static alignment: measure how far the frames a plan used are from the
// frames the editor evaluated, re-plan and apply while they differ, and decide the outcome from the
// measurement of the state that is actually returned (including after the last permitted step).

export type SettleResult =
  | {
      readonly status: "settled";
      readonly residual: number;
      readonly steps: number;
    }
  | {
      readonly status: "unconverged";
      readonly residual: number;
      readonly steps: number;
    }
  | {
      readonly status: "unplannable";
      readonly residual: number;
      readonly steps: number;
    };

/**
 * `measure()` returns the discrepancy of the current applied state; `step()` re-plans from it and
 * applies the new plan, returning false when no new plan could be made. At most `maxSteps` steps
 * are applied and the state after the last one is measured too.
 */
export function settleLoop(
  maxSteps: number,
  eps: number,
  measure: () => number,
  step: () => boolean,
): SettleResult {
  let steps = 0;
  for (;;) {
    const residual = measure();
    if (residual <= eps) return { status: "settled", residual, steps };
    if (steps >= maxSteps) return { status: "unconverged", residual, steps };
    if (!step()) return { status: "unplannable", residual, steps };
    steps++;
  }
}
