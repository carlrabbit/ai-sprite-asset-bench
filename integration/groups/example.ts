/**
 * example: the complete worked example (docs/examples/articulated-character.md) realized in the
 * actual host: both workers and the green reach composition, as explicit static inspection.
 * Expected physical values are computed by hand from the documented source.
 */
import { expect } from "bun:test";
import { exampleDocuments } from "../../tests/fixtures/realization/example";
import { expectNear, type GroupContext, realizeOk } from "../context";
import { bb, type FrameJson } from "../probe";

interface Faces {
  [face: string]: { texture: string; rgb: string };
}

export async function example(ctx: GroupContext): Promise<void> {
  const { page } = ctx;
  const entry = (e: string) => ({ snapshot: exampleDocuments(), entries: [e] });

  await ctx.scenario(
    "example",
    "green worker: physical sizes, cuboid reduction, sides, bones and attachments",
    async () => {
      const r = await realizeOk(page, {
        ...entry("worker.voxel"),
        target: { kind: "asset", id: "green_worker" },
      });
      const w = "green_worker";
      // 12 solid pieces are one cuboid each; the 180-cell head (hair, skin, eyes) takes 10: 22 in total.
      expect(r.summary.counts.cubes).toBe(22);
      expect(
        (await bb<string[]>(page, "cubes")).filter((n) => n.includes(":head#")),
      ).toHaveLength(10);
      // Torso (density 8): 4x4x2 cells = 0.5 x 0.5 x 0.25; head (density 16): 6x6x5 = 0.375 x 0.375 x 0.3125.
      const torso = await bb<{ lo: number[]; hi: number[] }>(
        page,
        "bounds",
        `${w}/body:torso#0`,
      );
      expectNear(torso.lo, [-0.25, 0.75, -0.125], 1e-6, "torso lo");
      expectNear(torso.hi, [0.25, 1.25, 0.125], 1e-6, "torso hi");
      let lo = [Infinity, Infinity, Infinity];
      let hi = [-Infinity, -Infinity, -Infinity];
      for (const n of (await bb<string[]>(page, "cubes")).filter((c) =>
        c.includes(":head#"),
      )) {
        const b = await bb<{ lo: number[]; hi: number[] }>(page, "bounds", n);
        lo = lo.map((v, i) => Math.min(v, b.lo[i] as number));
        hi = hi.map((v, i) => Math.max(v, b.hi[i] as number));
      }
      expectNear(lo, [-0.1875, 1.25, -0.15625], 1e-6, "head lo");
      expectNear(hi, [0.1875, 1.625, 0.15625], 1e-6, "head hi");

      // Face direction +Z: both eyes sit in the front-most cell layer; anatomical left is +X.
      const eyes: { lo: number[]; hi: number[] }[] = [];
      for (const n of (await bb<string[]>(page, "cubes")).filter((c) =>
        c.includes(":head#"),
      )) {
        const f = await bb<Faces>(page, "faces", n);
        if (f.south?.texture === "mat:geometry.voxel#eyes")
          eyes.push(await bb(page, "bounds", n));
      }
      expect(eyes).toHaveLength(2);
      eyes.sort((a, b) => (a.lo[0] as number) - (b.lo[0] as number));
      expectNear(
        eyes[0]?.lo ?? [],
        [-0.125, 1.4375, 0.09375],
        1e-6,
        "right eye lo (-X)",
      );
      expectNear(
        eyes[0]?.hi ?? [],
        [-0.0625, 1.5, 0.15625],
        1e-6,
        "right eye hi",
      );
      expectNear(
        eyes[1]?.lo ?? [],
        [0.0625, 1.4375, 0.09375],
        1e-6,
        "left eye lo (+X)",
      );
      expect(eyes[1]?.hi[2]).toBeCloseTo(hi[2] as number, 9); // eyes end exactly at the +Z face of the head

      // Bones: anatomical right is -X, left is +X; hierarchy and part attachment stay native.
      expectNear(
        await bb(page, "pos", `${w}/right_upper_arm`),
        [-0.3125, 1.1875, 0],
        1e-6,
        "right shoulder",
      );
      expectNear(
        await bb(page, "pos", `${w}/left_upper_arm`),
        [0.3125, 1.1875, 0],
        1e-6,
        "left shoulder",
      );
      expectNear(
        await bb(page, "pos", `${w}/right_hand`),
        [-0.3125, 0.4375, 0],
        1e-6,
        "right hand",
      );
      expectNear(
        await bb(page, "pos", `${w}/left_leg`),
        [0.125, 0.75, 0],
        1e-6,
        "left leg",
      );
      expect(await bb(page, "parentName", `${w}/right_hand`)).toBe(
        `${w}/right_forearm`,
      );
      expect(await bb(page, "parentName", `${w}/body:right_lower#0`)).toBe(
        `${w}/right_forearm`,
      );
      expect(
        await bb(page, "parentName", `${w}/shirt/sleeves:left_sleeve#0`),
      ).toBe(`${w}/left_upper_arm`);
      expect(await bb(page, "parentName", `${w}/legs:left_leg#0`)).toBe(
        `${w}/left_leg`,
      );
      const fwd = await bb<FrameJson>(page, "frame", `${w}/@forward`);
      expectNear(fwd.z, [0, 0, 1], 1e-9, "forward anchor +Z");
      expectNear(fwd.y, [0, 1, 0], 1e-9, "forward anchor +Y");
      // IK chains of both arms exist natively with their poles (asset space) and are inactive.
      const ikR = await bb<{ chain: { bones: string[] }; pole: string }>(
        page,
        "ik",
        `${w}/ik:right_arm`,
      );
      expect(ikR.chain.bones).toEqual([
        `${w}/right_upper_arm`,
        `${w}/right_forearm`,
        `${w}/right_hand`,
      ]);
      expectNear(
        await bb(page, "pos", `${w}/pole:right_arm`),
        [-0.8, 0.8, -0.2],
        1e-6,
        "right pole",
      );
      expectNear(
        await bb(page, "pos", `${w}/pole:left_arm`),
        [0.8, 0.8, -0.2],
        1e-6,
        "left pole",
      );
      expect(
        (await bb<{ animations: number }>(page, "project")).animations,
      ).toBe(0);
    },
  );

  await ctx.scenario(
    "example",
    "green and blue variants differ only in the shirt",
    async () => {
      const sig = async (asset: string) => {
        await ctx.resetProjects();
        await realizeOk(page, {
          ...entry("worker.voxel"),
          target: { kind: "asset", id: asset },
        });
        const cubes = (await bb<string[]>(page, "cubes"))
          .map((n) => n.slice(n.indexOf("/") + 1))
          .sort();
        const shirt = (await bb<string[]>(page, "cubes")).filter((n) =>
          n.includes("/shirt/"),
        );
        const colors: Record<string, string> = {};
        for (const n of shirt)
          colors[n.slice(n.indexOf("/") + 1)] =
            Object.values(await bb<Faces>(page, "faces", n))[0]?.rgb ?? "";
        const bones = (await bb<string[]>(page, "names"))
          .filter((n) => /^[a-z_]+_worker\/[a-z_]+$/.test(n))
          .map((n) => n.slice(n.indexOf("/") + 1))
          .sort();
        return { cubes, colors, bones };
      };
      const green = await sig("green_worker");
      const blue = await sig("blue_worker");
      expect(blue.cubes).toEqual(green.cubes); // same structure and rig semantics
      expect(blue.bones).toEqual(green.bones);
      expect(Object.values(green.colors).every((c) => c === "#557C68")).toBe(
        true,
      );
      expect(Object.values(blue.colors).every((c) => c === "#5078A4")).toBe(
        true,
      );
      expect(Object.keys(green.colors).sort()).toEqual([
        "shirt/sleeves:left_sleeve#0",
        "shirt/sleeves:right_sleeve#0",
        "shirt/torso:shirt_body#0",
      ]);
    },
  );

  await ctx.scenario(
    "example",
    "green reach composition: five partitions, prop placement, preserved motion",
    async () => {
      const r = await realizeOk(page, {
        ...entry("scene.voxel"),
        target: { kind: "composition", id: "green_reach" },
        options: { staticInspection: true },
      });
      expect(r.summary.counts.cubes).toBe(27); // 22 actor cuboids + the 5-cuboid crate with its hollow
      const colls = await bb<{ name: string; children: string[] }[]>(
        page,
        "collections",
      );
      expect(colls.map((c) => c.name).sort()).toEqual([
        "actor:body@0",
        "actor:legs@20",
        "actor:shirt/sleeves@40",
        "actor:shirt/torso@40",
        "prop:body@0",
      ]);
      const by = Object.fromEntries(colls.map((c) => [c.name, c.children]));
      expect(by["actor:body@0"]).toHaveLength(17); // torso, six limb pieces and the 10-cuboid head
      expect(by["actor:legs@20"]).toHaveLength(2);
      expect(by["actor:shirt/torso@40"]).toHaveLength(1);
      expect(by["actor:shirt/sleeves@40"]).toHaveLength(2);
      // The sleeves partition spans two bones; the hierarchy is not reorganized for it.
      const sleeveBones = new Set<string>();
      for (const n of by["actor:shirt/sleeves@40"] ?? [])
        sleeveBones.add(await bb<string>(page, "parentName", n));
      expect([...sleeveBones].sort()).toEqual([
        "actor/left_upper_arm",
        "actor/right_upper_arm",
      ]);
      // Every native cube is in exactly one partition.
      expect(colls.flatMap((c) => c.children).sort()).toEqual(
        (await bb<string[]>(page, "cubes")).sort(),
      );
      // The crate prop: placed at (-0.5375,0.525,0.1625), 3 cells of density 8 = 0.375, handle anchor at
      // (0.1875,0.375,0.1875) from the prop origin = (-0.35,0.9,0.35).
      let lo = [Infinity, Infinity, Infinity];
      let hi = [-Infinity, -Infinity, -Infinity];
      for (const n of by["prop:body@0"] ?? []) {
        const b = await bb<{ lo: number[]; hi: number[] }>(page, "bounds", n);
        lo = lo.map((v, i) => Math.min(v, b.lo[i] as number));
        hi = hi.map((v, i) => Math.max(v, b.hi[i] as number));
      }
      expectNear(lo, [-0.5375, 0.525, 0.1625], 1e-6, "crate lo");
      expectNear(hi, [-0.1625, 0.9, 0.5375], 1e-6, "crate hi");
      expectNear(
        (await bb<FrameJson>(page, "frame", "prop/@handle")).t,
        [-0.35, 0.9, 0.35],
        1e-6,
        "handle",
      );
      // Instance-local identities: both instances use their own frames and distinct native roots.
      expect(await bb(page, "parentName", "actor/root")).toBe("actor");
      expect(await bb(page, "parentName", "prop/root")).toBe("prop");
      // Motion definitions are retained, not evaluated.
      expect(r.motion.evaluated).toBe(false);
      expect(r.motion.clips).toHaveLength(1);
      expect(r.motion.constraints).toHaveLength(1);
      expectNear(
        await bb(page, "pos", "actor/right_hand"),
        [-0.3125, 0.4375, 0],
        1e-6,
        "rest pose, not evaluated at 0.4/0.8 s",
      );
    },
  );

  await ctx.scenario(
    "example",
    "blue reach composition realizes with the blue shirt",
    async () => {
      await realizeOk(page, {
        ...entry("scene.voxel"),
        target: { kind: "composition", id: "blue_reach" },
        options: { staticInspection: true },
      });
      const faces = await bb<Faces>(
        page,
        "faces",
        "actor/shirt/torso:shirt_body#0",
      );
      expect(Object.values(faces).every((f) => f.rgb === "#5078A4")).toBe(true);
    },
  );
}
