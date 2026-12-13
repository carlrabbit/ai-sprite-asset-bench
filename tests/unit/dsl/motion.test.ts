import { describe, expect, test } from "bun:test";
import { codes, dedent, edit, fails, geometry, ok } from "./helpers";

/** A small complete single-document bundle exercising every non-geometry declaration. */
const BASE = dedent(`
  material m
      color #808080
  material alt
      color #FF8000
  geometry cube
      size 1 1 1
      density 4
      fill m all
  geometry alt_cube
      size 1 1 1
      density 4
      fill alt all
  rig_contract c
      bone root parent none
      bone a parent root
      bone b parent a
      bone d parent root
      bone e parent d
      anchor forward on root
      anchor base on root
      anchor tip on b
      anchor foot on e
      ik arm root a end b
      ik leg root d end e
  rig r
      contract c
      bone root
          position 0 0 0
      bone a
          position 0 1 0
      bone b
          position 0 -0.5 0
          rotation 0 0 90
      bone d
          position 0.5 0 0
      bone e
          position 0 -0.5 0
      anchor forward
          position 0 0 0
      anchor base
          position 0 0 0
      anchor tip
          position 0 -0.25 0
      anchor foot
          position 0 0 0
      ik arm
          pole 0 1 1
      ik leg
          pole 0 0 1
  appearance app
      rig r
      layer body
          priority 0
          part core
              geometry cube
              attach root
      layer cloth
          priority 5
          sublayer front
              part f
                  geometry cube
                  attach a
          sublayer back
              part k
                  geometry cube
                  attach a
  appearance app2
      based_on app
      replace layer cloth
          priority 7
          part solo
              geometry alt_cube
              attach a
      layer hat
          priority 9
          part h
              geometry alt_cube
              attach b
  asset thing
      appearance app
      bounds from -1 0 -1 to 1 2 1
      footprint from -0.5 0 -0.5 to 0.5 0 0.5
  asset thing2
      appearance app2
  pose p1
      contract c
      rotate a 0 0 10
      translate root 0 0.1 0
      target arm space asset position 0 0.5 0.5
  animation clip
      contract c
      duration 2
      loop true
      pose p1
      rotate a
          at 0 0 0 0
          at 1 0 0 45
          at 2 0 0 90
      target arm space local
          interpolation step
          at 0 0 0.5 0
          at 2 0 0.5 1
      translate root
          at 1 1 0 0
      event at 1 foot_down "left"
      event at 1 second
      event at 0 start
  composition scene
      instance one
          asset thing
          pose p1
          play clip at 0.5
          position 1 0 0
      instance two
          asset thing2
          align base to one.tip
  production prod
      projection orthographic
      elevation 30
      directions 4
      pixels_per_unit 16
      fps 10
      depth_range -2 2
      channels
          color
`);

function mutate(from: string, to: string, src = BASE): Record<string, string> {
  return { "main.voxel": edit(src, from, to) };
}

