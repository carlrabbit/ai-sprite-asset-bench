// The managed CLI route of host-free spatial production: single and batch invocations succeed
// without any editor (the configured executable does not exist), report failures truthfully and
// never replace an existing package.

import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type Io, run } from "../../../src/cli/main";
import { at, list, parseJson } from "../../unit/authoring/helpers";

setDefaultTimeout(90_000);

const repoRoot = resolve(import.meta.dir, "../../..");
const dir = mkdtempSync(join(tmpdir(), "spatial-cli-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function cli(args: string[]) {
  let out = "";
  const io: Io = {
    cwd: repoRoot,
    env: { BLOCKBENCH_EXE: join(dir, "no-editor.exe") },
    repoRoot,
    out: (t) => {
      out += t;
    },
  };
  const code = await run(args, io);
  return { code, json: parseJson(out) };
}

const shell = (out: string) => [
  "--source",
  "productions/spatial_reference/building.ts",
  "--asset",
  "shell",
  "--profile",
  "shell_survey",
  "--out",
  out,
];

describe("host-free spatial production through the CLI", () => {
  test("a single invocation needs no editor", async () => {
    const out = join(dir, "single");
    const r = await cli(["produce", ...shell(out)]);
    expect([r.code, at(r.json, "ok")]).toEqual([0, true]);
    expect(at(r.json, "production", "nativeHost")).toBe(false);
    const manifest = parseJson(
      readFileSync(join(out, "manifest.json"), "utf8"),
    );
    expect(at(manifest, "schemaVersion")).toBe(3);

    const again = await cli(["produce", ...shell(out)]);
    expect(again.code).not.toBe(0);
    expect(at(again.json, "error", "code")).toBe("output.exists");
  });

  test("a batch keeps job order, stops at the first failure and keeps earlier packages", async () => {
    const file = join(dir, "jobs.json");
    writeFileSync(
      file,
      JSON.stringify({
        jobs: [
          { id: "one", args: shell(join(dir, "one")) },
          {
            id: "bad",
            args: shell(join(dir, "bad")).map((a) =>
              a === "shell" ? "no_such_asset" : a,
            ),
          },
          { id: "later", args: shell(join(dir, "later")) },
        ],
      }),
    );
    const r = await cli(["batch", "--file", file]);
    expect(r.code).not.toBe(0);
    const jobs = list(at(r.json, "jobs"));
    expect(jobs.map((j) => at(j, "status"))).toEqual([
      "done",
      "failed",
      "not_started",
    ]);
    expect(
      at(
        parseJson(readFileSync(join(dir, "one", "manifest.json"), "utf8")),
        "schemaVersion",
      ),
    ).toBe(3);
  });
});
