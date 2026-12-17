// Source provenance depends on when modules are evaluated, so each case runs in its own process.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "../../..");
const src = (p: string): string => join(ROOT, "src", p).replaceAll("\\", "/");

const DEFS = `
import { material, physicalAsset, model } from "ai-sprite-asset-bench/author";
export const paint = material("paint", "#112233");
export const thing = physicalAsset({ key: "thing", model: model({ key: "m",
  pieces: [{ key: "p", sizeCm: [2, 2, 2], material: "#112233" }] }) });
export const make = (key: string) => material(key, "#445566");
`;
// a transitive import, and a factory called by this module's body
const USER = `
import { make } from "./defs";
export { paint, thing } from "./defs";
export const own = make("own");
`;
const SCRIPT = `
import { own, paint, thing, make } from "./user_and_defs";
import { bundleOf, physicalAssetId } from "${src("author/bundle.ts")}";
import { generatedDefinitions } from "${src("author/origin.ts")}";
const locate = (f) => f.split(/[\\\\/]/).pop();
const report = (what, run) => {
  try { console.log(what, "ok", run()); }
  catch (e) { console.log(what, e.code, e.message); }
};
const ids = (defs) => bundleOf("consumer", defs, { locate }).declarations.map((d) => d.id).join(",");
report("modules", () => ids([paint, own]));
report("asset", () => physicalAssetId(thing, locate));
setTimeout(() => report("runtime", () => ids([make("late")])), 0);
report("generated", () => ids([generatedDefinitions(() => make("built"))]));
report("unqualified", () => bundleOf("consumer", [make("plain")]).declarations[0].id);
`;

let dir = "";
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "provenance-"));
  await writeFile(join(dir, "defs.ts"), DEFS);
  await writeFile(join(dir, "user.ts"), USER);
  await writeFile(
    join(dir, "user_and_defs.ts"),
    `export * from "./user";\nexport { make } from "./defs";\n`,
  );
  await writeFile(join(dir, "script.ts"), SCRIPT);
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function bun(args: string[]): Promise<Record<string, string>> {
  const p = Bun.spawn([process.execPath, ...args], {
    cwd: ROOT,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
  ]);
  expect(await p.exited, err).toBe(0);
  return Object.fromEntries(
    out
      .trim()
      .split("\n")
      .map((l) => [l.slice(0, l.indexOf(" ")), l.slice(l.indexOf(" ") + 1)]),
  );
}

describe("source provenance", () => {
  test("the supported preload qualifies static and transitive imports", async () => {
    const r = await bun([
      "--preload",
      "ai-sprite-asset-bench/author/register",
      join(dir, "script.ts"),
    ]);
    expect(r.modules).toBe("ok defs.ts#paint,user.ts#own");
    expect(r.asset).toBe("ok authoring/defs.ts#thing");
    expect(r.runtime).toStartWith("source.missing-provenance");
    expect(r.runtime).toContain("'late'");
    expect(r.generated).toBe("ok consumer#built");
    expect(r.unqualified).toBe("ok consumer#plain");
  }, 30_000);

  test("without it, qualification is refused early with the remedy", async () => {
    // the plugin only supplies the author specifier here, after the sources were evaluated
    await writeFile(
      join(dir, "late.ts"),
      `import { registerAuthorModule } from "${src("author/load.ts")}";\nregisterAuthorModule();\nawait import("./early.ts");\n`,
    );
    await writeFile(
      join(dir, "early.ts"),
      SCRIPT.replace(
        'from "./user_and_defs"',
        `from "./user_and_defs";\nimport "${src("author/index.ts")}"`,
      ),
    );
    // sources import the public specifier: map it for a process that has not registered yet
    await writeFile(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          paths: { "ai-sprite-asset-bench/author": [src("author/index.ts")] },
        },
      }),
    );
    const r = await bun([join(dir, "early.ts")]);
    for (const what of ["modules", "asset"]) {
      expect(r[what]).toStartWith("source.missing-provenance");
      expect(r[what]).toContain("ai-sprite-asset-bench/author/register");
    }
    expect(r.modules).toContain("material definition 'paint'");
    expect(r.asset).toContain("physical definition 'thing'");
    expect(r.unqualified).toBe("ok consumer#plain");
  }, 30_000);
});
