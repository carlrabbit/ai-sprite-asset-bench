// Caller-chosen workspace source acquisition: read exactly the listed files under an explicit
// workspace root and return a snapshot keyed by normalized logical document names. Nothing is
// discovered, flattened, written or guessed; .bbmodel is never source.

import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";

export class WorkspaceError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "WorkspaceError";
  }
}

/** Logical document name: forward slashes, no `.`/empty segments. `..` that escapes is an error. */
export function normalizeDocumentName(name: string): string {
  const parts: string[] = [];
  for (const seg of name.replace(/\\/g, "/").split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (parts.length === 0)
        throw new WorkspaceError(
          "workspace.path-escapes",
          `'${name}' leaves the workspace root`,
        );
      parts.pop();
    } else parts.push(seg);
  }
  if (parts.length === 0)
    throw new WorkspaceError(
      "workspace.bad-path",
      `'${name}' is not a file path`,
    );
  return parts.join("/");
}

const isWithin = (root: string, target: string): boolean => {
  const rel = relative(root, target);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

export interface WorkspaceInput {
  readonly root: string;
  readonly files: readonly string[];
}

/**
 * Read `files` (relative to `root`) into a snapshot. Missing/unreadable files, absolute paths,
 * paths outside the root (also through links), duplicates after normalization and non-text
 * sources are reported with actionable errors; no partial snapshot is returned.
 */
export async function readWorkspace(
  input: WorkspaceInput,
  cwd: string = process.cwd(),
): Promise<{ snapshot: Record<string, string>; root: string }> {
  if (!input.root || input.root.trim() === "")
    throw new WorkspaceError(
      "workspace.no-root",
      "workspace.root must be a directory path",
    );
  if (input.files.length === 0)
    throw new WorkspaceError(
      "workspace.no-files",
      "workspace.files must list at least one source file",
    );
  const root = resolve(cwd, input.root);
  let rootReal: string;
  try {
    const st = await stat(root);
    if (!st.isDirectory())
      throw new WorkspaceError(
        "workspace.root-not-directory",
        `workspace root '${root}' is not a directory`,
      );
    rootReal = await realpath(root);
  } catch (e) {
    if (e instanceof WorkspaceError) throw e;
    throw new WorkspaceError(
      "workspace.root-missing",
      `workspace root '${root}' cannot be read (${(e as NodeJS.ErrnoException).code ?? "error"}). Use an existing directory; relative roots resolve against the server's working directory ${cwd}`,
    );
  }
  const snapshot: Record<string, string> = {};
  const sources = new Map<string, string>();
  for (const file of input.files) {
    if (isAbsolute(file) || /^[A-Za-z]:/.test(file))
      throw new WorkspaceError(
        "workspace.absolute-path",
        `'${file}' is absolute; list files relative to the workspace root '${input.root}'`,
      );
    const logical = normalizeDocumentName(file);
    const full = resolve(root, ...logical.split("/"));
    if (!isWithin(root, full))
      throw new WorkspaceError(
        "workspace.path-escapes",
        `'${file}' is outside the workspace root`,
      );
    const previous = sources.get(logical);
    if (previous !== undefined)
      throw new WorkspaceError(
        "workspace.duplicate",
        `'${file}' and '${previous}' name the same document '${logical}'`,
      );
    sources.set(logical, file);
    let real: string;
    try {
      real = await realpath(full);
    } catch (e) {
      throw new WorkspaceError(
        "workspace.file-missing",
        `source file '${logical}' (under ${root}) cannot be read: ${(e as NodeJS.ErrnoException).code === "ENOENT" ? "it does not exist" : (e as Error).message}`,
      );
    }
    if (!isWithin(rootReal, real))
      throw new WorkspaceError(
        "workspace.path-escapes",
        `'${file}' resolves outside the workspace root through a link`,
      );
    try {
      if (!(await stat(real)).isFile())
        throw new WorkspaceError(
          "workspace.not-a-file",
          `'${logical}' is not a file`,
        );
      const text = await readFile(real, "utf8");
      if (text.includes("\u0000"))
        throw new WorkspaceError(
          "workspace.not-text",
          `'${logical}' is not a text source file`,
        );
      snapshot[logical] = text;
    } catch (e) {
      if (e instanceof WorkspaceError) throw e;
      throw new WorkspaceError(
        "workspace.file-unreadable",
        `source file '${logical}' cannot be read: ${(e as Error).message}`,
      );
    }
  }
  return { snapshot, root };
}

export const SEP = sep;