describe("rig contracts and concrete rigs", () => {
  const model = ok({ "main.voxel": BASE });
  const rig = model.find("rig", "main.voxel#r");

  test("hierarchy, chains, anchors and rest transforms survive resolution", () => {
    const c = model.find("rig_contract", "main.voxel#c");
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
    expect(rig?.contract).toBe("main.voxel#c");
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
    expect(
      codes(fails(mutate("bone a parent root", "bone a parent ghost"))),
    ).toEqual(["rig.unknown-parent"]);
    expect(
      codes(fails(mutate("bone a parent root", "bone a parent none"))),
    ).toEqual(["rig.multiple-roots"]);
    expect(
      codes(fails(mutate("bone root parent none", "bone root parent e"))),
    ).toContain("rig.no-root");
    expect(
      codes(fails(mutate("bone e parent d", "bone a parent d"))),
    ).toContain("rig.duplicate-bone");
    expect(
      codes(fails(mutate("anchor tip on b", "anchor tip on ghost"))),
    ).toEqual(["rig.unknown-bone"]);
    expect(
      codes(fails(mutate("anchor forward on root", "anchor forward on a"))),
    ).toEqual(["rig.forward-anchor"]);
    expect(
      codes(fails(mutate("ik arm root a end b", "ik arm root b end a"))),
    ).toEqual(["rig.ik-chain"]);
    expect(
      codes(fails(mutate("ik arm root a end b", "ik arm root a end a"))),
    ).toEqual(["rig.ik-chain"]);
    expect(
      codes(fails(mutate("ik arm root a end b", "ik arm root d end b"))),
    ).toEqual(["rig.ik-chain"]);
  });

  test("bone parents may not form a cycle", () => {
    const d = fails(
      mutate(
        "bone d parent root\n    bone e parent d",
        "bone d parent e\n    bone e parent d",
      ),
    );
    expect(codes(d)).toContain("rig.parent-cycle");
  });

  test("a rig must provide exactly the contract's members, with required fields", () => {
    expect(
      codes(fails(mutate("    bone e\n        position 0 -0.5 0\n", ""))),
    ).toEqual(["rig.missing-member"]);
    expect(
      codes(
        fails(
          mutate(
            "bone e\n        position 0 -0.5 0",
            "bone zzz\n        position 0 -0.5 0",
          ),
        ),
      ),
    ).toEqual(["rig.missing-member", "rig.unknown-member"]);
    expect(
      codes(
        fails(
          mutate(
            "    ik leg\n        pole 0 0 1\n",
            "    ik leg\n        pole 0 0 1\n    ik leg\n        pole 0 0 1\n",
          ),
        ),
      ),
    ).toEqual(["rig.duplicate-member"]);
    expect(
      codes(
        fails(
          mutate(
            "bone d\n        position 0.5 0 0",
            "bone d\n        rotation 0 0 0",
          ),
        ),
      ),
    ).toEqual(["rig.missing-position"]);
    expect(
      codes(
        fails(
          mutate(
            "ik arm\n        pole 0 1 1",
            "ik arm\n        pole 0 1 1\n        pole 1 1 1",
          ),
        ),
      ),
    ).toEqual(["rig.pole"]);
    expect(
      codes(
        fails(
          mutate(
            "bone d\n        position 0.5 0 0",
            "bone d\n        position 0.5 0 0\n        position 1 1 1",
          ),
        ),
      ),
    ).toEqual(["rig.duplicate-transform"]);
  });

  test("zero-length IK segments and a misoriented forward anchor are rejected", () => {
    expect(
      codes(
        fails(
          mutate(
            "bone b\n        position 0 -0.5 0",
            "bone b\n        position 0 0 0",
          ),
        ),
      ),
    ).toEqual(["rig.zero-length-segment"]);
    const d = fails(
      mutate(
        "anchor forward\n        position 0 0 0",
        "anchor forward\n        position 0 0 0\n        rotation 0 90 0",
      ),
    );
    expect(d[0]).toMatchObject({
      code: "rig.forward-orientation",
      member: "forward",
    });
  });
});

