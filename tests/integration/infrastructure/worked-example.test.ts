import { describe, expect, test } from "bun:test";
import { fill, geometry, include } from "../../../src/author/index";
import { compileBundle } from "../../../src/domain";
import {
  evaluateModules,
  exampleBundle,
  exampleModules,
} from "../../fixtures/realization/example";
import {
  bundle,
  cellKeys,
  codes,
  geometryIn,
  ok,
} from "../../unit/domain/helpers";

const near = (got: readonly number[] | undefined, want: number[]) => {
  for (const [i, v] of want.entries())
    expect(got?.[i] as number).toBeCloseTo(v, 12);
};
const modules = exampleModules();
const model = ok(exampleBundle());
const S = "geometry.ts#";

describe("worked example: five modules evaluated as ordinary source", () => {
  test("all five modules are found in the documentation and form one bundle", () => {
    expect(Object.keys(modules).sort()).toEqual([
      "geometry.ts",
      "humanoid.ts",
      "motion.ts",
      "scene.ts",
      "worker.ts",
    ]);
    expect(model.entries).toEqual(["scene.ts"]);
  });

  test("entering through worker.ts declares only the worker's own dependencies", () => {
    const worker = evaluateModules(modules, "worker.ts");
    const kinds = new Set(worker.declarations.map((d) => d.kind));
    expect(compileBundle(worker).ok).toBe(true);
    expect(kinds.has("composition")).toBe(false);
    expect(kinds.has("asset")).toBe(true);
  });

  test("torso: 32 occupied 10 cm cells, physical size 0.4 x 0.4 x 0.2", () => {
    const torso = geometryIn(model, `${S}torso`);
    expect(torso.volume?.occupiedCount).toBe(32);
    expect(torso.size).toEqual([4, 4, 2]);
    expect(torso.physicalSize).toEqual([0.4, 0.4, 0.2]);
    expect(torso.volume?.materialCounts()).toEqual(new Map([[`${S}skin`, 32]]));
  });

  test("head: hair on top, two eyes only on the +Z face", () => {
    const head = geometryIn(model, `${S}head`);
    expect(head.volume?.occupiedCount).toBe(30 * 30 * 25);
    expect(head.physicalSize).toEqual([0.3, 0.3, 0.25]);
    const cells = head.volume?.cells() ?? [];
    const eyes = cells.filter((c) => c.material.id === `${S}eyes`);
    // two 5 cm cubes; the face layer is z = 20..24
    expect(eyes).toHaveLength(2 * 5 * 5 * 5);
    expect(eyes.every((c) => c.z >= 20 && c.y >= 15 && c.y <= 19)).toBe(true);
    expect(eyes.filter((c) => c.x < 15)).toHaveLength(125);
    const hair = cells.filter((c) => c.material.id === `${S}hair`);
    expect(hair).toHaveLength(30 * 5 * 25);
    expect(hair.every((c) => c.y >= 25)).toBe(true);
  });

  test("other geometry oracles: crate hole, arm, sleeve, leg, shirt", () => {
    const n = (id: string) =>
      geometryIn(model, `${S}${id}`).volume?.occupiedCount;
    expect(n("crate_box")).toBe(27 - 2);
    const crate = cellKeys(model, `${S}crate_box`);
    expect(crate).not.toContain(`1,1,1=${S}oak`);
    expect(crate).not.toContain(`1,2,1=${S}oak`);
    expect(crate).toContain(`1,0,1=${S}oak`);
    expect([
      n("arm"),
      n("hand"),
      n("leg"),
      n("green_sleeve"),
      n("green_shirt"),
      n("blue_shirt"),
    ]).toEqual([3, 1, 24, 2, 32, 32]);
    expect(geometryIn(model, `${S}crate_box`).physicalSize).toEqual([
      0.3, 0.3, 0.3,
    ]);
  });

  test("shared rig contract, concrete rig, chains and anchors", () => {
    const worker = model.find("rig", "humanoid.ts#worker");
    expect(worker?.contract).toBe("humanoid.ts#humanoid");
    expect(
      worker?.chains.map((c) => [c.name, c.bones, c.segmentLengths, c.pole]),
    ).toEqual([
      [
        "right_arm",
        ["right_upper_arm", "right_forearm", "right_hand"],
        [0.3, 0.3],
        [-0.64, 0.64, -0.16],
      ],
      [
        "left_arm",
        ["left_upper_arm", "left_forearm", "left_hand"],
        [0.3, 0.3],
        [0.64, 0.64, -0.16],
      ],
    ]);
    expect(worker?.anchors.map((a) => a.name)).toEqual([
      "forward",
      "right_grip",
      "left_grip",
    ]);
    // anatomical right is -X: the right shoulder is at x = -0.25, and the rest hand is 0.6 below it
    const hand = worker?.bones.find((b) => b.name === "right_hand");
    near(hand?.world.position, [-0.25, 0.35, 0]);
    near(
      worker?.bones.find((b) => b.name === "left_upper_arm")?.world.position,
      [0.25, 0.95, 0],
    );
    expect(
      worker?.anchors.find((a) => a.name === "forward")?.world.quaternion,
    ).toEqual([0, 0, 0, 1]);
    expect(model.find("rig_contract", "humanoid.ts#humanoid")?.root).toBe(
      "root",
    );
  });

  test("the two workers share one concrete rig; only the shirt layer differs", () => {
    const green = model.find("appearance", "worker.ts#worker_green");
    const blue = model.find("appearance", "worker.ts#worker_blue");
    expect(green?.rig).toBe("humanoid.ts#worker");
    expect(blue?.rig).toBe("humanoid.ts#worker");
    expect(green?.layers.map((l) => [l.name, l.priority])).toEqual([
      ["body", 0],
      ["legs", 20],
      ["shirt", 40],
    ]);
    expect(blue?.layers.map((l) => [l.name, l.priority])).toEqual(
      green?.layers.map((l) => [l.name, l.priority]),
    );
    // body and legs are identical; the shirt layer swaps geometry only
    expect(blue?.layers[0]).toEqual(green?.layers[0]);
    expect(blue?.layers[1]).toEqual(green?.layers[1]);
    const shirtGeoms = (a: typeof green) =>
      a?.layers[2]?.sublayers.map((s) => [
        s.name,
        s.parts.map((p) => [p.name, p.geometry, p.attach, p.position]),
      ]);
    expect(shirtGeoms(green)).toEqual([
      [
        "torso",
        [["shirt_body", "geometry.ts#green_shirt", "torso", [-0.2, 0, -0.1]]],
      ],
      [
        "sleeves",
        [
          [
            "right_sleeve",
            "geometry.ts#green_sleeve",
            "right_upper_arm",
            [-0.05, -0.2, -0.05],
          ],
          [
            "left_sleeve",
            "geometry.ts#green_sleeve",
            "left_upper_arm",
            [-0.05, -0.2, -0.05],
          ],
        ],
      ],
    ]);
    expect(shirtGeoms(blue)).toEqual([
      [
        "torso",
        [["shirt_body", "geometry.ts#blue_shirt", "torso", [-0.2, 0, -0.1]]],
      ],
      [
        "sleeves",
        [
          [
            "right_sleeve",
            "geometry.ts#blue_sleeve",
            "right_upper_arm",
            [-0.05, -0.2, -0.05],
          ],
          [
            "left_sleeve",
            "geometry.ts#blue_sleeve",
            "left_upper_arm",
            [-0.05, -0.2, -0.05],
          ],
        ],
      ],
    ]);
    expect(model.find("asset", "worker.ts#green_worker")?.footprint).toEqual({
      min: [-0.2, 0, -0.1],
      max: [0.2, 0, 0.1],
    });
    expect(model.find("asset", "worker.ts#blue_worker")?.appearance).toBe(
      "worker.ts#worker_blue",
    );
  });

  test("shared motion: pose, clip, target track, events", () => {
    const reach = model.find("animation", "motion.ts#reach");
    expect(reach).toMatchObject({
      contract: "humanoid.ts#humanoid",
      duration: 0.8,
      loop: false,
      basePose: "motion.ts#ready",
    });
    expect(
      reach?.tracks.map((t) => [
        t.property,
        t.target,
        t.space,
        t.interpolation,
      ]),
    ).toEqual([
      ["rotate", "head", null, "linear"],
      ["target", "right_arm", "asset", "linear"],
    ]);
    expect(reach?.tracks[1]?.keys).toEqual([
      { time: 0, value: [-0.25, 0.35, 0] },
      { time: 0.4, value: [-0.28, 0.72, 0.28] },
      { time: 0.8, value: [-0.28, 0.72, 0.28] },
    ]);
    expect(reach?.events).toEqual([
      { time: 0.4, name: "contact", payload: null },
    ]);
    expect(reach?.rootMotion).toEqual({
      bone: "root",
      translate: false,
      rotate: false,
    });
  });

  test("both compositions: same rig and clip, four actor partitions plus one prop partition, 0.8 s", () => {
    for (const [name, asset, appearance] of [
      ["green_reach", "worker.ts#green_worker", "worker.ts#worker_green"],
      ["blue_reach", "worker.ts#blue_worker", "worker.ts#worker_blue"],
    ] as const) {
      const c = model.find("composition", `scene.ts#${name}`);
      expect(c?.duration).toBe(0.8);
      expect(c?.durationInferred).toBe(false);
      expect(c?.instances.map((i) => i.name)).toEqual(["actor", "prop"]);
      const [actor, prop] = c?.instances ?? [];
      expect(actor).toMatchObject({
        asset,
        appearance,
        rig: "humanoid.ts#worker",
        contract: "humanoid.ts#humanoid",
        clip: { animation: "motion.ts#reach", start: 0, end: 0.8 },
        position: [0, 0, 0],
      });
      expect(actor?.partitions.map((p) => p.id)).toEqual([
        "body",
        "legs",
        "shirt/torso",
        "shirt/sleeves",
      ]);
      expect(actor?.partitions.map((p) => p.priority)).toEqual([0, 20, 40, 40]);
      expect(prop).toMatchObject({
        asset: "scene.ts#crate",
        rig: "scene.ts#crate_rig",
        position: [-0.43, 0.42, 0.13],
        clip: null,
      });
      expect(prop?.partitions.map((p) => p.id)).toEqual(["body"]);
      expect(
        (actor?.partitions.length ?? 0) + (prop?.partitions.length ?? 0),
      ).toBe(5);
      expect(c?.constraints).toEqual([
        expect.objectContaining({
          kind: "follow",
          instance: "actor",
          chain: "right_arm",
          targetInstance: "prop",
          targetAnchor: "handle",
          start: 0.4,
          end: 0.8,
        }),
      ]);
    }
    expect(model.find("rig", "scene.ts#crate_rig")?.anchors[0]).toMatchObject({
      name: "handle",
      position: [0.15, 0.3, 0.15],
    });
    expect(model.find("asset", "scene.ts#crate")?.bounds).toEqual({
      min: [0, 0, 0],
      max: [0.3, 0.3, 0.3],
    });
  });

  test("production profile: eight named views in 45-degree order, equal to 'directions 8'", () => {
    const game = model.find("production", "scene.ts#game");
    expect(game?.views.map((v) => [v.index, v.name, v.azimuth])).toEqual([
      [0, "front", 0],
      [1, "front_left", 45],
      [2, "left", 90],
      [3, "back_left", 135],
      [4, "back", 180],
      [5, "back_right", 225],
      [6, "right", 270],
      [7, "front_right", 315],
    ]);
    expect(game).toMatchObject({
      elevation: 45,
      pixelsPerUnit: 80,
      fps: 10,
      depthRange: { min: -3.2, max: 3.2 },
      lightingSpace: "world",
      ambient: 1,
      lights: [],
      unlit: true,
      channels: ["color", "depth"],
      depthCompatible: true,
    });
    const generated = ok(
      mutate0(exampleBundle(), (d) => {
        delete d.views;
        d.directions = 8;
      }),
    );
    expect(generated.find("production", "scene.ts#game")?.views).toEqual(
      game?.views,
    );
  });

  test("corrupting the example is detected: a wrong-grid include fails with located diagnostics", () => {
    const coarse = geometry({
      key: "coarse",
      size: [1, 1, 1],
      cellCm: 10,
      operations: [fill("#FFFFFF")],
    });
    const bad = geometry({
      key: "bad",
      size: [20, 20, 20],
      cellCm: 1,
      operations: [include(coarse)],
    });
    const b = exampleBundle();
    b.declarations.push(...bundle(bad).declarations);
    const r = compileBundle(b);
    expect(r.ok).toBe(false);
    expect(codes(r.diagnostics)).toEqual(["geometry.include-density"]);
    expect(r.diagnostics[0]?.declaration).toBe("main.ts#bad");
  });
});

function mutate0(
  b: ReturnType<typeof exampleBundle>,
  edit: (d: { views?: unknown; directions?: number }) => void,
) {
  const d = b.declarations.find((x) => x.id === "scene.ts#game");
  if (!d) throw new Error("no game profile");
  edit(d as never);
  return b;
}
