// Compatible-rig retargeting on small hand-written rigs: explicit correspondence, preserved timing
// and events, split joints, basis changes, standalone results and refusals. No host.
import { describe, expect, test } from "bun:test";
import { bundleOf } from "../../../src/author/bundle";
import {
  type AnimationDef,
  animation,
  type DomainDef,
  eulerBasis,
  generatedDefinitions,
  type JointMap,
  jointRig,
  orientedReach,
  pose,
  type RetargetSpec,
  reach,
  retargetClip,
  rotate,
  sameJoints,
  translate,
  type Vec3,
} from "../../../src/author/index";
import { compileBundle, type OfKind } from "../../../src/domain";
import { eulerMatrix, mulMat, mulVec } from "../../../src/domain/math";
import { sampleTrack } from "../../../src/realize/motion";

const ARM = [
  ["left_upper", "chest", [20, 140, 0]],
  ["left_fore", "left_upper", [24, 112, -2]],
  ["left_hand", "left_fore", [22, 86, 2]],
] as const;

const rigs = generatedDefinitions(() => {
  const make = (key: string, spine: "one" | "two") =>
    jointRig({
      key,
      joints: [
        ["root", null, [0, 0, 0]],
        ["pelvis", "root", [0, 90, 0]],
        ["lower_spine", "pelvis", [0, 102, 0]],
        ...(spine === "two"
          ? ([["middle_spine", "lower_spine", [0, 113, 0]]] as const)
          : []),
        [
          "chest",
          spine === "two" ? "middle_spine" : "lower_spine",
          [0, 124, 0],
        ],
        ["head", "chest", [0, 150, 0]],
        ...ARM,
      ],
      anchors: [
        { name: "left_grip", bone: "left_hand", position: [0, -0.06, 0.02] },
        { name: "crown", bone: "head", position: [0, 0.2, 0] },
      ],
      chains: [
        {
          name: "left_arm",
          root: "left_upper",
          end: "left_hand",
          pole: [0.45, 1.1, -0.3],
        },
      ],
    });
  return { source: make("source", "one"), target: make("target", "two") };
});

const NAMES = rigs.source.contract.bones.map((b) => b.name);
const SPLIT: Record<string, JointMap> = {
  ...sameJoints(NAMES),
  lower_spine: {
    split: [
      { to: "lower_spine", weight: 0.5 },
      { to: "middle_spine", weight: 0.5 },
    ],
  },
};

const source = (
  extra: Partial<Parameters<typeof animation>[0]> = {},
): AnimationDef =>
  generatedDefinitions(() =>
    animation({
      key: "gesture",
      contract: rigs.source.contract,
      duration: 1.2,
      loop: false,
      basePose: pose({
        key: "gesture_base",
        contract: rigs.source.contract,
        rotations: [{ bone: "head", value: [10, 0, 0] }],
        translations: [{ bone: "pelvis", value: [0, -0.04, 0] }],
        targets: [
          { chain: "left_arm", space: "asset", position: [0.24, 1.1, 0.25] },
        ],
      }),
      tracks: [
        rotate("lower_spine", [
          [0, [10, 0, 0]],
          [0.4, [0, 25, 10]],
          [1.2, [-15, 0, 20]],
        ]),
        rotate(
          "head",
          [
            [0, [0, 0, 0]],
            [0.6, [0, 20, 0]],
          ],
          { interpolation: "step" },
        ),
        translate("root", [
          [0, [0, 0, 0]],
          [1.2, [0, 0, 0.4]],
        ]),
      ],
      events: [{ time: 0.45, name: "beat", payload: "left" }],
      ...extra,
    }),
  );

const spec = (over: Partial<RetargetSpec> = {}): RetargetSpec => ({
  key: "carried",
  clip: source(),
  source: rigs.source,
  target: rigs.target,
  joints: SPLIT,
  translations: { pelvis: { scale: [0.9, 0.9, 0.9] } },
  chains: { left_arm: { to: "left_arm", intent: "external" } },
  ...over,
});
const retarget = (over: Partial<RetargetSpec> = {}): AnimationDef =>
  generatedDefinitions(() => retargetClip(spec(over)));

