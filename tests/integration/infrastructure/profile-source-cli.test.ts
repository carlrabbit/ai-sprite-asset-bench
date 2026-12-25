// `--profile-source` on the scene (asset, composition) and model routes of the real CLI. Spatial
// profiles publish without an editor, so published packages are compared byte for byte; the
// configured executable does not exist.

import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type Io, run } from "../../../src/cli/main";
import { at, list, parseJson } from "../../unit/authoring/helpers";

setDefaultTimeout(90_000);

const repoRoot = resolve(import.meta.dir, "../../..");
const dir = mkdtempSync(join(tmpdir(), "profile-source-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function cli(args: string[], cwd = repoRoot) {
  let out = "";
  const io: Io = {
    cwd,
    env: { BLOCKBENCH_EXE: join(dir, "no-editor.exe") },
    repoRoot,
    out: (t) => {
      out += t;
    },
  };
  const code = await run(args, io);
  return { code, json: parseJson(out) };
}
const failure = async (args: string[], cwd?: string) => {
  const r = await cli(args, cwd);
  expect(r.code).not.toBe(0);
  return {
    code: at(r.json, "error", "code") as string,
    message: at(r.json, "error", "message") as string,
  };
};

let outputs = 0;
async function published(args: string[], cwd?: string) {
  const out = join(dir, `out${outputs++}`);
  const r = await cli(["produce", ...args, "--out", out], cwd);
  expect([r.code, r.json]).toEqual([0, expect.anything()]);
  expect(at(r.json, "production", "nativeHost")).toBe(false);
  return readFileSync(join(out, "manifest.json"), "utf8");
}

const MODULAR = "productions/spatial_reference/modular.ts";
const PROFILES = "productions/spatial_reference/profiles.ts";

const write = (name: string, body: string) =>
  writeFileSync(
    join(dir, name),
    `import { composition, instance, model, physicalAsset, production } from "ai-sprite-asset-bench/author";\n${body}\n`,
  );
const block = (key: string, size: number) =>
  `physicalAsset({ key: "${key}", model: model({ key: "${key}", children: [{ key: "b", inline: { pieces: [{ key: "p", minCm: [0, 0, 0], sizeCm: [${size}, ${size}, ${size}], material: "#AA5522" }] } }] }) })`;
const facts = (key: string, cell = 0.5) =>
  `production({ key: "${key}", spatial: { maps: [{ name: "footprint", space: "ground", cellSize: ${cell}, select: [{ component: "" }] }] } })`;

write(
  "asset.ts",
  `export const thing = ${block("thing", 50)};\nexport const pair = composition({ key: "pair", instances: [instance("a", thing), instance("b", thing, { position: [1, 0, 0] })] });`,
);
// a profile module that also defines an asset and a composition: neither may be selected
write(
  "extra.ts",
  `export const facts = ${facts("facts")};\nexport const stray = ${block("stray", 90)};\nexport const other = composition({ key: "other", instances: [instance("c", stray)] });`,
);
write("twin.ts", `export const facts = ${facts("facts", 0.25)};`);
write("empty.ts", `export const only = ${block("only", 10)};`);
write(
  "invalid.ts",
  `export const bad = production({ key: "bad", pixelsPerUnit: -1, elevation: 0, views: [{ name: "front", azimuth: 0 }], channels: ["color"] });`,
);

const own = (target: string[]) => [
  "--workspace",
  dir,
  "--source",
  "asset.ts",
  ...target,
];

describe("--profile-source", () => {
  test("resolves and publishes like a second --source, for an asset and a composition", async () => {
    for (const target of [
      ["--asset", "body"],
      ["--composition", "lineup"],
    ]) {
      const base = ["--source", MODULAR, ...target, "--profile", "roster"];
      const workaround = await published([...base, "--source", PROFILES]);
      const fixed = await published([...base, "--profile-source", PROFILES]);
      expect(fixed).toBe(workaround);
      expect(at(parseJson(fixed), "profileId")).toBe(
        `workspace/${PROFILES}#roster`,
      );
    }
  });

  test("hands the same declarations to realization for a visual profile", async () => {
    const declarations = async (flag: string) => {
      const file = join(dir, `bundle${outputs++}.json`);
      const r = await cli([
        "resolve",
        "--source",
        MODULAR,
        "--asset",
        "body",
        flag,
        PROFILES,
        "--bundle-out",
        file,
      ]);
      expect(r.code).toBe(0);
      return list(at(parseJson(readFileSync(file, "utf8")), "declarations"))
        .map((d) => JSON.stringify(d))
        .sort();
    };
    const fixed = await declarations("--profile-source");
    expect(fixed).toEqual(await declarations("--source"));
    expect(fixed.some((d) => d.includes("profiles.ts#layered_front"))).toBe(
      true,
    );
  });

  test("adds production profiles only: no assets, compositions or geometry", async () => {
    const plain = await published(
      [
        ...own(["--asset", "thing"]),
        "--source",
        "extra.ts",
        "--profile",
        "facts",
      ],
      dir,
    );
    const fixed = await published(
      [
        ...own(["--asset", "thing"]),
        "--profile-source",
        "extra.ts",
        "--profile",
        "facts",
      ],
      dir,
    );
    expect(fixed).toBe(plain);
    expect(list(at(parseJson(fixed), "instances"))).toHaveLength(1);
    const extra = ["--profile-source", "extra.ts", "--profile", "facts"];
    expect(
      (
        await failure(
          [
            "produce",
            ...own(["--asset", "stray"]),
            ...extra,
            "--out",
            join(dir, "no1"),
          ],
          dir,
        )
      ).code,
    ).toBe("source.unknown-asset");
    const summary = await cli(
      ["resolve", ...own(["--composition", "pair"]), ...extra.slice(0, 2)],
      dir,
    );
    expect(at(summary.json, "compositions")).toEqual([
      "workspace/asset.ts#pair",
    ]);
  });

  test("a source selected twice, or through both options, is loaded once", async () => {
    const base = [...own(["--composition", "pair"]), "--profile", "facts"];
    const once = await published(
      [...base, "--profile-source", "extra.ts"],
      dir,
    );
    for (const again of [
      ["--profile-source", "extra.ts", "--profile-source", "extra.ts"],
      ["--profile-source", "extra.ts", "--profile-source", "extra.ts#facts"],
    ])
      expect(await published([...base, ...again], dir)).toBe(once);
    const both = await published([
      "--source",
      MODULAR,
      "--source",
      PROFILES,
      "--profile-source",
      PROFILES,
      "--asset",
      "body",
      "--profile",
      "roster",
    ]);
    expect(at(parseJson(both), "profileId")).toBe(
      `workspace/${PROFILES}#roster`,
    );
  });

  test("every selected reference must contribute a profile, not only its file", async () => {
    // `stray` is an asset: the valid `facts` of the same file does not cover for it
    for (const route of [
      own(["--asset", "thing"]),
      ["--use", "model.container.drink_can", "--workspace", dir],
    ])
      for (const refs of [
        ["extra.ts#facts", "extra.ts#stray"],
        ["extra.ts#stray", "extra.ts#facts"],
        ["extra.ts", "extra.ts#stray"],
      ]) {
        const r = await failure(
          [
            "produce",
            ...route,
            ...refs.flatMap((ref) => ["--profile-source", ref]),
            "--profile",
            "facts",
            "--out",
            join(dir, "never"),
          ],
          dir,
        );
        expect(r.code).toBe("source.no-profiles");
        expect(r.message).toContain("'extra.ts#stray'");
      }
  });

  test("diagnoses missing, empty, invalid, unknown and ambiguous profiles alike on both routes", async () => {
    const routes = [
      own(["--asset", "thing"]),
      ["--use", "model.container.drink_can", "--workspace", dir],
    ];
    for (const route of routes) {
      const attempt = (...profile: string[]) =>
        failure(
          ["produce", ...route, ...profile, "--out", join(dir, "never")],
          dir,
        );
      expect((await attempt("--profile-source", "absent.ts")).code).toBe(
        "source.missing",
      );
      const none = await attempt("--profile-source", "empty.ts");
      expect(none.code).toBe("source.no-profiles");
      expect(none.message).toContain("empty.ts");
      expect((await attempt("--profile-source", "invalid.ts")).code).toBe(
        "source.invalid-profile",
      );
      const two = [
        "--profile-source",
        "extra.ts",
        "--profile-source",
        "twin.ts",
      ];
      const ambiguous = await attempt(...two, "--profile", "facts");
      expect(ambiguous.code).toBe("produce.ambiguous-target");
      expect(ambiguous.message).toContain("workspace/twin.ts#facts");
      const unknown = await attempt(...two, "--profile", "nothing");
      expect(unknown.code).toBe("produce.unknown-target");
    }
    const chosen = await published(
      [
        ...own(["--asset", "thing"]),
        "--profile-source",
        "extra.ts",
        "--profile-source",
        "twin.ts",
        "--profile",
        "workspace/twin.ts#facts",
      ],
      dir,
    );
    expect(at(parseJson(chosen), "profileId")).toBe("workspace/twin.ts#facts");
  });

  test("the model route publishes a profile from a profile source", async () => {
    const manifest = await published(
      [
        "--use",
        "model.container.drink_can",
        "--workspace",
        dir,
        "--profile-source",
        "extra.ts",
        "--profile",
        "facts",
      ],
      dir,
    );
    expect(at(parseJson(manifest), "profileId")).toBe(
      "workspace/extra.ts#facts",
    );
  });
});
