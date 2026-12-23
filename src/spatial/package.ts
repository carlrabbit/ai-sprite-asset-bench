// Exclusive, manifest-last publication of one package directory over an injected filesystem: the
// plugin's scoped native module inside the editor, or the runtime's own for host-free production.

import { MANIFEST_FILE } from "../preview/production";

export class ProductionError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly extra: {
      readonly incomplete?: string;
      readonly leftover?: readonly string[];
    } = {},
  ) {
    super(message);
    this.name = "ProductionError";
  }
}

export interface ScopedFs {
  mkdirSync(path: string, options?: { recursive?: boolean }): unknown;
  writeFileSync(
    path: string,
    data: Uint8Array | string,
    options?: { flag?: string },
  ): void;
  renameSync(from: string, to: string): void;
  unlinkSync(path: string): void;
  rmdirSync(path: string): void;
  statSync(path: string): { isDirectory(): boolean };
}
export interface PathApi {
  isAbsolute(p: string): boolean;
  resolve(...p: string[]): string;
  dirname(p: string): string;
  basename(p: string): string;
  join(...p: string[]): string;
}

/** A prepared, not yet created package destination. */
export interface Destination {
  readonly dir: string;
  readonly parent: string;
  readonly fs: ScopedFs;
  readonly path: PathApi;
}

export const errorCode = (e: unknown): string | undefined =>
  typeof e === "object" && e !== null
    ? (e as { code?: string }).code
    : undefined;
export const why = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

/** The destination must be a new name under an existing parent; nothing is created here. */
export function checkDestination(dest: Destination): Destination {
  const { fs, dir, parent } = dest;
  try {
    if (!fs.statSync(parent).isDirectory()) throw new Error("not a directory");
  } catch (e) {
    throw new ProductionError(
      "production.parent-missing",
      `the parent folder '${parent}' of the package does not exist or is not a directory (${why(e)}); create it first. Nothing was written`,
    );
  }
  try {
    fs.statSync(dir);
    throw new ProductionError(
      "production.output-exists",
      `'${dir}' already exists; production never replaces or merges into an existing path. Choose a new directory name. Nothing was written`,
    );
  } catch (e) {
    if (e instanceof ProductionError) throw e;
    if (errorCode(e) !== "ENOENT")
      throw new ProductionError(
        "production.output-unavailable",
        `cannot establish whether '${dir}' exists (${why(e)}); nothing was written`,
      );
  }
  return dest;
}

/**
 * Exclusive creation and publication of one package. Every file and directory this instance
 * created is remembered; `abort` removes exactly those (files first, then empty directories,
 * never recursively) and reports anything it could not remove.
 */
export class PackageWriter {
  private readonly files: string[] = [];
  private readonly dirs: string[] = [];
  bytes = 0;

  constructor(private readonly dest: Destination) {}

  private abs(rel: string): string {
    return this.dest.path.join(this.dest.dir, ...rel.split("/"));
  }

  begin(subdirs: readonly string[]): void {
    const { fs, dir } = this.dest;
    try {
      // Not recursive: an existing path is an error, never merged into.
      fs.mkdirSync(dir);
    } catch (e) {
      throw new ProductionError(
        errorCode(e) === "EEXIST"
          ? "production.output-exists"
          : "production.write-failed",
        `could not create the package directory '${dir}': ${why(e)}. Nothing was written`,
      );
    }
    this.dirs.push(dir);
    for (const d of subdirs) {
      const p = this.abs(d);
      fs.mkdirSync(p);
      this.dirs.push(p);
    }
  }

  /**
   * Exclusive create + write. If the write fails after the file came into being (partial content),
   * the file is this call's own: it is remembered so `abort` removes it or reports it as left over.
   * EEXIST means the file was someone else's and is never tracked.
   */
  private create(p: string, data: Uint8Array | string): void {
    try {
      this.dest.fs.writeFileSync(p, data, { flag: "wx" });
    } catch (e) {
      if (errorCode(e) !== "EEXIST" && this.exists(p)) this.files.push(p);
      throw e;
    }
    this.files.push(p);
  }

  private exists(p: string): boolean {
    try {
      this.dest.fs.statSync(p);
      return true;
    } catch {
      return false;
    }
  }

  write(rel: string, bytes: Uint8Array): void {
    this.create(this.abs(rel), bytes);
    this.bytes += bytes.length;
  }

  /** Manifest last: written to a temporary name, then renamed (a reader never sees a partial one). */
  publish(json: string): string {
    const { fs } = this.dest;
    const final = this.abs(MANIFEST_FILE);
    const tmp = `${final}.partial`;
    this.create(tmp, json);
    fs.renameSync(tmp, final);
    this.files[this.files.length - 1] = final;
    this.bytes += json.length;
    return final;
  }

  /** Remove what this invocation created. Returns what could not be removed (never conceals). */
  abort(): { removed: number; leftover: string[] } {
    const { fs } = this.dest;
    const leftover: string[] = [];
    let removed = 0;
    for (const f of this.files.splice(0).reverse()) {
      try {
        fs.unlinkSync(f);
        removed++;
      } catch (e) {
        if (errorCode(e) !== "ENOENT") leftover.push(`${f} (${why(e)})`);
      }
    }
    for (const d of this.dirs.splice(0).reverse()) {
      try {
        fs.rmdirSync(d);
        removed++;
      } catch (e) {
        if (errorCode(e) !== "ENOENT") leftover.push(`${d} (${why(e)})`);
      }
    }
    return { removed, leftover };
  }

  get created(): { files: number; dirs: number } {
    return { files: this.files.length, dirs: this.dirs.length };
  }
}
