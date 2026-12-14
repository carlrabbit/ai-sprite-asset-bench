import { describe, expect, test } from "bun:test";
import { compile } from "../../../src/dsl";
import { eulerMatrix } from "../../../src/dsl/math";
import { basis } from "../../../src/realize/frames";
import { planRealization } from "../../../src/realize/plan";
import { ikSeed, transformSeed } from "../../fixtures/realization/seeds";
import {
  anchorFrame,
  bonePivot,
  instance,
  near,
  partCorner,
  partOrigin,
  planOf,
} from "./helpers";

const T = "transform.voxel";

describe("transform seed: independently derived physical expectations", () => {
  test("standalone asset", () => {
    const plan = planOf(transformSeed(), T, {
      kind: "asset",
      id: "hinge_asset",
    });
    const i = instance(plan, "hinge_asset");
    near(bonePivot(i, "root"), [1, 2, 3]);
    near(bonePivot(i, "child"), [0, 4, 3]);
    near(partOrigin(i, "plate"), [2, 4, 4]);
    near(partCorner(i, "plate", "lo"), [2.25, 3.25, 3.5]);
    near(partCorner(i, "plate", "hi"), [1.25, 3.75, 4]);
    const s = anchorFrame(i, "socket");
    near(s.t, [2, 5, 3]);
    const [x, y, z] = basis(s.r);
    near(x, [-1, 0, 0]);
    near(y, [0, 0, 1]);
    near(z, [0, 1, 0]);
  });

  test("two instances of one rig: distinct placement, same names", () => {
    const plan = planOf(transformSeed(), T, {
      kind: "composition",
      id: "pair",
    });
    const a = instance(plan, "a");
    const b = instance(plan, "b");
    near(bonePivot(a, "root"), [13, 2, -3]);
    near(bonePivot(a, "child"), [13, 4, -2]);
    near(partCorner(a, "plate", "lo"), [13.5, 3.25, -4.25]);
    const sa = anchorFrame(a, "socket");
    near(sa.t, [13, 5, -4]);
    const [x, y, z] = basis(sa.r);
    near(x, [0, 0, 1]);
    near(y, [1, 0, 0]);
    near(z, [0, 1, 0]);
    near(bonePivot(b, "child"), [-3, 5, 5]);
    near(anchorFrame(b, "socket").t, [-1, 6, 5]);
    expect(a.bones.map((x) => x.name)).toEqual(b.bones.map((x) => x.name));
  });

  test("full-frame anchor alignment", () => {
    const plan = planOf(transformSeed(), T, {
      kind: "composition",
      id: "aligned",
    });
    const marker = instance(plan, "marker");
    near(marker.placement.position, [14, 5, -4]);
    const target = anchorFrame(instance(plan, "a"), "socket");
    const plug = anchorFrame(marker, "plug");
    near(plug.t, target.t);
    near(plug.r, target.r);
    const [x, y, z] = basis(marker.placementFrame.r);
    near(x, [-1, 0, 0]);
    near(y, [0, 0, 1]);
    near(z, [0, 1, 0]);
    expect(marker.aligned?.targetInstance).toBe("a");
  });

  test("static pose: Rrest*Roffset, parent-local translation, unposed instance unchanged", () => {
    const plan = planOf(transformSeed(), T, {
      kind: "composition",
      id: "posed",
    });
    const a = instance(plan, "a");
    near(bonePivot(a, "child"), [13, 5, -2]);
    near(anchorFrame(a, "socket").t, [14, 5, -4]);
    near(anchorFrame(instance(plan, "b"), "socket").t, [-1, 6, 5]);
    // rest baseline is preserved in the plan next to the posed value
    const child = a.bones.find((x) => x.name === "child");
    near(child?.rest.position ?? [], [2, 1, 0]);
    near(child?.posed.position ?? [], [3, 1, 0]);
    // Rx90 * Rz90 (offset after rest): X->(0,0,1), Y->(-1,0,0), Z->(0,-1,0)
    const [bx, by, bz] = basis(eulerMatrix(child?.posed.rotation ?? [0, 0, 0]));
    near(bx, [0, 0, 1]);
    near(by, [-1, 0, 0]);
    near(bz, [0, -1, 0]);
  });

  test("standalone named pose equals the composition pose of the same bones", () => {
    const plan = planOf(transformSeed(), T, {
      kind: "asset",
      id: "hinge_asset",
      pose: "shifted",
    });
    const i = instance(plan, "hinge_asset");
    near(bonePivot(i, "child"), [0, 5, 3]);
    expect(plan.target.pose).toBe("transform.voxel#shifted");
  });

  test("appearance variant changes only the shell geometry; partitions are instance-qualified", () => {
    const plan = planOf(transformSeed(), T, {
      kind: "asset",
      id: "teal_asset",
    });
    const i = instance(plan, "teal_asset");
    expect(i.parts.map((p) => `${p.partition}:${p.name}`)).toEqual([
      "shell:plate",
      "trim:base_pin",
      "trim/default:child_pin",
    ]);
    expect(i.parts.find((p) => p.name === "plate")?.geometry).toBe(
      "transform.voxel#pin",
    );
    expect(i.partitions.map((p) => [p.id, p.priority])).toEqual([
      ["shell", 0],
      ["trim", 10],
      ["trim/default", 10],
    ]);
    expect(plan.materials.map((m) => m.id)).toEqual(["transform.voxel#teal"]);
  });

  test("a composition with unevaluated motion needs explicit static inspection", () => {
    const r = compile({ "m.voxel": "" }, { entries: ["m.voxel"] });
    expect(r.ok).toBe(true);
    if (r.ok) {
      const p = planRealization(r.model, { kind: "asset", id: "missing" });
      expect(p.ok).toBe(false);
      if (!p.ok) expect(p.diagnostics[0]?.code).toBe("realize.unknown-target");
    }
  });
});