function compiled(a: AnimationDef) {
  const r = compileBundle(
    bundleOf("main.ts", [a as DomainDef, rigs.target as DomainDef]),
  );
  if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
  const clip = r.model
    .ofKind("animation")
    .find((d) => d.id.endsWith(`#${a.key}`)) as OfKind<"animation">;
  return { model: r.model, clip };
}

const near = (a: readonly number[], b: readonly number[], eps = 1e-9) => {
  expect(a.length).toBe(b.length);
  for (const [i, v] of a.entries())
    expect(Math.abs(v - (b[i] as number))).toBeLessThan(eps);
};

describe("a retargeted clip", () => {
  test("keeps timing, loop mode and events, and stands alone on the target", () => {
    const out = retarget();
    expect(out.contract).toBe(rigs.target.contract);
    expect([out.duration, out.loop]).toEqual([1.2, false]);
    expect(out.events).toEqual([{ time: 0.45, name: "beat", payload: "left" }]);
    // the bundle holds no source rig, contract or clip
    const ids = bundleOf("main.ts", [out, rigs.target]).declarations.map(
      (d) => d.id,
    );
    expect(ids.filter((id) => /#(source|gesture)/.test(id))).toEqual([]);
    expect(compiled(out).clip.tracks.length).toBe(4);
  });

  test("split joints compose to the source rotation between and at keys", () => {
    const { clip } = compiled(retarget());
    const original = generatedDefinitions(() => source());
    const src = compileBundle(bundleOf("main.ts", [original, rigs.source]));
    if (!src.ok) throw new Error("source rejected");
    const from = src.model
      .ofKind("animation")[0]
      ?.tracks.find((t) => t.target === "lower_spine");
    const to = (name: string) => clip.tracks.find((t) => t.target === name);
    for (const t of [0, 0.2, 0.4, 0.7, 1, 1.2]) {
      const composed = mulMat(
        eulerMatrix(sampleTrack(to("lower_spine") as never, t)),
        eulerMatrix(sampleTrack(to("middle_spine") as never, t)),
      );
      near(composed, eulerMatrix(sampleTrack(from as never, t)), 1e-6);
    }
  });

  test("keeps step keys and absolute root travel, and scales stated translations", () => {
    const out = retarget();
    const track = (property: string, target: string) =>
      out.tracks?.find((t) => t.property === property && t.target === target);
    expect(track("rotate", "head")?.interpolation).toBe("step");
    expect(track("translate", "root")?.keys.at(-1)?.value).toEqual([0, 0, 0.4]);
    near(out.basePose?.translations?.[0]?.value as number[], [0, -0.036, 0]);
    expect(out.basePose?.rotations?.[0]?.value).toEqual([10, 0, 0]);
    expect(out.basePose?.targets?.[0]?.position).toEqual([0.24, 1.1, 0.25]);
  });

  test("a basis turns rotations and displacements into the target's axes", () => {
    const clip = source({
      basePose: undefined as never,
      tracks: [
        rotate("head", [[0, [30, 0, 0]]]),
        translate("pelvis", [[0, [1, 0, 0]]]),
      ],
    });
    const basis = eulerBasis([0, 0, 90]);
    const out = retarget({
      clip,
      joints: {
        ...SPLIT,
        head: { to: "head", basis },
        pelvis: { to: "pelvis", basis },
      },
      translations: { pelvis: { scale: [1, 1, 1] } },
    });
    near(
      eulerMatrix(out.tracks?.[0]?.keys[0]?.value as Vec3),
      eulerMatrix([0, 30, 0]),
    );
    near(out.tracks?.[1]?.keys[0]?.value as number[], [0, 1, 0]);
    near(mulVec(basis, [1, 0, 0]), [0, 1, 0]);
  });

  test("composition targets are external and stay where they are", () => {
    const clip = source({
      basePose: undefined as never,
      tracks: [
        orientedReach("left_arm", "composition", [[0, [1, 2, 3], [0, 40, 0]]], {
          anchor: "left_grip",
        }),
      ],
    });
    const out = retarget({
      clip,
      chains: {
        left_arm: {
          to: "left_arm",
          intent: "external",
          anchors: { left_grip: "left_grip" },
        },
      },
    });
    expect(out.tracks?.[0]).toMatchObject({
      space: "composition",
      anchor: "left_grip",
      keys: [{ time: 0, value: [1, 2, 3], orientation: [0, 40, 0] }],
    });
  });

  test("anatomical targets map through references, scale and basis", () => {
    const out = retarget({
      chains: {
        left_arm: {
          to: "left_arm",
          intent: "anatomical",
          reference: { source: [0.2, 1.4, 0], target: [0.18, 1.3, 0] },
          scale: [0.9, 0.9, 0.9],
        },
      },
    });
    near(
      out.basePose?.targets?.[0]?.position as number[],
      [0.216, 1.03, 0.225],
    );
  });
});

describe("refusals", () => {
  const failing = (over: Partial<RetargetSpec>, code: string) =>
    expect(() => retarget(over)).toThrow(
      expect.objectContaining({ code: `retarget.${code}` }),
    );

  test("an unmapped active channel", () => {
    const { head: _, ...joints } = SPLIT;
    failing({ joints }, "unmapped");
  });

  test("two sources on one destination", () => {
    failing(
      { joints: { ...SPLIT, head: { to: "chest" } } },
      "duplicate-destination",
    );
  });

  test("an improper basis", () => {
    failing(
      {
        joints: {
          ...SPLIT,
          head: { to: "head", basis: [1, 0, 0, 0, 1, 0, 0, 0, -1] },
        },
      },
      "basis",
    );
  });

  test("an anchor that is not on the chain end", () => {
    failing(
      {
        chains: {
          left_arm: {
            to: "left_arm",
            intent: "external",
            anchors: { crown: "crown" },
          },
        },
      },
      "anchor",
    );
  });

  test("weights that do not partition the rotation", () => {
    failing(
      {
        joints: {
          ...SPLIT,
          lower_spine: {
            split: [
              { to: "lower_spine", weight: 0.5 },
              { to: "middle_spine", weight: 0.6 },
            ],
          },
        },
      },
      "split",
    );
  });

  test("a clip of another contract", () => {
    failing({ source: rigs.target }, "source-contract");
  });

  test("a missing translation scale", () => {
    failing({ translations: {} }, "scale");
  });

  test("a split across the half-turn branch, but not merely near it", () => {
    const clip = (a: Vec3, b: Vec3) =>
      source({
        tracks: [
          rotate("lower_spine", [
            [0, a],
            [1, b],
          ]),
        ],
      });
    failing({ clip: clip([0, 100, 0], [0, 260, 0]) }, "branch");
    failing({ clip: clip([0, 0, 0], [0, 180, 0]) }, "branch");
    expect(
      retarget({ clip: clip([0, 0, 0], [0, 179, 0]) }).tracks?.length,
    ).toBe(2);
    // the same rotation written a full turn apart gives the same motion
    const a = retarget({ clip: clip([0, 10, 0], [0, 40, 0]) });
    const b = retarget({ clip: clip([0, 370, 0], [0, 40, 0]) });
    near(
      eulerMatrix(compiledSample(a, 0.5)),
      eulerMatrix(compiledSample(b, 0.5)),
      1e-6,
    );
  });

  test("a local target without an anatomical rule", () => {
    failing(
      {
        clip: source({
          basePose: undefined as never,
          tracks: [reach("left_arm", "local", [[0, [0, -0.4, 0.1]]])],
        }),
      },
      "intent",
    );
  });

  test("a replacement without a rationale", () => {
    failing(
      { replace: [{ channels: [], tracks: [], rationale: " " }] },
      "replacement",
    );
  });
});

function compiledSample(a: AnimationDef, t: number): Vec3 {
  const track = compiled(a).clip.tracks.find((k) => k.target === "lower_spine");
  return sampleTrack(track as never, t) as Vec3;
}
