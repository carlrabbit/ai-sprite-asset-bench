// Source-qualified physical asset identity: two independently written modules use the same local
// asset key. Real modules on disk, loaded through the ordinary source selection.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { selectDefinitions } from "../../../src/author/select";
import { assembleScene } from "../../../src/authoring/scene";
import { wireForTarget } from "../../../src/authoring/wire";
import { run } from "../../../src/cli/main";
import { repoRegistry } from "../authoring/helpers";

const ROOT = resolve(import.meta.dir, "../../..");

/** A marked box; both modules call their asset `crate`. */
const crate = (width: number, body: string, mark: string): string => `
import { defineModel, physicalAsset, string } from "ai-sprite-asset-bench/author";
const box = defineModel({ tone: string({ default: "${body}" }) }, (p) => ({
  pieces: [{ key: "slab", sizeCm: [${width}, 10, 4], material: p.tone }],
  regions: [{ id: "face", kind: "planar_region", role: "panel_surface",
    positionCm: [0, 0, 4], sizeCm: [${width}, 10], stepCm: 1 }],
  effects: [{ region: "face", use: "detailing.pattern",
    parameters: { kind: "fill", rect_cm: [1, 1, 6, 6], color: "${mark}" } }],
}));
export const item = physicalAsset({ key: "crate", model: box });
`;

const SCENE = `
import { composition, instance } from "ai-sprite-asset-bench/author";
import { item as a } from "./a";
import { item as b } from "./b";
export const both = composition({ key: "both", duration: 1, instances: [
  instance("a1", a), instance("a2", a, { position: [1, 0, 0] }),
  instance("b1", b, { position: [2, 0, 0] }),
] });
`;

const A = "authoring/workspace/a.ts#crate";
const B = "authoring/workspace/b.ts#crate";
let dir = "";
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "identity-"));
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "a.ts"), crate(20, "#804020", "#FF0000"));
  await writeFile(join(dir, "b.ts"), crate(30, "#204080", "#00FF00"));
  await writeFile(join(dir, "scene.ts"), SCENE);
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("assets with the same local key from different sources", () => {
  test("stay two assets with their own geometry and appearance", async () => {
    const selected = selectDefinitions(dir, ["scene.ts"], dir);
    const scene = assembleScene(await repoRegistry(), {
      bundles: selected.bundles,
      physical: selected.physical,
      locate: selected.locate,
    });
    expect(scene.assets.map((a) => a.lowered.assetId).sort()).toEqual([A, B]);

    const composed = scene.bundle.declarations.find(
      (d) => d.kind === "composition",
    ) as unknown as { instances: { name: string; asset: string }[] };
    // the repeated instance shares its asset, the namesake does not
    expect(composed.instances.map((i) => i.asset)).toEqual([A, A, B]);

    const widths = scene.assets.map((a) => [
      a.lowered.assetId,
      a.flat.bounds?.max[0],
    ]);
    expect(Object.fromEntries(widths)).toEqual({ [A]: 20, [B]: 30 });

    const wire = scene.wire as NonNullable<typeof scene.wire>;
    const colors = (asset: string): string => {
      const used = new Set(
        wire.bindings
          .filter((b) => b.asset === asset)
          .flatMap((b) => b.layers.map((m) => m.layer)),
      );
      expect(used.size).toBeGreaterThan(0);
      return JSON.stringify(wire.layers.filter((l) => used.has(l.id)));
    };
    const other = (s: string): string[] =>
      wire.bindings
        .filter((b) => b.asset === s)
        .flatMap((b) => b.layers.map((m) => m.layer));
    expect(other(A).filter((id) => other(B).includes(id))).toEqual([]);
    expect(colors(A)).not.toBe(colors(B));
    expect(new Set(wire.layers.map((l) => l.id)).size).toBe(wire.layers.length);

    const one = wireForTarget(wire, scene.bundle, { kind: "asset", id: B });
    expect(one?.bindings.every((b) => b.asset === B)).toBe(true);
  });

  test("the CLI asks for a qualified id and resolves it", async () => {
    const cli = async (asset: string) => {
      let text = "";
      const code = await run(
        ["resolve", "--source", "a.ts", "--source", "b.ts", "--asset", asset],
        {
          cwd: dir,
          env: {},
          repoRoot: ROOT,
          out: (t: string) => {
            text += t;
          },
        },
      );
      return { code, text };
    };
    const vague = await cli("crate");
    expect(vague.code).toBe(1);
    expect(vague.text).toContain("source.ambiguous-asset");
    expect(vague.text).toContain(A);
    for (const name of [B, "workspace/b.ts#crate"]) {
      const exact = await cli(name);
      expect(exact.code).toBe(0);
      expect(JSON.parse(exact.text).asset).toBe(B);
    }
  });
});