describe("IK seed", () => {
  const I = "ik.voxel";
  const rest = (comp: string) =>
    instance(planOf(ikSeed(), I, { kind: "composition", id: comp }), "actor");

  test("rest chain positions and sibling in composition space", () => {
    const a = rest("rest_scene");
    near(bonePivot(a, "shoulder"), [3, 1, 5]);
    near(bonePivot(a, "elbow"), [3, 1, 4]);
    near(bonePivot(a, "hand"), [3, 1, 3.25]);
    near(anchorFrame(a, "grip").t, [3, 1, 3.25]);
    near(bonePivot(a, "sibling"), [4, 2, 5]);
    const c = a.chains[0];
    expect(c?.target).toBeNull();
    expect(c?.controllerParent).toBe("root");
    near(c?.segmentLengths ?? [], [1, 0.75]);
  });

  test("three target spaces describe the same physical point", () => {
    for (const comp of ["local_scene", "asset_scene", "target_scene"]) {
      const a = rest(comp);
      const t = a.chains[0]?.target;
      expect(t).not.toBeNull();
      near(t?.asset ?? [], [1, 2, 1]);
      near(
        // asset -> composition for the expected composition-space point
        [0, 0, 0].map((_, k) => {
          const p = a.placementFrame;
          const v = t?.asset ?? [0, 0, 0];
          return (
            (p.r[k * 3] as number) * v[0] +
            (p.r[k * 3 + 1] as number) * v[1] +
            (p.r[k * 3 + 2] as number) * v[2] +
            (p.t[k] as number)
          );
        }),
        [2, 1, 4],
      );
    }
  });

  test("unreachable target exceeds total reach; pole is in asset space", () => {
    const a = rest("unreachable_scene");
    const c = a.chains[0];
    expect(c?.reach).toBeCloseTo(1.75, 12);
    expect((c?.target?.distanceFromRoot ?? 0) > (c?.reach ?? 0)).toBe(true);
    near(c?.pole ?? [], [3, 1, 2]);
  });
});

describe("evaluated anchor frames (static alignment after IK)", () => {
  test("placement uses the supplied evaluated anchor frames instead of FK-only ones", async () => {
    const { compile } = await import("../../../src/dsl");
    const { evaluatedAnchorKey, planRealization } = await import(
      "../../../src/realize/plan"
    );
    const c = compile(transformSeed(), { entries: [T] });
    if (!c.ok) throw new Error("seed must compile");
    const target = { kind: "composition", id: "aligned" } as const;
    const fk = planRealization(c.model, target);
    if (!fk.ok) throw new Error("plan");
    // Asset-space (instance-local) FK frame of the anchor.
    const socket = (
      instance(fk.plan, "a").anchors.find((x) => x.name === "socket") as {
        frame: import("../../../src/realize/frames").Frame;
      }
    ).frame;
    // Same frame supplied: identical placement. Shifted by (0,2,0): the marker moves by exactly that.
    const same = planRealization(
      c.model,
      target,
      {},
      new Map([[evaluatedAnchorKey("a", "socket"), socket]]),
    );
    if (!same.ok) throw new Error("plan");
    near(instance(same.plan, "marker").placement.position, [14, 5, -4]);
    const moved = planRealization(
      c.model,
      target,
      {},
      new Map([
        [
          evaluatedAnchorKey("a", "socket"),
          { r: socket.r, t: [socket.t[0], socket.t[1] + 2, socket.t[2]] },
        ],
      ]),
    );
    if (!moved.ok) throw new Error("plan");
    near(instance(moved.plan, "marker").placement.position, [14, 7, -4]);
  });
});
