import { describe, expect, test } from "bun:test";
import {
  animation,
  appearance,
  asset,
  composition,
  fill,
  follow,
  geometry,
  instance,
  layer,
  material,
  part,
  plant,
  pose,
  production,
  reach,
  rig,
  rigContract,
  rotate,
  sublayer,
  translate,
} from "../../../src/author/index";
import type { InputOf } from "../../../src/domain/declarations";
import { bundle, codes, fails, geometryIn, mutate, ok } from "./helpers";

function at<T>(xs: readonly T[] | undefined, i: number): T {
  const x = xs?.[i];
  if (x === undefined) throw new Error(`no element ${i}`);
  return x;
}

function first<T>(xs: readonly T[] | undefined): T {
  return at(xs, 0);
}

/** A small complete bundle exercising every non-geometry declaration. */
function base() {
  const m = material("m", "#808080");
  const alt = material("alt", "#FF8000");
  const cube = geometry({
    key: "cube",
    size: [1, 1, 1],
    cellCm: 10,
    operations: [fill(m)],
  });
  const altCube = geometry({
    key: "alt_cube",
    size: [1, 1, 1],
    cellCm: 10,
    operations: [fill(alt)],
  });
  const c = rigContract({
    key: "c",
    bones: [
      { name: "root", parent: null },
      { name: "a", parent: "root" },
      { name: "b", parent: "a" },
      { name: "d", parent: "root" },
      { name: "e", parent: "d" },
    ],
    anchors: [
      { name: "forward", bone: "root" },
      { name: "base", bone: "root" },
      { name: "tip", bone: "b" },
      { name: "foot", bone: "e" },
    ],
    chains: [
      { name: "arm", root: "a", end: "b" },
      { name: "leg", root: "d", end: "e" },
    ],
  });
  const r = rig({
    key: "r",
    contract: c,
    bones: [
      { name: "root", position: [0, 0, 0] },
      { name: "a", position: [0, 1, 0] },
      { name: "b", position: [0, -0.5, 0], rotation: [0, 0, 90] },
      { name: "d", position: [0.5, 0, 0] },
      { name: "e", position: [0, -0.5, 0] },
    ],
    anchors: [
      { name: "forward", position: [0, 0, 0] },
      { name: "base", position: [0, 0, 0] },
      { name: "tip", position: [0, -0.25, 0] },
      { name: "foot", position: [0, 0, 0] },
    ],
    chains: [
      { name: "arm", pole: [0, 1, 1] },
      { name: "leg", pole: [0, 0, 1] },
    ],
  });
  const body = layer("body", 0, [part("core", cube, { attach: "root" })]);
  const cloth = layer(
    "cloth",
    5,
    [],
    [
      sublayer("front", [part("f", cube, { attach: "a" })]),
      sublayer("back", [part("k", cube, { attach: "a" })]),
    ],
  );
  const app = appearance({ key: "app", rig: r, layers: [body, cloth] });
  // a variant is ordinary composition of the same layer values
  const app2 = appearance({
    key: "app2",
    rig: r,
    layers: [
      body,
      layer("cloth", 7, [part("solo", altCube, { attach: "a" })]),
      layer("hat", 9, [part("h", altCube, { attach: "b" })]),
    ],
  });
  const thing = asset({
    key: "thing",
    appearance: app,
    bounds: { min: [-1, 0, -1], max: [1, 2, 1] },
    footprint: { min: [-0.5, 0, -0.5], max: [0.5, 0, 0.5] },
  });
  const thing2 = asset({ key: "thing2", appearance: app2 });
  const p1 = pose({
    key: "p1",
    contract: c,
    rotations: [{ bone: "a", value: [0, 0, 10] }],
    translations: [{ bone: "root", value: [0, 0.1, 0] }],
    targets: [{ chain: "arm", space: "asset", position: [0, 0.5, 0.5] }],
  });
  const clip = animation({
    key: "clip",
    contract: c,
    duration: 2,
    loop: true,
    basePose: p1,
    tracks: [
      rotate("a", [
        [0, [0, 0, 0]],
        [1, [0, 0, 45]],
        [2, [0, 0, 90]],
      ]),
      reach(
        "arm",
        "local",
        [
          [0, [0, 0.5, 0]],
          [2, [0, 0.5, 1]],
        ],
        { interpolation: "step" },
      ),
      translate("root", [[1, [1, 0, 0]]]),
    ],
    events: [
      { time: 1, name: "foot_down", payload: "left" },
      { time: 1, name: "second" },
      { time: 0, name: "start" },
    ],
  });
  const scene = composition({
    key: "scene",
    instances: [
      instance("one", thing, {
        pose: p1,
        play: { animation: clip, start: 0.5 },
        position: [1, 0, 0],
      }),
      instance("two", thing2, {
        align: { anchor: "base", target: { instance: "one", anchor: "tip" } },
      }),
    ],
  });
  const prod = production({
    key: "prod",
    elevation: 30,
    directions: 4,
    pixelsPerUnit: 16,
    fps: 10,
    depthRange: [-2, 2],
    channels: ["color"],
  });
  return bundle(
    c,
    r,
    cube,
    altCube,
    app,
    app2,
    thing,
    thing2,
    p1,
    clip,
    scene,
    prod,
  );
}
const BASE = base();

