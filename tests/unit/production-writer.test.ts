import { afterEach, describe, expect, test } from "bun:test";
import * as fs from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { PackageWriter } from "../../src/plugin/production";

// Failure injection at the filesystem boundary of the writer: a write that fails after the file
// came into being (partial content) must be cleaned up or reported, an existing file never touched.
const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

function writerWith(
  failOn: (p: string, n: number) => boolean,
  unlinkFails = false,
) {
  const parent = mkdtempSync(path.join(tmpdir(), "asb-writer-"));
  roots.push(parent);
  let n = 0;
  const scoped = {
    mkdirSync: (p: string) => fs.mkdirSync(p),
    writeFileSync: (
      p: string,
      data: Uint8Array | string,
      o?: { flag?: string },
    ) => {
      if (failOn(p, ++n)) {
        // Half of the content reaches the disk, then the I/O fails.
        const half =
          typeof data === "string"
            ? data.slice(0, data.length >> 1)
            : data.subarray(0, data.length >> 1);
        fs.writeFileSync(p, half, o);
        throw new Error("injected disk full");
      }
      fs.writeFileSync(p, data, o);
    },
    renameSync: (a: string, b: string) => fs.renameSync(a, b),
    unlinkSync: (p: string) => {
      if (unlinkFails) throw new Error("injected unlink failure");
      fs.unlinkSync(p);
    },
    rmdirSync: (p: string) => fs.rmdirSync(p),
    statSync: (p: string) => fs.statSync(p),
  };
  const dir = path.join(parent, "pkg");
  return {
    parent,
    dir,
    writer: new PackageWriter({ dir, parent, fs: scoped, path }),
  };
}

describe("package writer partial writes", () => {
  test("a half-written file of this call is removed with the rest of the package", () => {
    const { dir, writer } = writerWith((_p, n) => n === 2);
    writer.begin(["color"]);
    writer.write("color/a.png", new Uint8Array(8));
    expect(() => writer.write("color/b.png", new Uint8Array(8))).toThrow(
      "injected disk full",
    );
    expect(fs.existsSync(path.join(dir, "color", "b.png"))).toBe(true);
    expect(writer.abort().leftover).toEqual([]);
    expect(fs.existsSync(dir)).toBe(false);
  });
  test("a half-written file that cannot be removed is reported as incomplete output", () => {
    const { writer } = writerWith((_p, n) => n === 1, true);
    writer.begin(["color"]);
    expect(() => writer.write("color/a.png", new Uint8Array(8))).toThrow();
    const { leftover } = writer.abort();
    expect(leftover.some((l) => l.includes("a.png"))).toBe(true);
  });
  test("a file that already existed is never claimed or removed", () => {
    const { dir, writer } = writerWith(() => false);
    writer.begin(["color"]);
    const mine = path.join(dir, "color", "keep.png");
    fs.writeFileSync(mine, "caller-owned");
    expect(() => writer.write("color/keep.png", new Uint8Array(4))).toThrow();
    writer.abort();
    expect(fs.readFileSync(mine, "utf8")).toBe("caller-owned");
  });
});
