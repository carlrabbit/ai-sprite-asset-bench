import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeNewFile, writeOutputs } from "../../../src/cli/outputs";

describe("preview output files", () => {
  let dir = "";
  /** A staged artifact holding `text`, as the plugin leaves one. */
  const staged = async (text: string): Promise<string> => {
    const p = join(dir, `staged-${text}`);
    await writeFile(p, text);
    return p;
  };
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "preview-output-"));
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  test("an existing destination is refused untouched; overwrite replaces it", async () => {
    const p = join(dir, "a.png");
    await writeFile(p, "original");
    const r = await writeOutputs(
      [{ path: p, source: await staged("new") }],
      false,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("preview.output-exists");
    expect(await readFile(p, "utf8")).toBe("original");
    const o = await writeOutputs(
      [{ path: p, source: await staged("new") }],
      true,
    );
    expect(o.ok).toBe(true);
    expect(await readFile(p, "utf8")).toBe("new");
  });

  test("exclusive creation is the boundary: the preflight passing is not enough", async () => {
    // Two callers target the same absent file at the same time: exactly one creates it.
    const p = join(dir, "race.png");
    const results = await Promise.all([
      writeOutputs([{ path: p, source: await staged("first-caller") }], false),
      writeOutputs([{ path: p, source: await staged("second-caller") }], false),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const loser = results.find((r) => !r.ok);
    expect(loser && !loser.ok && loser.code).toBe("preview.output-exists");
    const winner =
      results.findIndex((r) => r.ok) === 0 ? "first-caller" : "second-caller";
    expect(await readFile(p, "utf8")).toBe(winner);
  });

  test("other failures are distinguished from conflicts and report partial results", async () => {
    const file = join(dir, "plain-file");
    await writeFile(file, "x");
    const r = await writeOutputs(
      [{ path: join(file, "sub", "x.png"), source: await staged("x") }],
      false,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe("preview.output-failed");
      expect(r.written).toEqual([]);
    }
  });

  test("a result file is created only as a new file, folders included", async () => {
    const p = join(dir, "new", "evaluation.json");
    expect(await writeNewFile(p, "first")).toEqual({ ok: true });
    const again = await writeNewFile(p, "second");
    expect(again.ok === false && again.code).toBe("evaluate.output-exists");
    expect(await readFile(p, "utf8")).toBe("first");
    const blocked = await writeNewFile(join(p, "child.json"), "x");
    expect(blocked.ok === false && blocked.code).toBe("evaluate.output-failed");
  });
});