type Get = Parameters<Parameters<typeof mutate>[1]>[0];
const change = (edit: (d: Get) => void) => mutate(BASE, edit);
const failing = (edit: (d: Get) => void) => codes(fails(change(edit)));
const contract = (d: Get) => d<"rig_contract">("c");
const theRig = (d: Get) => d<"rig">("r");
const app = (d: Get) => d<"appearance">("app");
const sceneOf = (d: Get) => d<"composition">("scene");
const clip = (d: Get) => d<"animation">("clip");
const named = <T extends { name: string }>(
  list: readonly T[] | undefined,
  name: string,
): T => {
  const x = list?.find((v) => v.name === name);
  if (!x) throw new Error(`fixture lacks ${name}`);
  return x;
};
const trackOf = (d: Get, target: string) => {
  const t = clip(d).tracks?.find((x) => x.target === target);
  if (!t) throw new Error(`no track ${target}`);
  return t;
};
type Constraints = NonNullable<InputOf<"composition">["constraints"]>;
/** `follow` and `plant` added to the scene. */
const withC = (...constraints: Constraints) =>
  change((d) => {
    sceneOf(d).constraints = constraints;
  });
const to = (instanceName: string, anchor: string) => ({
  instance: instanceName,
  anchor,
});

describe("rig contracts and concrete rigs", () => {
  const model = ok(BASE);
  const rig = model.find("rig", "main.ts#r");

  test("hierarchy, chains, anchors and rest transforms survive resolution", () => {
    const c = model.find("rig_contract", "main.ts#c");
    expect(c?.root).toBe("root");
    expect(c?.bones.map((b) => [b.name, b.parent])).toEqual([
      ["root", null],
      ["a", "root"],
      ["b", "a"],
      ["d", "root"],
      ["e", "d"],
    ]);
    expect(c?.chains).toEqual([
      { name: "arm", root: "a", end: "b", bones: ["a", "b"] },
      { name: "leg", root: "d", end: "e", bones: ["d", "e"] },
    ]);
    expect(c?.anchors.map((a) => [a.name, a.bone])).toEqual([
      ["forward", "root"],
      ["base", "root"],
      ["tip", "b"],
      ["foot", "e"],
    ]);
    expect(rig?.contract).toBe("main.ts#c");
    expect(rig?.chains[0]).toMatchObject({
      name: "arm",
      segmentLengths: [0.5],
      pole: [0, 1, 1],
    });
    expect(rig?.bones.find((b) => b.name === "b")).toMatchObject({
      position: [0, -0.5, 0],
      rotation: [0, 0, 90],
    });
  });

  test("rest world transforms compose parent * (T * R) with Euler X then Y then Z", () => {
    const b = rig?.bones.find((x) => x.name === "b");
    expect(b?.world.position).toEqual([0, 0.5, 0]);
    // 90 degrees about Z: quaternion (0, 0, sin45, cos45)
    expect(b?.world.quaternion[2]).toBeCloseTo(Math.SQRT1_2, 12);
    expect(b?.world.quaternion[3]).toBeCloseTo(Math.SQRT1_2, 12);
    // anchor tip is 0.25 below the joint, in the rotated frame: Rz(90) * (0,-0.25,0) = (0.25, 0, 0)
    const tip = rig?.anchors.find((a) => a.name === "tip");
    expect(tip?.world.position[0]).toBeCloseTo(0.25, 12);
    expect(tip?.world.position[1]).toBeCloseTo(0.5, 12);
    expect(
      rig?.anchors.find((a) => a.name === "forward")?.world.quaternion,
    ).toEqual([0, 0, 0, 1]);
  });

  test("contract invariants", () => {
    const parent = (bone: string, p: string | null) =>
      failing((d) => {
        named(contract(d).bones, bone).parent = p;
      });
    expect(parent("a", "ghost")).toEqual(["rig.unknown-parent"]);
    expect(parent("a", null)).toEqual(["rig.multiple-roots"]);
    expect(parent("root", "e")).toContain("rig.no-root");
    expect(
      failing((d) => {
        named(contract(d).bones, "e").name = "a";
      }),
    ).toContain("rig.duplicate-bone");
    expect(
      failing((d) => {
        named(contract(d).anchors, "tip").bone = "ghost";
      }),
    ).toEqual(["rig.unknown-bone"]);
    expect(
      failing((d) => {
        named(contract(d).anchors, "forward").bone = "a";
      }),
    ).toEqual(["rig.forward-anchor"]);
    const chain = (root: string, end: string) =>
      failing((d) => {
        Object.assign(named(contract(d).chains, "arm"), { root, end });
      });
    expect(chain("b", "a")).toEqual(["rig.ik-chain"]);
    expect(chain("a", "a")).toEqual(["rig.ik-chain"]);
    expect(chain("d", "b")).toEqual(["rig.ik-chain"]);
  });

  test("bone parents may not form a cycle", () => {
    expect(
      failing((d) => {
        named(contract(d).bones, "d").parent = "e";
      }),
    ).toContain("rig.parent-cycle");
  });

  test("a rig must provide exactly the contract's members", () => {
    expect(
      failing((d) => {
        theRig(d).bones = theRig(d).bones.filter((b) => b.name !== "e");
      }),
    ).toEqual(["rig.missing-member"]);
    expect(
      failing((d) => {
        named(theRig(d).bones, "e").name = "zzz";
      }),
    ).toContain("rig.missing-member");
    expect(
      failing((d) => {
        named(theRig(d).bones, "e").name = "zzz";
      }),
    ).toContain("rig.unknown-member");
    expect(
      failing((d) => {
        theRig(d).chains?.push({ name: "leg", pole: [0, 0, 1] });
      }),
    ).toEqual(["rig.duplicate-member"]);
    // required fields are part of the data schema
    expect(
      failing((d) => {
        delete (named(theRig(d).bones, "d") as { position?: unknown }).position;
      }),
    ).toEqual(["bundle.invalid"]);
  });

  test("zero-length IK segments and a misoriented forward anchor are rejected", () => {
    expect(
      failing((d) => {
        named(theRig(d).bones, "b").position = [0, 0, 0];
      }),
    ).toEqual(["rig.zero-length-segment"]);
    const found = fails(
      change((d) => {
        named(theRig(d).anchors, "forward").rotation = [0, 90, 0];
      }),
    );
    expect(found[0]).toMatchObject({
      code: "rig.forward-orientation",
      member: "forward",
    });
  });
});

