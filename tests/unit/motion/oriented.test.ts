// Oriented targets: atomic precedence, exact constraint boundaries, write/read dependencies and
// resolution-time validation. Pure planning and scheduling on a tiny rig; no host.
import { describe, expect, test } from "bun:test";
import { bundleOf } from "../../../src/author/bundle";
import {
  type AnimationDef,
  animation,
  asset,
  composition,
  type DomainDef,
  follow,
  generatedDefinitions,
  instance,
  jointRig,
  orientedReach,
  pose,
  reach,
  rotate,
} from "../../../src/author/index";
import { appearance } from "../../../src/author/values";
import { compileBundle } from "../../../src/domain";
import { eulerMatrix, mulVec } from "../../../src/domain/math";
import { sampleOrientation } from "../../../src/realize/motion";
import { planRealization } from "../../../src/realize/plan";
import {
  boneKey,
  chainJobs,
  orderJobs,
  writeConflicts,
} from "../../../src/realize/schedule";

const fixture = generatedDefinitions(() => {
  const rig = jointRig({
    key: "arm",
    joints: [
      ["root", null, [0, 0, 0]],
      ["upper", "root", [0, 100, 0]],
      ["lower", "upper", [0, 70, 0]],
      ["hand", "lower", [0, 40, 0]],
      ["finger", "hand", [0, 30, 0]],
      ["tip", "finger", [0, 20, 0]],
    ],
    anchors: [
      { name: "grip", bone: "hand", position: [0, -0.05, 0.02] },
      { name: "wrist", bone: "hand", position: [0, 0, 0] },
      { name: "shoulder", bone: "upper", position: [0, 0, 0] },
      { name: "tip_end", bone: "tip", position: [0, 0, 0] },
    ],
    chains: [
      { name: "arm", root: "upper", end: "hand", pole: [0, 0.6, -0.5] },
      { name: "finger", root: "hand", end: "tip", pole: [0, 0, -0.5] },
    ],
  });
  const thing = asset({
    key: "thing",
    appearance: appearance({ key: "look", rig, layers: [] }),
  });
  return { rig, thing };
});

const clip = (
  key: string,
  tracks: Parameters<typeof animation>[0]["tracks"],
  basePose?: ReturnType<typeof pose>,
): AnimationDef =>
  generatedDefinitions(() =>
    animation({
      key,
      contract: fixture.rig.contract,
      duration: 2,
      loop: false,
      ...(tracks ? { tracks } : {}),
      ...(basePose ? { basePose } : {}),
    }),
  );

const positional = [
  [0, [0.1, 1, 0.2]],
  [2, [0.1, 1, 0.2]],
] as const;
const oriented = [
  [0, [0.2, 1, 0.3], [0, 0, 0]],
  [2, [0.2, 1, 0.3], [0, 90, 0]],
] as const;

function compiled(defs: readonly DomainDef[]) {
  return compileBundle(bundleOf("main.ts", defs));
}
function ok(defs: readonly DomainDef[]) {
  const r = compiled(defs);
  if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
  return r.model;
}
const codes = (defs: readonly DomainDef[]): string[] => {
  const r = compiled(defs);
  return r.ok ? [] : r.diagnostics.map((d) => d.code);
};

type Constraint = ReturnType<typeof follow>;
const scene = (
  a: AnimationDef,
  b: AnimationDef | null,
  constraints: Constraint[] = [],
) =>
  generatedDefinitions(() =>
    composition({
      key: "scene",
      duration: 2,
      instances: [
        instance("b", fixture.thing, {
          ...(b ? { play: { animation: b, start: 0 } } : {}),
        }),
        instance("a", fixture.thing, {
          play: { animation: a, start: 0 },
        }),
      ],
      constraints,
    }),
  );

const planAt = (def: DomainDef, time: number) => {
  const p = planRealization(
    ok([def]),
    { kind: "composition", id: "scene" },
    {},
    undefined,
    { time },
  );
  if (!p.ok) throw new Error(p.diagnostics.map((d) => d.message).join("\n"));
  return p.plan;
};
const chainOf = (def: DomainDef, time: number, inst: string, name = "arm") =>
  planAt(def, time)
    .instances.find((i) => i.name === inst)
    ?.chains.find((c) => c.name === name);

