import { describe, expect, test } from "bun:test";
import { join, resolve } from "node:path";
import {
  animation,
  jointRig,
  rotate,
  type SyncMembership,
} from "../../../src/author";
import { bundleOf } from "../../../src/author/bundle";
import { selectDefinitions } from "../../../src/author/select";
import { assembleScene } from "../../../src/authoring/scene";
import { compileBundle } from "../../../src/domain";
import { planRealization } from "../../../src/realize/plan";
import { newInstances } from "../../../src/spatial/produce";
import { repoRegistry } from "./helpers";

const root = resolve(import.meta.dir, "../../..");

const neck = jointRig({
  key: "neck",
  joints: [
    ["root", null, [0, 0, 0]],
    ["head", "root", [0, 10, 0]],
  ],
});

const compiled = (sync: readonly SyncMembership[]) =>
  compileBundle(
    bundleOf("workspace/x", [
      animation({
        key: "nod",
        contract: neck.contract,
        duration: 1,
        loop: false,
        sync,
        tracks: [rotate("head", [[0, [0, 0, 0]]])],
      }),
    ]),
  );

describe("authored interaction synchronization", () => {
  test("memberships resolve with defaults, sorted by set", () => {
    const r = compiled([
      { set: "b", role: "actor", startSeconds: 0.5, position: [1, 0, 0] },
      { set: "a", role: "object" },
    ]);
    if (!r.ok) throw new Error(r.diagnostics[0]?.message);
    const found = r.model.find("animation", "workspace/x#nod");
    expect(found?.sync).toEqual([
      {
        set: "a",
        role: "object",
        startSeconds: 0,
        position: [0, 0, 0],
        rotationDegrees: [0, 0, 0],
      },
      {
        set: "b",
        role: "actor",
        startSeconds: 0.5,
        position: [1, 0, 0],
        rotationDegrees: [0, 0, 0],
      },
    ]);
  });

  test("malformed metadata is rejected", () => {
    for (const [sync, message] of [
      [[{ set: " ", role: "actor" }], "nonempty"],
      [[{ set: "a", role: "" }], "nonempty"],
      [[{ set: "a", role: "r", startSeconds: -1 }], "not be negative"],
      [
        [
          { set: "a", role: "r" },
          { set: "a", role: "s" },
        ],
        "listed twice",
      ],
    ] as const) {
      const r = compiled(sync);
      expect(r.ok).toBe(false);
      if (r.ok) continue;
      expect(r.diagnostics[0]?.code).toBe("motion.sync");
      expect(r.diagnostics[0]?.message).toContain(message);
    }
  });

  test("participants publish their own role, timing and placement", async () => {
    const selected = selectDefinitions(
      root,
      ["productions/interaction_reference/cupboard.ts"],
      root,
      "workspace/",
      join(root, "library"),
    );
    const scene = assembleScene(await repoRegistry(), {
      bundles: selected.bundles,
      physical: selected.physical,
      locate: selected.locate,
    });
    const r = compileBundle(scene.bundle);
    if (!r.ok) throw new Error(r.diagnostics[0]?.message);
    const syncOf = (name: string) => {
      const id = scene.bundle.declarations.find(
        (d) => d.kind === "composition" && d.id.endsWith(`#${name}`),
      )?.id;
      const plan = planRealization(r.model, {
        kind: "composition",
        id: id as string,
      });
      if (!plan.ok) throw new Error(plan.diagnostics[0]?.message);
      return newInstances(r.model, plan.plan).map((i) => i.sync);
    };
    expect(syncOf("pull_alone")).toEqual([
      [
        {
          setId: "cupboard.pull.v1",
          role: "actor",
          startSeconds: 0,
          durationSeconds: 2.4,
          loop: false,
          position: [-0.46, 0, 0.16],
          rotationDegrees: [0, 0, 0],
        },
      ],
    ]);
    expect(syncOf("locker_alone")[0]?.[0]).toMatchObject({
      role: "object",
      startSeconds: 0.6,
      durationSeconds: 0.95,
      position: [0, 0, 0.72],
      rotationDegrees: [0, 180, 0],
    });
    expect(syncOf("rattle_alone")[0]?.[0]).toMatchObject({ loop: true });
    expect(syncOf("wave_alone")[0]?.[0]?.setId).toBe("greeting.wave.v1");
    // the composition-only reference declares nothing
    expect(syncOf("cupboard_interaction_oriented")).toEqual([[], []]);
  });
});
