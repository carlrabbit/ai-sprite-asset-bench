import { describe, expect, test } from "bun:test";
import { eulerMatrix } from "../../../src/dsl/math";
import {
  apply,
  basis,
  compose,
  frameOf,
  invert,
  matrixToEuler,
} from "../../../src/realize/frames";
import { layoutInstance } from "../../../src/realize/layout";
import { names } from "../../../src/realize/names";
import { ikSeed, transformSeed } from "../../fixtures/realization/seeds";
import { instance, near, planOf } from "./helpers";

describe("frames", () => {
  test("matrixToEuler reproduces the rotation, including gimbal lock", () => {
    const cases: [number, number, number][] = [
      [0, 0, 0],
      [90, 0, 0],
      [0, 90, 0],
      [0, 0, 90],
      [30, 40, 50],
      [-120, 20, 75],
      [10, 90, 20],
      [10, -90, 20],
      [180, 0, 0],
    ];
    for (const e of cases) {
      const m = eulerMatrix(e);
      near(eulerMatrix(matrixToEuler(m)), [...m], 1e-9);
    }
  });

  test("non-commuting rotations: order is Rz * Ry * Rx, not an additive vector", () => {
    // Rx90 then Ry90 about fixed axes differs from the reverse order.
    const a = eulerMatrix([90, 90, 0]);
    const b = eulerMatrix([90, 0, 0]);
    const c = eulerMatrix([0, 90, 0]);
    // Ry90 * Rx90: X -> (0,0,-1), Y -> (1,0,0), Z -> (0,1,0)... independent hand values:
    const [x, y, z] = basis(a);
    near(x, [0, 0, -1]);
    near(y, [1, 0, 0]);
    near(z, [0, -1, 0]);
    expect(b).not.toEqual(c);
  });

  test("compose and invert undo each other", () => {
    const f = compose(
      frameOf([1, 2, 3], [20, 30, 40]),
      frameOf([-4, 5, 6], [0, 90, 10]),
    );
    const p = apply(f, [0.5, -2, 7]);
    near(apply(invert(f), p), [0.5, -2, 7], 1e-12);
  });
});

describe("native layout (instance-local, unrotated sums)", () => {
  test("standalone transform seed", () => {
    const i = instance(
      planOf(transformSeed(), "transform.voxel", {
        kind: "asset",
        id: "hinge_asset",
      }),
      "hinge_asset",
    );
    const l = layoutInstance(i);
    expect(l.bones.map((b) => [b.name, ...b.origin])).toEqual([
      ["root", 1, 2, 3],
      ["child", 3, 3, 3],
    ]);
    const plate = l.cubes.find((c) => c.part === "plate");
    near(plate?.origin ?? [], [3, 4, 5]);
    near(plate?.from ?? [], [2.75, 3.5, 4.25]);
    near(plate?.to ?? [], [3.75, 4, 4.75]);
    expect(plate?.rotation).toEqual([0, 90, 0]);
    expect(l.anchors[0]?.position).toEqual([4, 3, 5]);
  });

  test("IK controller coordinates in the chain root's parent frame", () => {
    const i = instance(
      planOf(ikSeed(), "ik.voxel", { kind: "composition", id: "local_scene" }),
      "actor",
    );
    const c = layoutInstance(i).controllers[0];
    expect(c?.parent).toBe("root");
    // root origin (1,0,2) + inverse(Ry90) * (end pivot - root pivot) ...
    near(c?.restPosition ?? [], [2.75, 1, 2]);
    // authored local target (1,2,0) is exactly the offset from the parent origin
    near(c?.targetPosition ?? [], [2, 2, 2]);
  });
});

describe("names carry source identity", () => {
  test("encodings", () => {
    expect(names.bone("actor", "torso")).toBe("actor/torso");
    expect(names.anchor("actor", "grip")).toBe("actor/@grip");
    expect(names.controller("actor", "reach")).toBe("actor/ik:reach");
    expect(names.cube("actor", "shirt/torso", "shirt_body", 0)).toBe(
      "actor/shirt/torso:shirt_body#0",
    );
    expect(names.collection("actor", "shirt/torso", 40)).toBe(
      "actor:shirt/torso@40",
    );
  });
});
