import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  composition,
  defineModel,
  fill,
  geometry,
  jointRig,
  material,
  model,
  physicalAsset,
  rig,
  rigContract,
  string,
} from "../../../src/author/index";
import { instance } from "../../../src/author/values";
import {
  assembleScene,
  authorPhysical,
  mergeWires,
} from "../../../src/authoring/scene";
import { wireForTarget } from "../../../src/authoring/wire";
import { compileBundle } from "../../../src/domain";
import { repoRegistry } from "../authoring/helpers";

const ROOT = join(import.meta.dir, "../../..");

// A tiny asymmetric cabinet. All numbers below are chosen so that the expectations follow by hand.
const leaf = model({
  key: "leaf",
  geometry: [
    geometry({
      key: "core",
      size: [2, 1, 1],
      cellCm: 1,
      operations: [
        fill(material("a", "#B08050"), { from: [0, 0, 0], to: [0, 0, 0] }),
        fill(material("b", "#805030"), { from: [1, 0, 0], to: [1, 0, 0] }),
      ],
    }),
  ],
  pieces: [{ key: "slab", sizeCm: [20, 10, 2], material: "#C09060" }],
  regions: [
    { id: "grip", kind: "frame", role: "grip_frame", positionCm: [18, 5, 2] },
    {
      id: "face",
      kind: "planar_region",
      role: "panel_surface",
      positionCm: [0, 0, 2],
      sizeCm: [20, 10],
      stepCm: 1,
    },
  ],
  effects: [
    {
      region: "face",
      use: "detailing.pattern",
      parameters: { kind: "fill", rect_cm: [1, 1, 5, 4], color: "#FF0000" },
    },
  ],
});

const cabinet = defineModel({ tone: string({ default: "#606060" }) }, (p) => ({
  partitions: [
    { name: "box", priority: 0 },
    { name: "moving", priority: 1 },
  ],
  // the mount is turned 90 degrees about +Y, the leaf sits inside it
  children: [
    {
      key: "frame",
      partition: "box",
      inline: {
        pieces: [{ key: "f", sizeCm: [30, 4, 4], material: p.tone }],
      },
    },
    {
      key: "mount",
      positionCm: [40, 0, 0],
      rotation: [0, 90, 0],
      partition: "moving",
      inline: {
        children: [{ key: "leaf", use: leaf, positionCm: [0, 0, 0] }],
      },
    },
    {
      key: "tag",
      positionCm: [0, 4, 0],
      partition: "box",
      inline: {
        pieces: [{ key: "t", sizeCm: [2, 2, 2], material: "#202020" }],
      },
    },
  ],
}));

/** The hinge at (40, 0, 0) cm, off the origin, with a 90-degree rest rotation of its own. */
const contractRig = jointRig({
  key: "tiny",
  joints: [
    ["root", null, [0, 0, 0]],
    ["hinge", "root", [40, 0, 0]],
    ["latch", "root", [0, 4, 0]],
  ],
  anchors: [{ name: "handle", bone: "hinge" }],
});

const asset = (key: string, tone?: string) =>
  physicalAsset({
    key,
    model: cabinet,
    ...(tone ? { parameters: { tone } } : {}),
    rig: contractRig,
    bindings: { mount: "hinge", tag: "latch" },
    anchors: { handle: "mount/leaf:grip" },
  });

