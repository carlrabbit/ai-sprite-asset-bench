import { describe, expect, test } from "bun:test";
import { compile } from "../../../src/dsl";
import { exampleDocuments } from "./example";
import { cellKeys, codes, compileEntry, geometry, ok } from "./helpers";

const files = exampleDocuments();
const model = ok(files, "scene.voxel");

describe("worked example: five documents through the real entrypoint", () => {
  test("all five documents are found in the documentation and loaded as one closure", () => {
    expect(Object.keys(files).sort()).toEqual([
      "geometry.voxel",
      "humanoid.voxel",
      "motion.voxel",
      "scene.voxel",
      "worker.voxel",
    ]);
    expect(model.entries).toEqual(["scene.voxel"]);
    expect([...model.documents].sort()).toEqual(Object.keys(files).sort());
    expect(model.documents[0]).toBe("scene.voxel");
  });

  test("entering through worker.voxel or listing several entries resolves the same declarations", () => {
    const both = compile(files, { entries: ["worker.voxel", "scene.voxel"] });
    expect(both.ok && both.model.declarations.length).toBe(
      model.declarations.length,
    );
    const worker = compileEntry(files, "worker.voxel");
    expect(worker.ok && [...worker.model.documents].sort()).toEqual([
      "geometry.voxel",
      "humanoid.voxel",
      "worker.voxel",
    ]);
  });

  test("torso: 32 occupied cells at density 8, physical size 0.5 x 0.5 x 0.25", () => {
    const torso = geometry(model, "geometry.voxel#torso");
    expect(torso.form).toBe("instance");
    expect(torso.template).toBe("geometry.voxel#block");
    expect(torso.volume?.occupiedCount).toBe(32);
    expect(torso.density).toBe(8);
    expect(torso.size).toEqual([4, 4, 2]);
    expect(torso.physicalSize).toEqual([0.5, 0.5, 0.25]);
    expect(torso.bindings).toEqual([
      { name: "width", value: 4 },
      { name: "height", value: 4 },
      { name: "depth", value: 2 },
      expect.objectContaining({ name: "surface" }),
    ]);
    expect(torso.volume?.materialCounts()).toEqual(
      new Map([["geometry.voxel#skin", 32]]),
    );
    expect(geometry(model, "geometry.voxel#block").volume).toBeNull();
  });

  test("head: 180 occupied cells at density 16, hair on top, eyes only on the +Z face", () => {
    const head = geometry(model, "geometry.voxel#head");
    expect(head.volume?.occupiedCount).toBe(180);
    expect(head.density).toBe(16);
    expect(head.physicalSize).toEqual([0.375, 0.375, 0.3125]);
    const eyes = head.volume
      ?.cells()
      .filter((c) => c.material.id === "geometry.voxel#eyes");
    // z = 4 is the +Z face; the eye row is the fourth row from the top (y = 3), at x = 1 and x = 4
    expect(eyes?.map((c) => [c.x, c.y, c.z]).sort()).toEqual([
      [1, 3, 4],
      [4, 3, 4],
    ]);
    const hair =
      head.volume
        ?.cells()
        .filter((c) => c.material.id === "geometry.voxel#hair") ?? [];
    expect(hair).toHaveLength(6 * 5);
    expect(hair.every((c) => c.y === 5)).toBe(true);
    expect(head.volume?.materialCounts().get("geometry.voxel#skin")).toBe(
      180 - 30 - 2,
    );
  });

  test("other geometry oracles: crate hole, arm, sleeve, leg, shirt", () => {
    const n = (id: string) =>
      geometry(model, `geometry.voxel#${id}`).volume?.occupiedCount;
    expect(n("crate")).toBe(27 - 2);
    expect(cellKeys(model, "geometry.voxel#crate")).not.toContain(
      "1,1,1=geometry.voxel#oak",
    );
    expect(cellKeys(model, "geometry.voxel#crate")).not.toContain(
      "1,2,1=geometry.voxel#oak",
    );
    expect(cellKeys(model, "geometry.voxel#crate")).toContain(
      "1,0,1=geometry.voxel#oak",
    );
    expect([
      n("arm"),
      n("hand"),
      n("leg"),
      n("green_sleeve"),
      n("green_shirt"),
      n("blue_shirt"),
    ]).toEqual([3, 1, 24, 2, 32, 32]);
    expect(geometry(model, "geometry.voxel#crate").physicalSize).toEqual([
      0.375, 0.375, 0.375,
    ]);
  });

  test("shared rig contract, concrete rig, chains and anchors", () => {
    const worker = model.find("rig", "humanoid.voxel#worker");
    expect(worker?.contract).toBe("humanoid.voxel#humanoid");
    expect(
      worker?.chains.map((c) => [c.name, c.bones, c.segmentLengths, c.pole]),
    ).toEqual([
      [
        "right_arm",
        ["right_upper_arm", "right_forearm", "right_hand"],
        [0.375, 0.375],
        [-0.8, 0.8, -0.2],
      ],
      [
        "left_arm",
        ["left_upper_arm", "left_forearm", "left_hand"],
        [0.375, 0.375],
        [0.8, 0.8, -0.2],
      ],
    ]);
    expect(worker?.anchors.map((a) => a.name)).toEqual([
      "forward",
      "right_grip",
      "left_grip",
    ]);
    // anatomical right is -X: the right shoulder is at x = -0.3125, and the rest hand is 0.75 below it
    const hand = worker?.bones.find((b) => b.name === "right_hand");
    expect(hand?.world.position).toEqual([-0.3125, 0.4375, 0]);
    expect(
      worker?.bones.find((b) => b.name === "left_upper_arm")?.world.position,
    ).toEqual([0.3125, 1.1875, 0]);
    expect(
      worker?.anchors.find((a) => a.name === "forward")?.world.quaternion,
    ).toEqual([0, 0, 0, 1]);
    expect(model.find("rig_contract", "humanoid.voxel#humanoid")?.root).toBe(
      "root",
    );
  });

  test("the two workers share one concrete rig; only the shirt layer differs", () => {
    const green = model.find("appearance", "worker.voxel#worker_green");
    const blue = model.find("appearance", "worker.voxel#worker_blue");
    expect(green?.rig).toBe("humanoid.voxel#worker");
    expect(blue?.rig).toBe("humanoid.voxel#worker");
    expect(blue?.basedOn).toBe("worker.voxel#worker_green");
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
        [
          [
            "shirt_body",
            "geometry.voxel#green_shirt",
            "torso",
            [-0.25, 0, -0.125],
          ],
        ],
      ],
      [
        "sleeves",
        [
          [
            "right_sleeve",
            "geometry.voxel#green_sleeve",
            "right_upper_arm",
            [-0.0625, -0.25, -0.0625],
          ],
          [
            "left_sleeve",
            "geometry.voxel#green_sleeve",
            "left_upper_arm",
            [-0.0625, -0.25, -0.0625],
          ],
        ],
      ],
    ]);
    expect(shirtGeoms(blue)).toEqual([
      [
        "torso",
        [
          [
            "shirt_body",
            "geometry.voxel#blue_shirt",
            "torso",
            [-0.25, 0, -0.125],
          ],
        ],
      ],
      [
        "sleeves",
        [
          [
            "right_sleeve",
            "geometry.voxel#blue_sleeve",
            "right_upper_arm",
            [-0.0625, -0.25, -0.0625],
          ],
          [
            "left_sleeve",
            "geometry.voxel#blue_sleeve",
            "left_upper_arm",
            [-0.0625, -0.25, -0.0625],
          ],
        ],
      ],
    ]);
    // the variant did not alter its base
    expect(green?.layers[2]?.declaredIn).toBe("worker.voxel#worker_green");
    expect(blue?.layers[2]?.declaredIn).toBe("worker.voxel#worker_blue");
    expect(model.find("asset", "worker.voxel#green_worker")?.footprint).toEqual(
      { min: [-0.25, 0, -0.125], max: [0.25, 0, 0.125] },
    );
    expect(model.find("asset", "worker.voxel#blue_worker")?.appearance).toBe(
      "worker.voxel#worker_blue",
    );
  });

  test("shared motion: pose, clip, target track, events", () => {
    const reach = model.find("animation", "motion.voxel#reach");
    expect(reach).toMatchObject({
      contract: "humanoid.voxel#humanoid",
      duration: 0.8,
      loop: false,
      basePose: "motion.voxel#ready",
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
      { time: 0, value: [-0.3125, 0.4375, 0] },
      { time: 0.4, value: [-0.35, 0.9, 0.35] },
      { time: 0.8, value: [-0.35, 0.9, 0.35] },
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
      ["green_reach", "worker.voxel#green_worker", "worker.voxel#worker_green"],
      ["blue_reach", "worker.voxel#blue_worker", "worker.voxel#worker_blue"],
    ] as const) {
      const c = model.find("composition", `scene.voxel#${name}`);
      expect(c?.duration).toBe(0.8);
      expect(c?.durationInferred).toBe(false);
      expect(c?.instances.map((i) => i.name)).toEqual(["actor", "prop"]);
      const [actor, prop] = c?.instances ?? [];
      expect(actor).toMatchObject({
        asset,
        appearance,
        rig: "humanoid.voxel#worker",
        contract: "humanoid.voxel#humanoid",
        clip: { animation: "motion.voxel#reach", start: 0, end: 0.8 },
        position: [0, 0, 0],
      });
      expect(actor?.partitions.map((p) => p.id)).toEqual([
        "body/default",
        "legs/default",
        "shirt/torso",
        "shirt/sleeves",
      ]);
      expect(actor?.partitions.map((p) => p.priority)).toEqual([0, 20, 40, 40]);
      expect(prop).toMatchObject({
        asset: "scene.voxel#crate",
        rig: "scene.voxel#crate_rig",
        position: [-0.5375, 0.525, 0.1625],
        clip: null,
      });
      expect(prop?.partitions.map((p) => p.id)).toEqual(["body/default"]);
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
    expect(
      model.find("rig", "scene.voxel#crate_rig")?.anchors[0],
    ).toMatchObject({ name: "handle", position: [0.1875, 0.375, 0.1875] });
    expect(model.find("asset", "scene.voxel#crate")?.bounds).toEqual({
      min: [0, 0, 0],
      max: [0.375, 0.375, 0.375],
    });
  });

  test("production profile: eight named views in 45-degree order, equal to 'directions 8'", () => {
    const game = model.find("production", "scene.voxel#game");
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
      pixelsPerUnit: 64,
      fps: 10,
      depthRange: { min: -4, max: 4 },
      lightingSpace: "world",
      ambient: 1,
      lights: [],
      unlit: true,
      channels: ["color", "depth"],
      depthCompatible: true,
    });
    const generated = ok(
      {
        ...files,
        "scene.voxel":
          files["scene.voxel"]?.replace(
            /views\r?\n(\s+\w+ \d+\r?\n){8}/,
            "directions 8\n",
          ) ?? "",
      },
      "scene.voxel",
    );
    expect(generated.find("production", "scene.voxel#game")?.views).toEqual(
      game?.views,
    );
  });

  test("corrupting the example is detected: a wrong-density include fails with located diagnostics", () => {
    const broken = {
      ...files,
      "geometry.voxel": `${files["geometry.voxel"]}\ngeometry bad\n    size 6 6 6\n    density 8\n    include head at 0 0 0\n`,
    };
    const r = compileEntry(broken, "scene.voxel");
    expect(r.ok).toBe(false);
    expect(codes(r.diagnostics)).toEqual(["geometry.include-density"]);
    expect(r.diagnostics[0]?.span?.document).toBe("geometry.voxel");
  });
});
