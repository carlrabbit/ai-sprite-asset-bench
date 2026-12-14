import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeOutputs } from "../../../src/mcp/output";

const b64 = (s: string) => Buffer.from(s).toString("base64");

describe("preview output files", () => {
  let dir = "";
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "mcp-output-"));
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  test("an existing destination is refused untouched; overwrite replaces it", async () => {
    const p = join(dir, "a.png");
    await writeFile(p, "original");
    const r = await writeOutputs(dir, [{ path: p, data: b64("new") }], false);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("preview.output-exists");
    expect(await readFile(p, "utf8")).toBe("original");
    const o = await writeOutputs(dir, [{ path: p, data: b64("new") }], true);
    expect(o.ok).toBe(true);
    expect(await readFile(p, "utf8")).toBe("new");
  });

  test("exclusive creation is the boundary: the preflight passing is not enough", async () => {
    // Two callers target the same absent file at the same time: exactly one creates it.
    const p = join(dir, "race.png");
    const results = await Promise.all([
      writeOutputs(dir, [{ path: p, data: b64("first-caller") }], false),
      writeOutputs(dir, [{ path: p, data: b64("second-caller") }], false),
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
      join(file, "sub"),
      [{ path: join(file, "sub", "x.png"), data: b64("x") }],
      false,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe("preview.output-failed");
      expect(r.written).toEqual([]);
    }
  });
});
