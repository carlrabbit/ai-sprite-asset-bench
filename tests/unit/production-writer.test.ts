import { describe, expect, test } from "bun:test";
import { PackageWriter } from "../../src/plugin/production";

// Failure injection at the filesystem boundary of the writer with an in-memory filesystem double:
// a write that fails after the file came into being (partial content) must be cleaned up or
// reported, a pre-existing file never touched. No real filesystem is involved.
function memoryFs(opts: {
  failWrite?: (n: number) => boolean;
  unlinkFails?: boolean;
}) {
  const files = new Map<string, string | Uint8Array>();
  const dirs = new Set<string>(["/root"]);
  let writes = 0;
  const enoent = () => Object.assign(new Error("ENOENT"), { code: "ENOENT" });
  const fs = {
    mkdirSync: (p: string) => {
      if (dirs.has(p))
        throw Object.assign(new Error("EEXIST"), { code: "EEXIST" });
      dirs.add(p);
    },
    writeFileSync: (p: string, data: Uint8Array | string) => {
      if (files.has(p))
        throw Object.assign(new Error("EEXIST"), { code: "EEXIST" });
      if (opts.failWrite?.(++writes)) {
        files.set(p, data.slice(0, data.length >> 1)); // half reaches the disk, then the I/O fails
        throw new Error("injected disk full");
      }
      files.set(p, data);
    },
    renameSync: (a: string, b: string) => {
      files.set(b, files.get(a) as string);
      files.delete(a);
    },
    unlinkSync: (p: string) => {
      if (opts.unlinkFails) throw new Error("injected unlink failure");
      if (!files.delete(p)) throw enoent();
    },
    rmdirSync: (p: string) => {
      if ([...files.keys()].some((f) => f.startsWith(`${p}/`)))
        throw Object.assign(new Error("ENOTEMPTY"), { code: "ENOTEMPTY" });
      if (!dirs.delete(p)) throw enoent();
    },
    statSync: (p: string) => {
      if (!files.has(p) && !dirs.has(p)) throw enoent();
      return { isDirectory: () => dirs.has(p) };
    },
  };
  const path = {
    isAbsolute: () => true,
    resolve: (...p: string[]) => p.join("/"),
    dirname: (p: string) => p.slice(0, p.lastIndexOf("/")),
    basename: (p: string) => p.slice(p.lastIndexOf("/") + 1),
    join: (...p: string[]) => p.join("/"),
  };
  const dir = "/root/pkg";
  return {
    files,
    dirs,
    dir,
    writer: new PackageWriter({ dir, parent: "/root", fs, path }),
  };
}

describe("package writer partial writes", () => {
  test("a half-written file of this call is removed with the rest of the package", () => {
    const m = memoryFs({ failWrite: (n) => n === 2 });
    m.writer.begin(["color"]);
    m.writer.write("color/a.png", new Uint8Array(8));
    expect(() => m.writer.write("color/b.png", new Uint8Array(8))).toThrow(
      "injected disk full",
    );
    expect(m.files.has(`${m.dir}/color/b.png`)).toBe(true);
    expect(m.writer.abort().leftover).toEqual([]);
    expect(m.files.size).toBe(0);
    expect(m.dirs.has(m.dir)).toBe(false);
  });
  test("a half-written file that cannot be removed is reported as incomplete output", () => {
    const m = memoryFs({ failWrite: (n) => n === 1, unlinkFails: true });
    m.writer.begin(["color"]);
    expect(() => m.writer.write("color/a.png", new Uint8Array(8))).toThrow();
    expect(m.writer.abort().leftover.some((l) => l.includes("a.png"))).toBe(
      true,
    );
  });
  test("a file that already existed is never claimed or removed", () => {
    const m = memoryFs({});
    m.writer.begin(["color"]);
    m.files.set(`${m.dir}/color/keep.png`, "caller-owned");
    expect(() => m.writer.write("color/keep.png", new Uint8Array(4))).toThrow();
    m.writer.abort();
    expect(m.files.get(`${m.dir}/color/keep.png`)).toBe("caller-owned");
  });
});