describe("appearances, variants and assets", () => {
  const model = ok(BASE);
  const base = model.find("appearance", "main.ts#app");
  const variant = model.find("appearance", "main.ts#app2");

  test("layers, priorities, sublayer membership and concrete geometry references are kept", () => {
    expect(base?.rig).toBe("main.ts#r");
    expect(base?.layers.map((l) => [l.name, l.priority])).toEqual([
      ["body", 0],
      ["cloth", 5],
    ]);
    expect(base?.layers[0]?.parts[0]).toMatchObject({
      name: "core",
      geometry: "main.ts#cube",
      attach: "root",
      position: [0, 0, 0],
      rotation: [0, 0, 0],
    });
    expect(
      base?.layers[1]?.sublayers.map((s) => [
        s.name,
        s.parts.map((p) => p.name),
      ]),
    ).toEqual([
      ["front", ["f"]],
      ["back", ["k"]],
    ]);
    expect(base?.partitions.map((p) => p.id)).toEqual([
      "body",
      "cloth/front",
      "cloth/back",
    ]);
    expect(base?.partitions.map((p) => p.priority)).toEqual([0, 5, 5]);
  });

  test("a variant composed from the same layers leaves its base untouched", () => {
    expect(variant?.rig).toBe("main.ts#r");
    expect(variant?.layers.map((l) => [l.name, l.priority])).toEqual([
      ["body", 0],
      ["cloth", 7],
      ["hat", 9],
    ]);
    expect(variant?.layers[1]?.sublayers).toEqual([]);
    expect(variant?.layers[1]?.parts[0]?.geometry).toBe("main.ts#alt_cube");
    expect(base?.layers[1]?.sublayers).toHaveLength(2);
    expect(base?.layers[1]?.parts).toHaveLength(0);
    expect(base?.layers).toHaveLength(2);
    expect(variant?.layers[0]?.parts).toEqual(base?.layers[0]?.parts ?? []);
    expect(variant?.layers[0]).not.toBe(base?.layers[0]);
    expect(variant?.partitions.map((p) => p.id)).toEqual([
      "body",
      "cloth",
      "hat",
    ]);
  });

  test("a part must attach to a bone of the rig and reference a declared geometry", () => {
    const found = fails(
      change((d) => {
        named(named(app(d).layers, "body").parts, "core").attach = "ghost";
      }),
    );
    expect(codes(found)).toEqual(["appearance.unknown-bone"]);
    expect(found[0]).toMatchObject({
      declaration: "main.ts#app",
      member: "core",
    });
    expect(
      failing((d) => {
        named(named(app(d).layers, "body").parts, "core").geometry =
          "main.ts#ghost";
      }),
    ).toEqual(["ref.unknown"]);
  });

  test("duplicate parts, layers and sublayers, and empty layers", () => {
    // the same part name is legal in different scopes (sublayers) but not twice in one scope
    expect(
      ok(
        change((d) => {
          const cloth = named(app(d).layers, "cloth");
          named(named(cloth.sublayers, "back").parts, "k").name = "f";
        }),
      ),
    ).toBeDefined();
    expect(
      failing((d) => {
        const parts = named(app(d).layers, "body").parts as unknown[];
        parts.push(structuredClone(parts[0]));
      }),
    ).toEqual(["appearance.duplicate-part"]);
    expect(
      failing((d) => {
        app(d).layers.push(structuredClone(first(app(d).layers)));
      }),
    ).toContain("appearance.duplicate-layer");
    expect(
      failing((d) => {
        const cloth = named(app(d).layers, "cloth");
        cloth.sublayers?.push(structuredClone(first(cloth.sublayers)));
      }),
    ).toEqual(["appearance.duplicate-sublayer"]);
    expect(
      failing((d) => {
        delete named(app(d).layers, "body").parts;
      }),
    ).toEqual(["appearance.empty-layer"]);
  });

  test("assets keep authored bounds and footprint; invalid boxes are rejected", () => {
    const a = model.find("asset", "main.ts#thing");
    expect(a).toMatchObject({
      appearance: "main.ts#app",
      rig: "main.ts#r",
      contract: "main.ts#c",
    });
    expect(a?.bounds).toEqual({ min: [-1, 0, -1], max: [1, 2, 1] });
    expect(a?.footprint).toEqual({ min: [-0.5, 0, -0.5], max: [0.5, 0, 0.5] });
    expect(model.find("asset", "main.ts#thing2")?.bounds).toBeNull();
    expect(
      failing((d) => {
        d<"asset">("thing").bounds = { min: [2, 0, 0], max: [1, 2, 1] };
      }),
    ).toEqual(["asset.bounds-order"]);
    expect(
      failing((d) => {
        d<"asset">("thing").footprint = {
          min: [-0.5, 0, -0.5],
          max: [0.5, 1, 0.5],
        };
      }),
    ).toEqual(["asset.footprint-y"]);
  });
});

