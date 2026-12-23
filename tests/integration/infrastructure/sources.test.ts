// Real module loading from real files: the identity of imported definitions through the fresh
// selected-source evaluation worker, and transfer of a library asset directory to another root.
import { afterAll, describe, expect, test } from "bun:test";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { author } from "../../../src/authoring/asset";
import { loadRegistry } from "../../../src/authoring/registry";
import { DiskSource, diskImporter } from "../../../src/cli/disk";
import { evaluateSelection } from "../../../src/cli/worker";
import { compileBundle } from "../../../src/domain";
import type { Bundle } from "../../../src/domain/declarations";
import { resolveDeclarationId } from "../../../src/realize/plan";

const root = resolve(import.meta.dir, "../../..");
const made: string[] = [];
const scratch = (name: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `sources-${name}-`));
  made.push(dir);
  return dir;
};
afterAll(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
});

const API = `from "ai-sprite-asset-bench/author";`;

/** Two independently authored modules using the same local keys, one shared dependency. */
function workspace(): string {
  const dir = scratch("identity");
  const module = (color: string) => `
import { appearance, asset, fill, geometry, layer, material, part } ${API}
import { rig, shared } from "./reexport";
export const stone = material("stone", "${color}");
export const block = geometry({
  key: "block", size: [2, 1, 1], cellCm: 10,
  operations: [fill(stone, { from: [0, 0, 0], to: [0, 0, 0] }), fill(shared, { from: [1, 0, 0], to: [1, 0, 0] })],
});
export const thing = asset({
  key: "thing",
  appearance: appearance({
    key: "look", rig,
    layers: [layer("main", 0, [part("p", block, { attach: "root" })])],
  }),
});
`;
  const files: Record<string, string> = {
    "common.ts": `
import { material, rig as makeRig, rigContract } ${API}
export const shared = material("shared", "#00FF00");
const contract = rigContract({ key: "contract", bones: [{ name: "root" }] });
export const rig = makeRig({ key: "rig", contract, bones: [{ name: "root", position: [0, 0, 0] }] });
`,
    "reexport.ts": `export { rig, shared } from "./common";\n`,
    "a.ts": module("#FF0000"),
    "b.ts": module("#0000FF"),
    "scene.ts": `
import { composition, instance } ${API}
import { thing as a } from "./a";
import { thing as b } from "./b";
export const scene = composition({
  key: "scene",
  instances: [instance("a", a), instance("b", b, { position: [1, 0, 0] })],
});
`,
    "conflict.ts": `
import { composition, instance, material, fill, geometry, rigContract } ${API}
export const one = material("m", "#111111");
export const two = material("m", "#222222");
`,
  };
  for (const [name, text] of Object.entries(files))
    writeFileSync(join(dir, name), text);
  return dir;
}

// a fresh evaluation process of the CLI's own selection code, as managed runs use it
async function evaluate(dir: string, sources: string[]) {
  return evaluateSelection({
    args: [
      "--workspace",
      dir,
      ...sources.flatMap((s) => ["--source", join(dir, s)]),
      "--composition",
      "scene",
    ],
    cwd: dir,
    repoRoot: root,
  });
}
async function select(dir: string, sources: string[]): Promise<Bundle> {
  const r = await evaluate(dir, sources);
  if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
  if (!("realize" in r)) throw new Error("expected a physical selection");
  return r.realize.bundle as Bundle;
}
const ids = (b: Bundle): string[] => b.declarations.map((d) => d.id).sort();

describe("imported definition identity (M0011 AC-13)", () => {
  test("same local keys stay apart, the shared dependency is one, selection order is irrelevant", async () => {
    const dir = workspace();
    const alone = await select(dir, ["scene.ts"]);
    expect(ids(alone).filter((i) => /#(stone|shared|rig)$/.test(i))).toEqual([
      "workspace/a.ts#stone",
      "workspace/b.ts#stone",
      "workspace/common.ts#rig",
      "workspace/common.ts#shared",
    ]);
    const after = await select(dir, ["scene.ts", "reexport.ts#shared"]);
    const before = await select(dir, ["reexport.ts#shared", "scene.ts"]);
    expect(ids(after)).toEqual(ids(alone));
    expect(ids(before)).toEqual(ids(alone));

    const compiled = compileBundle(alone);
    if (!compiled.ok) throw new Error(JSON.stringify(compiled.diagnostics));
    const colors = (id: string): string[] =>
      [
        ...new Set(
          compiled.model
            .find("geometry", id)
            ?.volume.cells()
            .map((c) => c.material.color) ?? [],
        ),
      ].sort();
    expect(colors("workspace/a.ts#block")).toEqual(["#00FF00", "#FF0000"]);
    expect(colors("workspace/b.ts#block")).toEqual(["#0000FF", "#00FF00"]);

    const short = resolveDeclarationId(compiled.model, "asset", "thing");
    expect(short.ok ? "" : short.diagnostic.code).toBe(
      "realize.ambiguous-target",
    );
    expect(
      resolveDeclarationId(compiled.model, "asset", "workspace/b.ts#thing").ok,
    ).toBe(true);
  });

  test("two different definitions under one key in one module are still refused", async () => {
    const dir = workspace();
    await expect(select(dir, ["scene.ts", "conflict.ts"])).rejects.toThrow(
      /source.conflicting-key/,
    );
  });
});

describe("asset transfer", () => {
  test("a copied asset directory builds the same cells and appearance layers in another library root", () => {
    const moved = scratch("transfer");
    for (const dir of [
      "vocabulary",
      "model/drink_can",
      "detailing/pattern",
      "detailing/text",
    ])
      cpSync(resolve(root, "library", dir), join(moved, dir), {
        recursive: true,
      });
    const build = (library: string) => {
      const reg = loadRegistry(new DiskSource(library), diskImporter(library));
      return author(reg, { use: "model.container.drink_can", name: "x" });
    };
    const there = build(moved);
    const home = build(resolve(root, "library"));
    expect(there.lowered.bundle).toEqual(home.lowered.bundle);
    expect(there.appearance.layers).toEqual(home.appearance.layers);
  });
});

describe("evaluation has no deadline; it ends by cancellation", () => {
  test("a module that never finishes is stopped when the run is cancelled", async () => {
    const dir = scratch("cancel");
    writeFileSync(join(dir, "spin.ts"), "for (;;) {}\n");
    const request = {
      args: ["--source", join(dir, "spin.ts"), "--composition", "x"],
      cwd: dir,
      repoRoot: root,
    };
    const cancel = new AbortController();
    const pending = evaluateSelection(request, cancel.signal);
    setTimeout(() => cancel.abort(), 500);
    expect(await pending).toMatchObject({ ok: false, code: "cancelled" });
    expect(await evaluateSelection(request, cancel.signal)).toMatchObject({
      code: "cancelled",
    });
  }, 30_000);

  test("a module's own output cannot corrupt the answer", async () => {
    const dir = workspace();
    writeFileSync(
      join(dir, "noisy.ts"),
      `console.log("noise"); process.stdout.write("more noise");\nexport { scene } from "./scene";\n`,
    );
    const r = await evaluate(dir, ["noisy.ts"]);
    expect(r.ok).toBe(true);
  });
});
