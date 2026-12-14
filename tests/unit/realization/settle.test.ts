import { describe, expect, test } from "bun:test";
import { settleLoop } from "../../../src/realize/settle";

/** A state whose residual after k applied steps is residuals[k]. */
function run(max: number, residuals: number[]) {
  let k = 0;
  const calls = { measure: 0, step: 0 };
  const r = settleLoop(
    max,
    1e-5,
    () => {
      calls.measure++;
      return residuals[Math.min(k, residuals.length - 1)] as number;
    },
    () => {
      calls.step++;
      k++;
      return true;
    },
  );
  return { r, calls };
}

describe("static alignment settle loop", () => {
  test("settled before any step needs no re-placement", () => {
    const { r, calls } = run(4, [0]);
    expect(r).toEqual({ status: "settled", residual: 0, steps: 0 });
    expect(calls.step).toBe(0);
  });

  test("convergence reached exactly by the last permitted step is settled, not unconverged", () => {
    // Four re-placements are allowed; the state after the fourth is the first that agrees.
    const { r, calls } = run(4, [1, 1, 1, 1, 0]);
    expect(r.status).toBe("settled");
    expect(r.steps).toBe(4);
    expect(calls.step).toBe(4);
    expect(calls.measure).toBe(5); // the final state was measured
  });

  test("a final residual that is still too large is reported with its actual value", () => {
    const { r } = run(4, [1, 0.9, 0.5, 0.2, 0.05]);
    expect(r).toEqual({ status: "unconverged", residual: 0.05, steps: 4 });
  });

  test("a step that cannot re-plan stops with the current residual", () => {
    const r = settleLoop(
      4,
      1e-5,
      () => 0.3,
      () => false,
    );
    expect(r).toEqual({ status: "unplannable", residual: 0.3, steps: 0 });
  });
});