describe("appearances, variants and assets", () => {
  const model = ok({ "main.voxel": BASE });
  const base = model.find("appearance", "main.voxel#app");
  const variant = model.find("appearance", "main.voxel#app2");

  test("layers, priorities, sublayer membership and concrete geometry references are kept", () => {
    expect(base?.rig).toBe("main.voxel#r");
    expect(base?.layers.map((l) => [l.name, l.priority])).toEqual([
      ["body", 0],
      ["cloth", 5],
    ]);
    expect(base?.layers[0]?.parts[0]).toMatchObject({
      name: "core",
      geometry: "main.voxel#cube",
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
      "body/default",
      "cloth/front",
      "cloth/back",
    ]);
    expect(base?.partitions.map((p) => p.priority)).toEqual([0, 5, 5]);
  });

  test("a variant replaces and adds layers while its base stays untouched", () => {
    expect(variant?.basedOn).toBe("main.voxel#app");
    expect(variant?.rig).toBe("main.voxel#r");
    expect(
      variant?.layers.map((l) => [l.name, l.priority, l.declaredIn]),
    ).toEqual([
      ["body", 0, "main.voxel#app"],
      ["cloth", 7, "main.voxel#app2"],
      ["hat", 9, "main.voxel#app2"],
    ]);
    expect(variant?.layers[1]?.sublayers).toEqual([]);
    expect(variant?.layers[1]?.parts[0]?.geometry).toBe("main.voxel#alt_cube");
    expect(base?.layers[1]?.sublayers).toHaveLength(2);
    expect(base?.layers[1]?.parts).toHaveLength(0);
    expect(base?.layers).toHaveLength(2);
    // inherited layers are copies: no aliasing between base and variant
    expect(variant?.layers[0]).toEqual(base?.layers[0]);
    expect(variant?.layers[0]).not.toBe(base?.layers[0]);
    expect(variant?.partitions.map((p) => p.id)).toEqual([
      "body/default",
      "cloth/default",
      "hat/default",
    ]);
  });

  test("variants remove layers in source order", () => {
    const src = edit(
      BASE,
      "    layer hat\n",
      "    remove layer body\n    layer hat\n",
    );
    const m = ok({ "main.voxel": src });
    expect(
      m.find("appearance", "main.voxel#app2")?.layers.map((l) => l.name),
    ).toEqual(["cloth", "hat"]);
  });

  test("a part must attach to a bone of the rig and reference a defined geometry", () => {
    const d = fails(
      mutate(
        "part core\n            geometry cube\n            attach root",
        "part core\n            geometry cube\n            attach ghost",
      ),
    );
    expect(codes(d)).toEqual(["appearance.unknown-bone"]);
    expect(d[0]).toMatchObject({
      declaration: "main.voxel#app",
      member: "core",
    });
  });

  test("template geometry cannot be attached; duplicate parts and layers; empty layers", () => {
    const tpl =
      "geometry tpl\n    parameters\n        w integer\n    size $w 1 1\n    density 1\n";
    expect(
      codes(
        fails(
          mutate(
            "part core\n            geometry cube",
            "part core\n            geometry tpl",
            tpl + BASE,
          ),
        ),
      ),
    ).toEqual(["appearance.geometry-template"]);
    // the same part name is legal in different scopes (sublayers) but not twice in one scope
    expect(
      ok(mutate("part k\n", "part f\n")).find("appearance", "main.voxel#app"),
    ).toBeDefined();
    const dupPart =
      "part core\n            geometry cube\n            attach root";
    expect(
      codes(
        fails(
          mutate(
            dupPart,
            `${dupPart}\n        part core\n            geometry cube\n            attach root`,
          ),
        ),
      ),
    ).toEqual(["appearance.duplicate-part"]);
    expect(codes(fails(mutate("layer hat\n", "layer body\n")))).toContain(
      "appearance.duplicate-layer",
    );
    expect(
      codes(
        fails(
          mutate(
            "    layer body\n        priority 0\n        part core\n            geometry cube\n            attach root\n",
            "    layer body\n        priority 0\n        sublayer s\n            part z\n                geometry cube\n                attach root\n        sublayer s\n            part y\n                geometry cube\n                attach root\n",
          ),
        ),
      ),
    ).toEqual(["appearance.duplicate-sublayer"]);
  });

  test("variant errors: replace or remove a missing layer, rig and based_on together, cycles", () => {
    expect(
      codes(fails(mutate("replace layer cloth", "replace layer ghost"))),
    ).toEqual(["appearance.layer-missing"]);
    expect(
      codes(
        fails(
          mutate("    layer hat\n", "    remove layer ghost\n    layer hat\n"),
        ),
      ),
    ).toEqual(["appearance.layer-missing"]);
    expect(
      codes(
        fails(
          mutate(
            "appearance app2\n    based_on app",
            "appearance app2\n    rig r\n    based_on app",
          ),
        ),
      ),
    ).toEqual(["appearance.rig-and-base"]);
    expect(
      codes(
        fails(
          mutate(
            "appearance app\n    rig r",
            "appearance app\n    based_on app2",
          ),
        ),
      ),
    ).toEqual(["ref.cycle"]);
    expect(
      codes(
        fails(
          mutate(
            "appearance app2\n    based_on app",
            "appearance app2\n    based_on app2",
          ),
        ),
      ),
    ).toEqual(["ref.cycle"]);
    expect(
      codes(
        fails(mutate("appearance app2\n    based_on app", "appearance app2")),
      ),
    ).toEqual(["appearance.no-source"]);
  });

  test("assets keep authored bounds and footprint; invalid boxes are rejected", () => {
    const a = model.find("asset", "main.voxel#thing");
    expect(a).toMatchObject({
      appearance: "main.voxel#app",
      rig: "main.voxel#r",
      contract: "main.voxel#c",
    });
    expect(a?.bounds).toEqual({ min: [-1, 0, -1], max: [1, 2, 1] });
    expect(a?.footprint).toEqual({ min: [-0.5, 0, -0.5], max: [0.5, 0, 0.5] });
    expect(model.find("asset", "main.voxel#thing2")?.bounds).toBeNull();
    expect(
      codes(
        fails(
          mutate("bounds from -1 0 -1 to 1 2 1", "bounds from 2 0 0 to 1 2 1"),
        ),
      ),
    ).toEqual(["asset.bounds-order"]);
    expect(
      codes(
        fails(
          mutate(
            "footprint from -0.5 0 -0.5 to 0.5 0 0.5",
            "footprint from -0.5 0 -0.5 to 0.5 1 0.5",
          ),
        ),
      ),
    ).toEqual(["asset.footprint-y"]);
  });
});

