// Bun-side acquisition of explicitly selected trusted source exports (`path.ts#export`) inside a
// bounded workspace. Shared by the CLI and the MCP server's evaluation worker.

import { existsSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { AuthoringError } from "../authoring/types";
import type { Bundle } from "../domain/declarations";
import { bundleOf, definitionsIn } from "./bundle";
import { loadModule } from "./load";
import type { ModelRef } from "./physical";
import { isDef } from "./values";

export interface Selected {
  /** Absolute file path. */
  readonly file: string;
  /** Workspace-relative path with forward slashes: the source's logical name. */
  readonly rel: string;
  readonly exportName: string | undefined;
  readonly value: unknown;
}

const inside = (root: string, file: string): string | null => {
  const rel = relative(root, file);
  return rel === "" || rel.startsWith("..") || isAbsolute(rel)
    ? null
    : rel.split(sep).join("/");
};

/**
 * Loads the module named by `ref` (absolute, or relative to `cwd`). The file must lie inside
 * `workspace`, also after following links, before it is evaluated.
 */
export function selectSource(
  workspace: string,
  ref: string,
  cwd: string,
  what: string,
): Selected {
  const hash = ref.lastIndexOf("#");
  const path = hash < 0 ? ref : ref.slice(0, hash);
  const exportName = hash < 0 ? undefined : ref.slice(hash + 1);
  if (!/\.tsx?$/.test(path) || exportName === "")
    throw new AuthoringError(
      "source.bad-ref",
      `${what} must be 'path/to/source.ts' or 'path/to/source.ts#export'; got '${ref}'`,
    );
  const root = resolve(cwd, workspace);
  const file = resolve(cwd, path);
  const rel = inside(root, file);
  if (rel === null)
    throw new AuthoringError(
      "source.outside-workspace",
      `${what} '${file}' is outside the workspace '${root}'; choose a workspace that contains it (--workspace <dir>)`,
    );
  if (!existsSync(file) || !statSync(file).isFile())
    throw new AuthoringError("source.missing", `${what} '${file}' not found`);
  if (inside(realpathSync(root), realpathSync(file)) === null)
    throw new AuthoringError(
      "source.outside-workspace",
      `${what} '${file}' resolves through a link to a location outside the workspace '${root}'`,
    );
  let module: Record<string, unknown>;
  try {
    module = loadModule(file);
  } catch (e) {
    if (e instanceof AuthoringError) throw e;
    throw new AuthoringError(
      "source.evaluation",
      `evaluating '${rel}' failed: ${(e as Error).message}`,
      rel,
    );
  }
  if (exportName !== undefined && module[exportName] === undefined)
    throw new AuthoringError(
      "source.unknown-export",
      `'${rel}' has no export '${exportName}' (exports: ${Object.keys(module).join(", ") || "none"})`,
      rel,
    );
  return {
    file,
    rel,
    exportName,
    value: exportName === undefined ? module : module[exportName],
  };
}

/** The selected model: a model, configurable model or configured use. */
export function selectModel(
  workspace: string,
  ref: string,
  cwd: string,
): ModelRef {
  const s = selectSource(workspace, ref, cwd, "model source");
  const value =
    s.exportName === undefined
      ? (s.value as Record<string, unknown>).default
      : s.value;
  if (
    !isDef(value) ||
    !["model", "configurable", "use"].includes((value as { $def: string }).$def)
  )
    throw new AuthoringError(
      "source.not-a-model",
      `'${ref}' does not export a model, configurable model or configured use (name one with '#export')`,
      s.rel,
    );
  return value as unknown as ModelRef;
}

/**
 * The declarations of each selected source, qualified as `<prefix><workspace-relative path>#key`.
 * A ref without `#export` selects every definition the module exports.
 */
export function selectBundles(
  workspace: string,
  refs: readonly string[],
  cwd: string,
  prefix = "workspace/",
  library?: string,
): Bundle[] {
  const root = resolve(cwd, workspace);
  const libraryRoot = resolve(cwd, library ?? join(root, "library"));
  // Where a definition was written, independent of which export selected it and of the machine.
  const locate = (file: string): string => {
    const own = inside(root, file);
    if (own !== null) return `${prefix}${own}`;
    const shared = inside(libraryRoot, file);
    if (shared !== null) return `library/${shared}`;
    return `external/${relative(root, file).split(sep).join("/")}`;
  };
  const bySource = new Map<string, unknown[]>();
  for (const ref of refs) {
    const s = selectSource(workspace, ref, cwd, "source");
    const list = bySource.get(s.rel) ?? [];
    list.push(s.value);
    bySource.set(s.rel, list);
  }
  return [...bySource].map(([rel, values]) => {
    const defs = definitionsIn(values);
    if (defs.length === 0)
      throw new AuthoringError(
        "source.no-definitions",
        `'${rel}' exports no domain definitions in the selection`,
        rel,
      );
    return bundleOf(`${prefix}${rel}`, defs, { locate });
  });
}
