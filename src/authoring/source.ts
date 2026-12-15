// Injectable read-only file source so library, catalog and discovery logic stay pure and unit
// testable (the CLI supplies a real directory; tests supply memory).

export interface FileSource {
  /** Text of a path relative to the root, or null when absent. */
  read(path: string): string | null;
  /** All file paths below `dir` (recursive, relative to the root, forward slashes), sorted. */
  list(dir: string): string[];
}

export class MemorySource implements FileSource {
  private readonly files = new Map<string, string>();
  constructor(files: Readonly<Record<string, string>> = {}) {
    for (const [k, v] of Object.entries(files)) this.files.set(k, v);
  }
  set(path: string, text: string): void {
    this.files.set(path, text);
  }
  read(path: string): string | null {
    return this.files.get(path) ?? null;
  }
  list(dir: string): string[] {
    const prefix = dir === "" ? "" : `${dir.replace(/\/$/, "")}/`;
    return [...this.files.keys()].filter((p) => p.startsWith(prefix)).sort();
  }
}
