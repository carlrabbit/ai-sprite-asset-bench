// Whole-target orientation samples against analytic values: the rotation is about the shared
// origin, the cameras and world lights stay put.
import { describe, expect, test } from "bun:test";
import {
  canonicalQuat,
  eulerMatrix,
  exactAxes,
  matQuat,
} from "../../../src/domain/math";
import { cameraBasis, dot, project } from "../../../src/preview/camera";
import { lightInWorld } from "../../../src/preview/lighting";
import {
  orientMatrix4,
  orientTransform,
  quatProduct,
} from "../../../src/preview/orientation";

const turn = (x: number, y: number, z: number) => {
  const matrix = exactAxes(eulerMatrix([x, y, z]));
  return { matrix, quaternion: canonicalQuat(matQuat(matrix)) };
};
const near = (got: readonly number[], want: readonly number[]) => {
  expect(got).toHaveLength(want.length);
  for (const [i, w] of want.entries())
    expect(got[i] as number).toBeCloseTo(w, 9);
};

describe("orientation samples", () => {
  const front = cameraBasis(0, 0);

  test("a point at +X turned 90 degrees about Y goes to -Z, one unit behind the origin", () => {
    const { position } = orientTransform(
      turn(0, 90, 0),
      [1, 0, 0],
      [0, 0, 0, 1],
    );
    near(position, [0, 0, -1]);
    const q = project(position, [0, 0, 0], front, 100);
    near([q.x, q.y, dot(position, front.C)], [0, 0, -1]);
  });

  test("pitch and roll move the point under the unchanged camera", () => {
    near(
      orientTransform(turn(90, 0, 0), [0, 1, 0], [0, 0, 0, 1]).position,
      [0, 0, 1],
    );
    near(
      orientTransform(turn(0, 0, 90), [1, 0, 0], [0, 0, 0, 1]).position,
      [0, 1, 0],
    );
  });

  test("a column-major matrix is rotated as S*M, translation included", () => {
    // M: identity rotation, translation (1, 2, 3)
    const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1];
    near(
      orientMatrix4(turn(0, 90, 0).matrix, m),
      [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 3, 2, -1, 1],
    );
  });

  test("the orientation of a frame is q(S)*q", () => {
    const s = turn(20, 35, -15);
    const own = turn(0, 40, 0);
    const got = orientTransform(s, [0, 0, 0], own.quaternion).rotation;
    near(got, canonicalQuat(quatProduct(s.quaternion, own.quaternion)));
    const half = Math.SQRT1_2;
    near(quatProduct([0, half, 0, half], [0, half, 0, half]), [0, 1, 0, 0]);
  });

  test("world lights stay, asset lights turn with the target", () => {
    const light = { direction: [0, 0, 1] as const, intensity: 1 };
    const s = turn(0, 90, 0).matrix;
    near(lightInWorld("world", light, front, s).direction, [0, 0, 1]);
    near(lightInWorld("asset", light, front, s).direction, [1, 0, 0]);
  });
});