describe("poses and animations", () => {
  const model = ok({ "main.voxel": BASE });

  test("a valid clip resolves into typed motion data", () => {
    const clip = model.find("animation", "main.voxel#clip");
    expect(clip).toMatchObject({
      contract: "main.voxel#c",
      duration: 2,
      loop: true,
      basePose: "main.voxel#p1",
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
    const pose = model.find("pose", "main.voxel#p1");
    expect(pose?.rotations).toEqual([{ bone: "a", value: [0, 0, 10] }]);
    expect(pose?.targets).toEqual([
      { chain: "arm", space: "asset", position: [0, 0.5, 0.5] },
    ]);
  });

  test("a pose or clip names the contract, not a rig, and mismatches are rejected", () => {
    const other = dedent(`
      rig_contract c2
          bone root parent none
          bone a parent root
      pose q
          contract c2
          rotate a 0 0 1
      animation q_clip
          contract c2
          duration 1
          loop false
    `);
    const poseMismatch = edit(
      BASE,
      "        pose p1\n        play clip",
      "        pose q\n        play clip",
    );
    const d = fails({ "main.voxel": other + poseMismatch });
    expect(codes(d)).toEqual(["motion.contract-mismatch"]);
    expect(d[0]).toMatchObject({
      expected: "main.voxel#c",
      actual: "main.voxel#c2",
    });
    const clipMismatch = edit(BASE, "play clip at 0.5", "play q_clip at 0.5");
    expect(codes(fails({ "main.voxel": other + clipMismatch }))).toEqual([
      "motion.contract-mismatch",
    ]);
  });

  test("static track and key validation", () => {
    expect(codes(fails(mutate("at 1 0 0 45", "at 3 0 0 45")))).toEqual([
      "motion.key-range",
    ]);
    expect(codes(fails(mutate("at 1 0 0 45", "at -0.5 0 0 45")))).toEqual([
      "motion.key-range",
    ]);
    expect(
      codes(
        fails(
          mutate(
            "at 1 0 0 45\n        at 2 0 0 90",
            "at 1 0 0 45\n        at 1 0 0 90",
          ),
        ),
      ),
    ).toEqual(["motion.key-order"]);
    expect(
      codes(
        fails(
          mutate(
            "at 0 0 0 0\n        at 1 0 0 45",
            "at 1 0 0 0\n        at 0.5 0 0 45",
          ),
        ),
      ),
    ).toEqual(["motion.key-order"]);
    expect(codes(fails(mutate("duration 2", "duration 0")))).toContain(
      "motion.duration",
    );
    expect(
      codes(fails(mutate("event at 0 start", "event at 2.5 start"))),
    ).toEqual(["motion.event-time"]);
    expect(
      codes(
        fails(
          mutate(
            "rotate a\n        at 0 0 0 0",
            "rotate zzz\n        at 0 0 0 0",
          ),
        ),
      ),
    ).toEqual(["motion.unknown-target"]);
    expect(
      codes(fails(mutate("target arm space local", "target nope space local"))),
    ).toEqual(["motion.unknown-target"]);
    expect(
      codes(
        fails(
          mutate(
            "translate root\n        at 1 1 0 0",
            "rotate a\n        at 1 1 0 0",
          ),
        ),
      ),
    ).toEqual(["motion.duplicate-track"]);
    expect(
      codes(
        fails(
          mutate("rotate a 0 0 10", "rotate a 0 0 10\n    rotate a 0 0 20"),
        ),
      ),
    ).toEqual(["motion.duplicate-channel"]);
  });

  test("a base pose must come from the animation's own contract", () => {
    const other = dedent(`
      rig_contract c2
          bone root parent none
      pose q
          contract c2
          rotate root 0 0 1
    `);
    const src = edit(
      BASE,
      "    pose p1\n    rotate a",
      "    pose q\n    rotate a",
    );
    expect(codes(fails({ "main.voxel": other + src }))).toEqual([
      "motion.contract-mismatch",
    ]);
  });
});

describe("compositions", () => {
  const model = ok({ "main.voxel": BASE });
  const scene = model.find("composition", "main.voxel#scene");

  test("instances keep placement, pose, clip timing and alignment; duration is inferred", () => {
    expect(scene?.instances.map((i) => i.name)).toEqual(["one", "two"]);
    expect(scene?.instances[0]).toMatchObject({
      asset: "main.voxel#thing",
      position: [1, 0, 0],
      pose: "main.voxel#p1",
      clip: { animation: "main.voxel#clip", start: 0.5, end: 2.5 },
      align: null,
    });
    expect(scene?.instances[1]).toMatchObject({
      asset: "main.voxel#thing2",
      rig: "main.voxel#r",
      align: { anchor: "base", targetInstance: "one", targetAnchor: "tip" },
      clip: null,
    });
    expect(scene?.duration).toBe(2.5);
    expect(scene?.durationInferred).toBe(true);
    expect(scene?.instances[0]?.partitions.map((p) => p.id)).toEqual([
      "body/default",
      "cloth/front",
      "cloth/back",
    ]);
    expect(scene?.instances[1]?.partitions.map((p) => p.id)).toEqual([
      "body/default",
      "cloth/default",
      "hat/default",
    ]);
  });

  test("duration: explicit wins (shorter or longer), constraints extend the inferred value, static is zero", () => {
    const withDur = (d: string) =>
      ok(
        mutate("composition scene\n", `composition scene\n    duration ${d}\n`),
      ).find("composition", "main.voxel#scene");
    expect(withDur("1")).toMatchObject({
      duration: 1,
      durationInferred: false,
    });
    expect(withDur("9")).toMatchObject({
      duration: 9,
      durationInferred: false,
    });
    const follow = edit(
      BASE,
      "        align base to one.tip\n",
      "        align base to one.tip\n    follow two.arm to one.tip during 1..4\n",
    );
    expect(
      ok({ "main.voxel": follow }).find("composition", "main.voxel#scene")
        ?.duration,
    ).toBe(4);
    const staticScene = dedent(`
      composition s
          instance x
              asset thing
    `);
    expect(
      ok({ "main.voxel": BASE + staticScene }).find(
        "composition",
        "main.voxel#s",
      )?.duration,
    ).toBe(0);
  });

  test("placement and reference errors", () => {
    expect(
      codes(
        fails(
          mutate(
            "align base to one.tip",
            "align base to one.tip\n        position 1 0 0",
          ),
        ),
      ),
    ).toEqual(["composition.conflicting-placement"]);
    expect(
      codes(fails(mutate("align base to one.tip", "align nope to one.tip"))),
    ).toEqual(["composition.unknown-anchor"]);
    expect(
      codes(fails(mutate("align base to one.tip", "align base to one.nope"))),
    ).toEqual(["composition.unknown-anchor"]);
    expect(
      codes(fails(mutate("align base to one.tip", "align base to zzz.tip"))),
    ).toEqual(["composition.unknown-instance"]);
    expect(codes(fails(mutate("play clip at 0.5", "play clip at -1")))).toEqual(
      ["composition.clip-start"],
    );
    expect(codes(fails(mutate("instance two\n", "instance one\n")))).toContain(
      "composition.duplicate-instance",
    );
    expect(
      codes(
        fails(mutate("asset thing2\n        align", "asset p1\n        align")),
      ),
    ).toEqual(["ref.wrong-kind"]);
  });

  test("align dependencies must be acyclic", () => {
    const cyc = edit(
      BASE,
      "        position 1 0 0\n",
      "        align base to two.base\n",
    );
    expect(codes(fails({ "main.voxel": cyc }))).toEqual([
      "composition.align-cycle",
    ]);
    const self = edit(BASE, "align base to one.tip", "align base to two.tip");
    expect(codes(fails({ "main.voxel": self }))).toEqual([
      "composition.align-cycle",
    ]);
  });

  test("follow and plant: references, times and conflicts", () => {
    const withC = (c: string) => ({
      "main.voxel": edit(BASE, "production prod", `    ${c}\nproduction prod`),
    });
    expect(
      ok(withC("follow one.arm to two.foot during 0..1")).find(
        "composition",
        "main.voxel#scene",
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
    expect(
      codes(fails(withC("follow one.zzz to two.foot during 0..1"))),
    ).toEqual(["composition.unknown-chain"]);
    expect(
      codes(fails(withC("follow one.arm to two.zzz during 0..1"))),
    ).toEqual(["composition.unknown-anchor"]);
    expect(
      codes(fails(withC("follow one.arm to nobody.foot during 0..1"))),
    ).toEqual(["composition.unknown-instance"]);
    expect(codes(fails(withC("plant one.arm during 1..0.5")))).toEqual([
      "composition.constraint-time",
    ]);
    expect(codes(fails(withC("plant one.arm during -1..2")))).toEqual([
      "composition.constraint-time",
    ]);
    expect(
      codes(
        fails(
          withC("plant one.leg during 0..1\n    plant one.leg during 0.5..2"),
        ),
      ),
    ).toEqual(["composition.constraint-conflict"]);
    expect(
      codes(
        fails(
          withC(
            "plant one.leg during 0..1\n    follow one.leg to two.foot during 1..2",
          ),
        ),
      ),
    ).toEqual(["composition.constraint-conflict"]);
    // disjoint intervals and different chains are fine
    expect(
      ok(
        withC(
          "plant one.leg during 0..1\n    plant one.leg during 1.5..2\n    plant two.leg during 0..2",
        ),
      ).find("composition", "main.voxel#scene")?.constraints,
    ).toHaveLength(3);
  });

  test("dependency cycles between follow constraints are found; independent chains are not false positives", () => {
    const withC = (c: string) => ({
      "main.voxel": edit(BASE, "production prod", `    ${c}\nproduction prod`),
    });
    // a chain end following its own result
    expect(
      codes(fails(withC("follow one.arm to one.tip during 0..1"))),
    ).toEqual(["composition.follow-cycle"]);
    // two instances following each other's results at the same time
    const mutual =
      "follow one.arm to two.tip during 0..2\n    follow two.arm to one.tip during 1..3";
    expect(codes(fails(withC(mutual)))).toEqual(["composition.follow-cycle"]);
    // the same references at disjoint times are not a cycle
    expect(
      ok(
        withC(
          "follow one.arm to two.tip during 0..1\n    follow two.arm to one.tip during 2..3",
        ),
      ).find("composition", "main.voxel#scene"),
    ).toBeDefined();
    // anchors on a bone another chain cannot influence: no dependency, no error
    expect(
      ok(
        withC(
          "follow one.arm to two.foot during 0..2\n    follow two.arm to one.foot during 0..2",
        ),
      ).find("composition", "main.voxel#scene"),
    ).toBeDefined();
    // but a leg anchor does depend on a followed leg chain
    expect(
      codes(
        fails(
          withC(
            "follow one.leg to two.foot during 0..2\n    follow two.leg to one.foot during 0..2",
          ),
        ),
      ),
    ).toEqual(["composition.follow-cycle"]);
  });
});

test("geometry referenced by appearances is evaluated too", () => {
  const model = ok({ "main.voxel": BASE });
  expect(geometry(model, "main.voxel#cube").volume?.occupiedCount).toBe(1);
});