describe("articulation of a resolved asset", () => {
  test("subtrees follow the closest bound ancestor and the rest pose is the authored assembly", async () => {
    const reg = await repoRegistry();
    const a = authorPhysical(reg, asset("cab"));
    const report = a.lowered.articulation;
    expect(report?.components).toEqual([
      { path: "", bone: "root", boundBy: null },
      { path: "frame", bone: "root", boundBy: null },
      { path: "mount", bone: "hinge", boundBy: "mount" },
      { path: "mount/leaf", bone: "hinge", boundBy: "mount" },
      { path: "tag", bone: "latch", boundBy: "tag" },
    ]);
    // leaf grip (18,5,2) under a +90 deg Y mount at x=40 is (42, 5, -18) cm; minus the hinge
    expect(report?.anchors[0]?.position).toEqual([0.02, 0.05, -0.18]);
    expect(report?.anchors[0]?.rotation).toEqual([0, 90, 0]);
    expect(compileBundle(a.lowered.bundle).ok).toBe(true);
  });

  test("a turned rest bone is inverted as a frame, not by subtracting angles", async () => {
    const reg = await repoRegistry();
    const contract = rigContract({
      key: "turned_contract",
      bones: [{ name: "root" }, { name: "hinge", parent: "root" }],
      anchors: [{ name: "handle", bone: "hinge" }],
    });
    const def = physicalAsset({
      key: "cab",
      model: cabinet,
      rig: rig({
        key: "turned",
        contract,
        bones: [
          { name: "root", position: [0, 0, 0] },
          { name: "hinge", position: [0.4, 0, 0], rotation: [0, 90, 0] },
        ],
      }),
      bindings: { mount: "hinge" },
      anchors: { handle: "mount/leaf:grip" },
    });
    // the grip is (0.02, 0.05, -0.18) from the joint; seen from a frame turned +90 about +Y
    const anchor = authorPhysical(reg, def).lowered.articulation?.anchors[0];
    expect(anchor?.position).toEqual([0.18, 0.05, 0.02]);
    expect(anchor?.rotation).toEqual([0, 0, 0]);
  });

  test("an explicit child binding overrides the subtree binding", async () => {
    const reg = await repoRegistry();
    const def = physicalAsset({
      key: "cab",
      model: cabinet,
      rig: jointRig({
        key: "bare",
        joints: [
          ["root", null, [0, 0, 0]],
          ["hinge", "root", [40, 0, 0]],
          ["latch", "root", [0, 4, 0]],
        ],
      }),
      bindings: { mount: "hinge", "mount/leaf": "latch" },
    });
    const c = authorPhysical(reg, def).lowered.articulation?.components;
    expect(c?.find((x) => x.path === "mount")?.bone).toBe("hinge");
    expect(c?.find((x) => x.path === "mount/leaf")?.bone).toBe("latch");
  });

  test("bad declarations fail with their path", async () => {
    const reg = await repoRegistry();
    const bad = (extra: object) => () =>
      authorPhysical(
        reg,
        physicalAsset({ key: "cab", model: cabinet, ...extra }),
      );
    expect(bad({ rig: contractRig, bindings: { door: "hinge" } })).toThrow(
      /does not exist/,
    );
    expect(bad({ rig: contractRig, bindings: { mount: "wing" } })).toThrow(
      /not a bone/,
    );
    expect(bad({ rig: contractRig, anchors: { knob: "mount:grip" } })).toThrow(
      /does not declare/,
    );
    expect(
      bad({ rig: contractRig, anchors: { handle: "mount/leaf:nope" } }),
    ).toThrow(/unknown region/);
    // the region is carried by the root, the anchor belongs to the hinge
    expect(
      bad({ rig: contractRig, anchors: { handle: "mount/leaf:grip" } }),
    ).toThrow(/carried by bone 'root'/);
    expect(bad({ bindings: { mount: "hinge" } })).toThrow(/names no rig/);
  });

  test("two configurations keep identity, partitions and appearance apart", async () => {
    const reg = await repoRegistry();
    const one = asset("one");
    const two = asset("two", "#304080");
    const scene = assembleScene(reg, { bundles: [], physical: [one, two] });
    const ids = scene.wire?.layers.map((l) => l.id) ?? [];
    expect(new Set(ids).size).toBe(ids.length);
    for (const b of scene.wire?.bindings ?? [])
      for (const m of b.layers) expect(ids).toContain(m.layer);
    const only = wireForTarget(
      scene.wire as NonNullable<typeof scene.wire>,
      scene.bundle,
      { kind: "asset", id: "two" },
    );
    expect(only?.bindings.every((b) => b.asset === "authoring#two")).toBe(true);
    expect(only?.layers.length).toBeGreaterThan(0);
    // occupancy and partitions are the static model's: articulation only moves bone ownership
    const still = authorPhysical(
      reg,
      physicalAsset({ key: "one", model: cabinet }),
    );
    const moved = authorPhysical(reg, one);
    expect(moved.flat.partitions).toEqual(still.flat.partitions);
    expect(moved.flat.pieces.length).toBe(still.flat.pieces.length);
    const shapes = (a: typeof moved) =>
      a.lowered.bundle.declarations.filter((d) => d.kind === "geometry");
    expect(shapes(moved)).toEqual(shapes(still));
  });

  test("merging wires renames layers per asset", () => {
    const wire = (color: string) => ({
      version: 1 as const,
      layers: [{ id: "l0", color }],
      bindings: [{ asset: color, layers: [{ layer: "l0" }] }],
    });
    const merged = mergeWires([wire("x"), null, wire("y")] as never);
    expect(merged?.layers.map((l) => l.id)).toEqual(["a0_l0", "a1_l0"]);
    expect(merged?.bindings.map((b) => b.layers.map((m) => m.layer))).toEqual([
      ["a0_l0"],
      ["a1_l0"],
    ]);
  });

  test("compositions instance physical assets directly", async () => {
    const reg = await repoRegistry();
    const a = asset("cab");
    const scene = composition({
      key: "pair",
      duration: 1,
      instances: [instance("x", a), instance("y", a, { position: [2, 0, 0] })],
    });
    const { bundleOf } = await import("../../../src/author/bundle");
    const built = assembleScene(reg, {
      bundles: [bundleOf("workspace", [scene])],
      physical: [a],
    });
    expect(built.assets.length).toBe(1);
    expect(compileBundle(built.bundle).ok).toBe(true);
  });

  test("the reference sources assemble", async () => {
    const reg = await repoRegistry();
    const { selectDefinitions } = await import("../../../src/author/select");
    const files = [
      "humanoid",
      "quadruped",
      "doors",
      "interaction",
      "profiles",
    ].map((n) => join(ROOT, "productions/motion_reference", `${n}.ts`));
    const selected = selectDefinitions(
      ROOT,
      files,
      ROOT,
      "workspace/",
      join(ROOT, "library"),
    );
    const scene = assembleScene(reg, {
      bundles: selected.bundles,
      physical: selected.physical,
      locate: selected.locate,
    });
    expect(scene.assets.map((a) => a.lowered.articulation !== null)).toEqual(
      scene.assets.map(() => true),
    );
    expect(scene.assets.length).toBe(5);
  });
});