describe("poses and animations", () => {
  const model = ok(BASE);

  test("a valid clip resolves into typed motion data", () => {
    const clip = model.find("animation", "main.ts#clip");
    expect(clip).toMatchObject({
      contract: "main.ts#c",
      duration: 2,
      loop: true,
      basePose: "main.ts#p1",
    });
    expect(
      clip?.tracks.map((t) => [
        t.property,
        t.target,
        t.space,
        t.interpolation,
        t.keys.length,
      ]),
    ).toEqual([
      ["rotate", "a", null, "linear", 3],
      ["target", "arm", "local", "step", 2],
      ["translate", "root", null, "linear", 1],
    ]);
    expect(clip?.tracks[0]?.keys[1]).toEqual({ time: 1, value: [0, 0, 45] });
    expect(clip?.events).toEqual([
      { time: 0, name: "start", payload: null },
      { time: 1, name: "foot_down", payload: "left" },
      { time: 1, name: "second", payload: null },
    ]);
    expect(clip?.rootMotion).toEqual({
      bone: "root",
      translate: true,
      rotate: false,
    });
    const pose = model.find("pose", "main.ts#p1");
    expect(pose?.rotations).toEqual([{ bone: "a", value: [0, 0, 10] }]);
    expect(pose?.targets).toEqual([
      { chain: "arm", space: "asset", position: [0, 0.5, 0.5] },
    ]);
  });

  const otherContract = rigContract({
    key: "c2",
    bones: [
      { name: "root", parent: null },
      { name: "a", parent: "root" },
    ],
  });
  const q = pose({
    key: "q",
    contract: otherContract,
    rotations: [{ bone: "a", value: [0, 0, 1] }],
  });
  const qClip = animation({
    key: "q_clip",
    contract: otherContract,
    duration: 1,
    loop: false,
  });
  const others = bundle(q, qClip).declarations;
  const withOthers = (edit: (d: Get) => void) =>
    change((d) => {
      edit(d);
    });
  const including = (edit: (d: Get) => void) => {
    const b = withOthers(edit);
    b.declarations.push(...structuredClone(others));
    return b;
  };

  test("a pose or clip names the contract, not a rig, and mismatches are rejected", () => {
    const found = fails(
      including((d) => {
        named(sceneOf(d).instances, "one").pose = "main.ts#q";
      }),
    );
    expect(codes(found)).toEqual(["motion.contract-mismatch"]);
    expect(found[0]).toMatchObject({
      expected: "main.ts#c",
      actual: "main.ts#c2",
    });
    expect(
      codes(
        fails(
          including((d) => {
            named(sceneOf(d).instances, "one").play = {
              animation: "main.ts#q_clip",
              start: 0.5,
            };
          }),
        ),
      ),
    ).toEqual(["motion.contract-mismatch"]);
  });

  test("static track and key validation", () => {
    const keyTime = (i: number, time: number) =>
      failing((d) => {
        Object.assign(at(trackOf(d, "a").keys, i), { time });
      });
    expect(keyTime(1, 3)).toEqual(["motion.key-range"]);
    expect(keyTime(1, -0.5)).toEqual(["motion.key-range"]);
    expect(keyTime(2, 1)).toEqual(["motion.key-order"]);
    expect(keyTime(0, 1.5)).toEqual(["motion.key-order"]);
    expect(
      failing((d) => {
        clip(d).duration = 0;
      }),
    ).toContain("motion.duration");
    expect(
      failing((d) => {
        named(clip(d).events, "start").time = 2.5;
      }),
    ).toEqual(["motion.event-time"]);
    expect(
      failing((d) => {
        trackOf(d, "a").target = "zzz";
      }),
    ).toEqual(["motion.unknown-target"]);
    expect(
      failing((d) => {
        trackOf(d, "arm").target = "nope";
      }),
    ).toEqual(["motion.unknown-target"]);
    expect(
      failing((d) => {
        Object.assign(trackOf(d, "root"), { property: "rotate", target: "a" });
      }),
    ).toEqual(["motion.duplicate-track"]);
    expect(
      failing((d) => {
        d<"pose">("p1").rotations?.push({ bone: "a", value: [0, 0, 20] });
      }),
    ).toEqual(["motion.duplicate-channel"]);
  });

  test("a base pose must come from the animation's own contract", () => {
    expect(
      codes(
        fails(
          including((d) => {
            clip(d).basePose = "main.ts#q";
          }),
        ),
      ),
    ).toEqual(["motion.contract-mismatch"]);
  });
});