describe("a target is replaced as a whole", () => {
  const basePose = (orient: boolean) =>
    generatedDefinitions(() =>
      pose({
        key: orient ? "oriented_base" : "plain_base",
        contract: fixture.rig.contract,
        targets: [
          {
            chain: "arm",
            space: "asset",
            position: [0, 1, 0],
            ...(orient ? { orientation: [10, 0, 0], anchor: "grip" } : {}),
          },
        ],
      }),
    );

  test("a positional track clears an inherited orientation and anchor", () => {
    const a = clip("c", [reach("arm", "asset", positional)], basePose(true));
    const c = chainOf(scene(a, null), 1, "a");
    expect(c?.oriented).toBe(false);
    expect(c?.target?.orientation).toBeNull();
    expect(c?.target?.anchor).toBeNull();
  });

  test("an oriented track replaces a positional base", () => {
    const a = clip(
      "c",
      [orientedReach("arm", "asset", oriented, { anchor: "grip" })],
      basePose(false),
    );
    const c = chainOf(scene(a, null), 1, "a");
    expect(c?.oriented).toBe(true);
    expect(c?.target?.anchor).toBe("grip");
    expect(c?.target?.orientation?.[1]).toBeCloseTo(45, 9);
  });

  test("constraints replace the whole track target inside their closed interval only", () => {
    const other = clip("o", [reach("arm", "asset", positional)]);
    const track = clip("c", [
      orientedReach("arm", "asset", oriented, { anchor: "grip" }),
    ]);
    const plain = scene(track, other, [
      follow("a", "arm", { instance: "b", anchor: "grip" }, 0.5, 1.5),
    ]);
    const turned = scene(
      clip("p", [reach("arm", "asset", positional)]),
      other,
      [
        follow("a", "arm", { instance: "b", anchor: "grip" }, 0.5, 1.5, {
          anchor: "grip",
        }),
      ],
    );
    const times = [1.5000001, 0.5, 0.4999999, 1.5, 1];
    const inside = (t: number) => t >= 0.5 && t <= 1.5;
    for (const t of times) {
      expect(chainOf(plain, t, "a")?.oriented).toBe(!inside(t));
      expect(chainOf(turned, t, "a")?.oriented).toBe(inside(t));
    }
    // shuffled and repeated requests give the same plan as a first request
    expect(chainOf(plain, 0.4999999, "a")).toEqual(
      chainOf(plain, 0.4999999, "a"),
    );
  });
});

describe("orientation is a scheduled write", () => {
  const still = clip("still", [reach("arm", "asset", positional)]);
  const turn = clip("turn", [
    orientedReach("arm", "asset", oriented, { anchor: "grip" }),
  ]);

  test("the end bone is written only by an oriented job", () => {
    const writes = (a: AnimationDef) =>
      chainJobs(planAt(scene(a, null), 1))[0]?.writes;
    expect(writes(still)).toEqual(
      ["upper", "lower"].map((b) => boneKey("a", b)),
    );
    expect(writes(turn)).toEqual(
      ["upper", "lower", "hand"].map((b) => boneKey("a", b)),
    );
  });

  test("an oriented follow reads the target bone even at a zero offset", () => {
    for (const anchor of ["shoulder", "wrist"] as const) {
      const bone = anchor === "shoulder" ? "upper" : "hand";
      const reads = (orient?: { anchor: string }) =>
        chainJobs(
          planAt(
            scene(still, turn, [
              follow("a", "arm", { instance: "b", anchor }, 0, 2, orient),
            ]),
            1,
          ),
        ).find((j) => j.instance === "a")?.reads ?? [];
      expect(reads()).not.toContain(boneKey("b", bone));
      expect(reads({ anchor: "grip" })).toContain(boneKey("b", bone));
      const jobs = chainJobs(
        planAt(
          scene(still, turn, [
            follow("a", "arm", { instance: "b", anchor }, 0, 2, {
              anchor: "grip",
            }),
          ]),
          1,
        ),
      );
      const order = orderJobs(jobs);
      expect(order.ok && order.order.map((j) => j.instance)).toEqual([
        "b",
        "a",
      ]);
    }
  });

  test("two writers of the terminal rotation conflict; positional ones do not", () => {
    const both = (orient: boolean) =>
      clip(orient ? "both_o" : "both_p", [
        orient
          ? orientedReach("arm", "asset", oriented)
          : reach("arm", "asset", positional),
        reach("finger", "asset", positional),
      ]);
    expect(
      writeConflicts(chainJobs(planAt(scene(both(false), null), 1))),
    ).toEqual([]);
    expect(
      writeConflicts(chainJobs(planAt(scene(both(true), null), 1))).map(
        (c) => c.bone,
      ),
    ).toEqual(["hand"]);
  });

  test("mutual oriented follows are a cycle, also on a pivot anchor", () => {
    const orient = { anchor: "grip" };
    expect(
      codes([
        scene(still, still, [
          follow("a", "arm", { instance: "b", anchor: "wrist" }, 0, 2, orient),
          follow("b", "arm", { instance: "a", anchor: "wrist" }, 0, 2, orient),
        ]),
      ]),
    ).toContain("composition.follow-cycle");
  });
});

