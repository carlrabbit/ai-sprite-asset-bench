// Real-directory FileSource for the CLI (and read-only tests of tracked library files).

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, resolve, sep } from "node:path";
import type { Importer } from "../authoring/registry";
import type { FileSource } from "../authoring/source";

export class DiskSource implements FileSource {
  constructor(readonly root: string) {}
  read(path: string): string | null {
    const full = join(this.root, path);
    return existsSync(full) && statSync(full).isFile()
      ? readFileSync(full, "utf8")
      : null;
  }
  list(dir: string): string[] {
    const base = join(this.root, dir);
    if (!existsSync(base)) return [];
    const out: string[] = [];
    const walk = (d: string): void => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else out.push(relative(this.root, p).split(sep).join("/"));
      }
    };
    walk(base);
    return out.sort();
  }
}

/** Synchronous importer of trusted library implementations (`path.ts#export`), loaded lazily per reusable. */
export function diskImporter(root: string): Importer {
  const req = createRequire(import.meta.url);
  return (_manifest, rel, name) =>
    (req(resolve(root, rel)) as Record<string, unknown>)[name];
}