describe("compositions", () => {
  const model = ok(BASE);
  const scene = model.find("composition", "main.ts#scene");

  test("instances keep placement, pose, clip timing and alignment; duration is inferred", () => {
    expect(scene?.instances.map((i) => i.name)).toEqual(["one", "two"]);
    expect(scene?.instances[0]).toMatchObject({
      asset: "main.ts#thing",
      position: [1, 0, 0],
      pose: "main.ts#p1",
      clip: { animation: "main.ts#clip", start: 0.5, end: 2.5 },
      align: null,
    });
    expect(scene?.instances[1]).toMatchObject({
      asset: "main.ts#thing2",
      rig: "main.ts#r",
      align: { anchor: "base", targetInstance: "one", targetAnchor: "tip" },
      clip: null,
    });
    expect(scene?.duration).toBe(2.5);
    expect(scene?.durationInferred).toBe(true);
    expect(scene?.instances[0]?.partitions.map((p) => p.id)).toEqual([
      "body",
      "cloth/front",
      "cloth/back",
    ]);
    expect(scene?.instances[1]?.partitions.map((p) => p.id)).toEqual([
      "body",
      "cloth",
      "hat",
    ]);
  });

  test("duration: explicit wins (shorter or longer), constraints extend the inferred value, static is zero", () => {
    const resolved = (b: ReturnType<typeof change>) =>
      ok(b).find("composition", "main.ts#scene");
    const withDur = (n: number) =>
      resolved(
        change((d) => {
          sceneOf(d).duration = n;
        }),
      );
    expect(withDur(1)).toMatchObject({ duration: 1, durationInferred: false });
    expect(withDur(9)).toMatchObject({ duration: 9, durationInferred: false });
    expect(
      resolved(withC(follow("two", "arm", to("one", "tip"), 1, 4)))?.duration,
    ).toBe(4);
    const still = change((d) => {
      sceneOf(d).instances = [{ name: "x", asset: "main.ts#thing" }];
    });
    expect(resolved(still)?.duration).toBe(0);
  });

  test("placement and reference errors", () => {
    const two = (patch: object) =>
      failing((d) => {
        Object.assign(named(sceneOf(d).instances, "two"), patch);
      });
    const align = (anchor: string, inst: string, target: string) =>
      two({ align: { anchor, target: to(inst, target) } });
    expect(two({ position: [1, 0, 0] })).toEqual([
      "composition.conflicting-placement",
    ]);
    expect(align("nope", "one", "tip")).toEqual(["composition.unknown-anchor"]);
    expect(align("base", "one", "nope")).toEqual([
      "composition.unknown-anchor",
    ]);
    expect(align("base", "zzz", "tip")).toEqual([
      "composition.unknown-instance",
    ]);
    expect(
      failing((d) => {
        named(sceneOf(d).instances, "one").play = {
          animation: "main.ts#clip",
          start: -1,
        };
      }),
    ).toEqual(["composition.clip-start"]);
    expect(two({ name: "one" })).toContain("composition.duplicate-instance");
    expect(two({ asset: "main.ts#p1" })).toEqual(["ref.wrong-kind"]);
  });

  test("align dependencies must be acyclic", () => {
    const align = (name: string, target: string) =>
      failing((d) => {
        const i = named(sceneOf(d).instances, name);
        delete i.position;
        i.align = {
          anchor: "base",
          target: to(target, name === "one" ? "base" : "tip"),
        };
      });
    expect(align("one", "two")).toEqual(["composition.align-cycle"]);
    expect(align("two", "two")).toEqual(["composition.align-cycle"]);
  });

  test("follow and plant: references, times and conflicts", () => {
    const code = (...c: Constraints) => codes(fails(withC(...c)));
    expect(
      ok(withC(follow("one", "arm", to("two", "foot"), 0, 1))).find(
        "composition",
        "main.ts#scene",
      )?.constraints,
    ).toEqual([
      expect.objectContaining({
        kind: "follow",
        instance: "one",
        chain: "arm",
        targetInstance: "two",
        targetAnchor: "foot",
        start: 0,
        end: 1,
      }),
    ]);
    expect(code(follow("one", "zzz", to("two", "foot"), 0, 1))).toEqual([
      "composition.unknown-chain",
    ]);
    expect(code(follow("one", "arm", to("two", "zzz"), 0, 1))).toEqual([
      "composition.unknown-anchor",
    ]);
    expect(code(follow("one", "arm", to("nobody", "foot"), 0, 1))).toEqual([
      "composition.unknown-instance",
    ]);
    expect(code(plant("one", "arm", 1, 0.5))).toEqual([
      "composition.constraint-time",
    ]);
    expect(code(plant("one", "arm", -1, 2))).toEqual([
      "composition.constraint-time",
    ]);
    expect(
      code(plant("one", "leg", 0, 1), plant("one", "leg", 0.5, 2)),
    ).toEqual(["composition.constraint-conflict"]);
    expect(
      code(
        plant("one", "leg", 0, 1),
        follow("one", "leg", to("two", "foot"), 1, 2),
      ),
    ).toEqual(["composition.constraint-conflict"]);
    // disjoint intervals and different chains are fine
    expect(
      ok(
        withC(
          plant("one", "leg", 0, 1),
          plant("one", "leg", 1.5, 2),
          plant("two", "leg", 0, 2),
        ),
      ).find("composition", "main.ts#scene")?.constraints,
    ).toHaveLength(3);
  });

  test("dependency cycles between follow constraints are found; independent chains are not false positives", () => {
    const code = (...c: Constraints) => codes(fails(withC(...c)));
    const fine = (...c: Constraints) =>
      expect(
        ok(withC(...c)).find("composition", "main.ts#scene"),
      ).toBeDefined();
    // a chain end following its own result
    expect(code(follow("one", "arm", to("one", "tip"), 0, 1))).toEqual([
      "composition.follow-cycle",
    ]);
    // two instances following each other's results at the same time
    expect(
      code(
        follow("one", "arm", to("two", "tip"), 0, 2),
        follow("two", "arm", to("one", "tip"), 1, 3),
      ),
    ).toEqual(["composition.follow-cycle"]);
    // the same references at disjoint times are not a cycle
    fine(
      follow("one", "arm", to("two", "tip"), 0, 1),
      follow("two", "arm", to("one", "tip"), 2, 3),
    );
    // anchors on a bone another chain cannot influence: no dependency, no error
    fine(
      follow("one", "arm", to("two", "foot"), 0, 2),
      follow("two", "arm", to("one", "foot"), 0, 2),
    );
    // but a leg anchor does depend on a followed leg chain
    expect(
      code(
        follow("one", "leg", to("two", "foot"), 0, 2),
        follow("two", "leg", to("one", "foot"), 0, 2),
      ),
    ).toEqual(["composition.follow-cycle"]);
  });
});