describe("resolution rejects malformed oriented targets", () => {
  const bad = (track: ReturnType<typeof reach>) =>
    codes([clip("bad", [track])]);
  test("partial orientation, anchor without orientation, wrong anchors", () => {
    const partial = orientedReach("arm", "asset", oriented);
    delete (partial.keys[1] as { orientation?: unknown }).orientation;
    expect(bad(partial)).toContain("motion.target-channels");
    expect(
      bad({ ...reach("arm", "asset", positional), anchor: "grip" }),
    ).toContain("motion.target-channels");
    expect(
      bad(orientedReach("arm", "asset", oriented, { anchor: "shoulder" })),
    ).toContain("motion.anchor-not-terminal");
    expect(
      bad(orientedReach("arm", "asset", oriented, { anchor: "nope" })),
    ).toContain("motion.unknown-anchor");
    expect(
      codes([
        scene(clip("s", [reach("arm", "asset", positional)]), null, [
          follow("a", "arm", { instance: "b", anchor: "grip" }, 0, 1, {
            anchor: "tip_end",
          }),
        ]),
      ]),
    ).toContain("motion.anchor-not-terminal");
  });

  test("a nonfinite orientation is refused", () => {
    const t = orientedReach("arm", "asset", [[0, [0, 0, 0], [0, 0, 0]]]);
    (t.keys[0] as { orientation: number[] }).orientation = [Number.NaN, 0, 0];
    expect(codes([clip("nan", [t])]).length).toBeGreaterThan(0);
  });

  test("fractions: range, rotate only, and no crossing of 180 degrees", () => {
    const split = (
      a: number,
      b: number,
      fraction = 0.5,
    ): ReturnType<typeof rotate> => ({
      ...rotate("lower", [
        [0, [a, 0, 0]],
        [1, [b, 0, 0]],
      ]),
      fraction,
    });
    expect(bad(split(170, 178))).toEqual([]);
    expect(bad(split(170, -170))).toContain("motion.fraction");
    expect(bad(split(180, 0))).toContain("motion.fraction");
    expect(bad(split(0, 10, 1.5))).toContain("motion.fraction");
    expect(
      bad({ ...reach("arm", "asset", positional), fraction: 0.5 }),
    ).toContain("motion.fraction");
  });
});

test("orientation follows the shortest quaternion path and steps with the position", () => {
  const track = (interpolation: "linear" | "step") => ({
    property: "target" as const,
    target: "arm",
    space: "asset" as const,
    interpolation,
    keys: [
      { time: 0, value: [0, 0, 0] as const, orientation: [0, 170, 0] as const },
      {
        time: 1,
        value: [1, 0, 0] as const,
        orientation: [0, -170, 0] as const,
      },
    ],
  });
  const mid = sampleOrientation(track("linear"), 0.5);
  // half way between 170 and -170 is 180, not 0
  // (the Euler decomposition of a half turn is not unique: compare the rotation itself)
  expect(mulVec(eulerMatrix(mid ?? [0, 0, 0]), [0, 0, 1])[2]).toBeCloseTo(
    -1,
    9,
  );
  expect(sampleOrientation(track("step"), 0.99)).toEqual([0, 170, 0]);
  expect(sampleOrientation(track("step"), 1)).toEqual([0, -170, 0]);
});
