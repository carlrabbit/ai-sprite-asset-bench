// Command help and reference topics through the CLI: from any directory, with no editor, no bridge
// and no library evaluation.
import { describe, expect, test } from "bun:test";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { COMMANDS } from "../../../src/cli/commands";
import { type Io, run } from "../../../src/cli/main";
import { sections, TOPICS } from "../../../src/cli/reference-topics";

const repoRoot = resolve(import.meta.dir, "../../..");
const doc = (path: string): string =>
  readFileSync(join(repoRoot, path), "utf8").replace(/\r\n/g, "\n");

async function cli(args: string[], root = repoRoot) {
  let out = "";
  const io: Io = {
    cwd: tmpdir(),
    env: {
      BLOCKBENCH_EXE: "Z:\\missing\\Blockbench.exe",
      AI_SPRITE_BRIDGE_PORT: "not-a-port",
      AI_SPRITE_BRIDGE_HOST: "192.168.1.5",
    },
    repoRoot: root,
    out: (t) => {
      out += t;
    },
    managed: {
      hosted: async () => {
        throw new Error("no editor may be started");
      },
    },
  };
  const code = await run(args, io);
  return { code, out };
}

describe("command help", () => {
  test("help <command> and <command> --help are the same text for every command", async () => {
    const overview = await cli(["help"]);
    expect(overview.code).toBe(0);
    for (const c of COMMANDS) {
      expect(overview.out).toContain(c.name);
      const a = await cli(["help", c.name]);
      expect(a.code).toBe(0);
      expect(a.out).toContain("Usage");
      for (const o of c.options) expect(a.out).toContain(`--${o.name}`);
      if (c.name !== "help")
        expect((await cli([c.name, "--help"])).out).toBe(a.out);
    }
  });
  test("an unknown command is a usage error with a discovery hint", async () => {
    const r = await cli(["help", "nope"]);
    expect(r.code).toBe(2);
    expect(r.out).toContain("bun run asset -- help");
    expect((await cli([])).code).toBe(2);
  });
});

describe("reference", () => {
  const NAMES = [
    "guide",
    "api",
    "geometry",
    "rigging",
    "appearance",
    "motion",
    "animation",
    "composition",
    "production",
    "models",
    "modeling",
    "review",
    "example",
    "semantics",
    "particles",
    "production-contract",
  ];

  test("lists every topic with title, summary and source paths", async () => {
    const r = await cli(["reference"]);
    expect(r.code).toBe(0);
    const index = JSON.parse(r.out);
    expect(index.topics.map((t: { name: string }) => t.name).sort()).toEqual(
      [...NAMES].sort(),
    );
    for (const t of index.topics) {
      expect(t.title.length).toBeGreaterThan(0);
      expect(t.summary.length).toBeGreaterThan(0);
      expect(t.sources.length).toBeGreaterThan(0);
    }
    const md = await cli(["reference", "--format", "markdown"]);
    for (const name of NAMES) expect(md.out).toContain(`| ${name} |`);
  });

  test("every topic is read from the checkout's current documents", async () => {
    for (const t of TOPICS) {
      const r = await cli(["reference", t.name]);
      expect(r.code).toBe(0);
      expect(JSON.parse(r.out).markdown.length).toBeGreaterThan(100);
    }
    const guide = JSON.parse((await cli(["reference", "guide"])).out);
    expect(guide.topic.sources).toEqual(["docs/AUTHORING.md"]);
    expect(guide.markdown).toBe(doc("docs/AUTHORING.md").trim());
    expect((await cli(["reference", "api", "--format", "markdown"])).out).toBe(
      `${doc("docs/API.md").trim()}\n`,
    );
    const geometry = JSON.parse((await cli(["reference", "geometry"])).out);
    expect(geometry.markdown).toContain(
      sections(doc("docs/specs/dsl-semantics.md")).get("3. Geometry"),
    );
    const production = JSON.parse((await cli(["reference", "production"])).out);
    expect(production.markdown).toContain(
      sections(doc("docs/specs/sprite-production.md")).get("Color and depth"),
    );
  });

  test("unknown topic and format are usage errors", async () => {
    const unknown = await cli(["reference", "nope"]);
    expect(unknown.code).toBe(2);
    expect(JSON.parse(unknown.out).error.code).toBe("reference.unknown-topic");
    expect((await cli(["reference", "--format", "html"])).code).toBe(2);
  });

  test("a missing document or section is diagnosed, never an empty slice", async () => {
    const root = mkdtempSync(join(tmpdir(), "reference-"));
    try {
      const gone = await cli(["reference", "api"], root);
      expect(gone.code).toBe(1);
      expect(JSON.parse(gone.out).error.code).toBe(
        "reference.missing-document",
      );
      cpSync(join(repoRoot, "docs/API.md"), join(root, "docs/API.md"));
      // a document without the selected heading
      cpSync(
        join(repoRoot, "docs/MODELING.md"),
        join(root, "docs/specs/dsl-semantics.md"),
      );
      const section = await cli(["reference", "geometry"], root);
      expect(section.code).toBe(1);
      expect(JSON.parse(section.out).error).toMatchObject({
        code: "reference.missing-section",
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