test("geometry referenced by appearances is evaluated too", () => {
  const model = ok(BASE);
  expect(geometryIn(model, "cube").volume?.occupiedCount).toBe(1);
});

// ---- A1.2 partition identity and A1.3 position-precise follow dependencies ----------------------

describe("direct parts and a sublayer named default are distinct partitions", () => {
  const variant = change((d) => {
    const body = named(app(d).layers, "body");
    body.priority = 3;
    body.sublayers = [
      {
        name: "default",
        parts: [{ name: "inner", geometry: "main.ts#cube", attach: "a" }],
      },
    ];
  });

  test("both partitions survive with their own membership and identity", () => {
    const model = ok(variant);
    const found = model.find("appearance", "main.ts#app");
    expect(
      found?.partitions
        .slice(0, 2)
        .map((p) => [p.id, p.layer, p.sublayer, p.priority, p.parts]),
    ).toEqual([
      ["body", "body", null, 3, ["core"]],
      ["body/default", "body", "default", 3, ["inner"]],
    ]);
    expect(
      model
        .find("composition", "main.ts#scene")
        ?.instances[0]?.partitions.map((p) => p.id),
    ).toEqual(["body", "body/default", "cloth/front", "cloth/back"]);
  });
});

describe("follow dependencies are position-precise", () => {
  // chain arm = a -> b: `pivot` sits on the chain root's joint, `off` is offset from it
  const rigged = (...constraints: Constraints) =>
    change((d) => {
      contract(d).anchors?.push(
        { name: "pivot", bone: "a" },
        { name: "off", bone: "a" },
      );
      theRig(d).anchors?.push(
        { name: "pivot", position: [0, 0, 0] },
        { name: "off", position: [0, 0.25, 0] },
      );
      sceneOf(d).constraints = constraints;
    });

  test("an anchor on the followed chain's own root pivot is not a cycle", () => {
    const r = ok(rigged(follow("one", "arm", to("one", "pivot"), 0, 1)));
    expect(r.find("composition", "main.ts#scene")?.constraints).toMatchObject([
      { kind: "follow", targetAnchor: "pivot" },
    ]);
  });

  test("anchors that the chain does move still form cycles; other instances' pivots do not", () => {
    expect(
      codes(fails(rigged(follow("one", "arm", to("one", "off"), 0, 1)))),
    ).toEqual(["composition.follow-cycle"]);
    expect(
      ok(
        rigged(
          follow("one", "arm", to("two", "pivot"), 0, 1),
          follow("two", "arm", to("one", "pivot"), 0, 1),
        ),
      ).find("composition", "main.ts#scene")?.constraints,
    ).toHaveLength(2);
  });
});
