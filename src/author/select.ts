// Bun-side acquisition of explicitly selected trusted source exports (`path.ts#export`) inside a
// bounded workspace. Shared by the CLI and its evaluation worker.

import { existsSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { AuthoringError } from "../authoring/types";
import { compileBundle } from "../domain";
import type { Bundle } from "../domain/declarations";
import { bundleOf, definitionsIn, physicalAssetsIn } from "./bundle";
import { loadModule } from "./load";
import type { ModelRef } from "./physical";
import { isDef, type PhysicalAssetDef } from "./values";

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

const MODEL_TAGS = ["model", "configurable", "use"];

/** The selected export of `ref`: a model reference or a physical asset. */
export function selectModelOrAsset(
  workspace: string,
  ref: string,
  cwd: string,
): { model: ModelRef } | { asset: PhysicalAssetDef } {
  const s = selectSource(workspace, ref, cwd, "model source");
  const value =
    s.exportName === undefined
      ? (s.value as Record<string, unknown>).default
      : s.value;
  if (isDef(value) && value.$def === "physical")
    return { asset: value as PhysicalAssetDef };
  if (!isDef(value) || !MODEL_TAGS.includes(value.$def))
    throw new AuthoringError(
      "source.not-a-model",
      `'${ref}' does not export a model, configurable model, configured use or physical asset (name one with '#export')`,
      s.rel,
    );
  return { model: value as unknown as ModelRef };
}

/** The selected model: a model, configurable model or configured use. */
export function selectModel(
  workspace: string,
  ref: string,
  cwd: string,
): ModelRef {
  const s = selectModelOrAsset(workspace, ref, cwd);
  if ("asset" in s)
    throw new AuthoringError(
      "source.not-a-model",
      `'${ref}' exports a physical asset where a model is expected`,
    );
  return s.model;
}

/** Where a definition was written, independent of which export selected it and of the machine. */
export function sourceLocator(
  workspace: string,
  cwd: string,
  prefix = "workspace/",
  library?: string,
): (file: string) => string {
  const root = resolve(cwd, workspace);
  const libraryRoot = resolve(cwd, library ?? join(root, "library"));
  return (file) => {
    const own = inside(root, file);
    if (own !== null) return `${prefix}${own}`;
    const shared = inside(libraryRoot, file);
    if (shared !== null) return `library/${shared}`;
    return `external/${relative(root, file).split(sep).join("/")}`;
  };
}

export interface SelectedDefinitions {
  /** Declarations of each selected source, qualified as `<prefix><workspace-relative path>#key`. */
  readonly bundles: Bundle[];
  /** Physical assets the selection exports or instances; they are lowered by the caller. */
  readonly physical: PhysicalAssetDef[];
  /** The source naming used for `bundles`, so later lowering names shared rigs identically. */
  readonly locate: (file: string) => string;
}

/**
 * The definitions of each selected source. A ref without `#export` selects every definition the
 * module exports.
 */
export function selectDefinitions(
  workspace: string,
  refs: readonly string[],
  cwd: string,
  prefix = "workspace/",
  library?: string,
  what = "source",
): SelectedDefinitions {
  const locate = sourceLocator(workspace, cwd, prefix, library);
  const bySource = new Map<string, unknown[]>();
  for (const ref of refs) {
    const s = selectSource(workspace, ref, cwd, what);
    const list = bySource.get(s.rel) ?? [];
    list.push(s.value);
    bySource.set(s.rel, list);
  }
  const bundles: Bundle[] = [];
  const physical = new Set<PhysicalAssetDef>();
  for (const [rel, values] of bySource) {
    const defs = definitionsIn(values);
    const assets = physicalAssetsIn(values);
    if (defs.length === 0 && assets.length === 0)
      throw new AuthoringError(
        "source.no-definitions",
        `'${rel}' exports no domain definitions in the selection`,
        rel,
      );
    for (const a of assets) physical.add(a);
    if (defs.length > 0)
      bundles.push(bundleOf(`${prefix}${rel}`, defs, { locate }));
  }
  return { bundles, physical: [...physical], locate };
}

/**
 * The production profiles of the selected profile sources, and nothing else of them: a profile
 * source never adds assets, compositions or motion to the selection. A source selected twice is
 * loaded once. Every reference must provide a profile, and the profiles must compile on their own.
 */
export function selectProfiles(
  workspace: string,
  refs: readonly string[],
  cwd: string,
  prefix = "workspace/",
  library?: string,
): Bundle[] {
  const selected = selectDefinitions(
    workspace,
    refs,
    cwd,
    prefix,
    library,
    "profile source",
  );
  const bundles = selected.bundles.map((b) => ({
    ...b,
    declarations: b.declarations.filter((d) => d.kind === "production"),
  }));
  for (const ref of refs) {
    const s = selectSource(workspace, ref, cwd, "profile source");
    // judged by what this reference selects: another export of the same file does not count
    if (!definitionsIn([s.value]).some((d) => d.$def === "production"))
      throw new AuthoringError(
        "source.no-profiles",
        `profile source '${ref}' exports no production profile`,
        s.rel,
      );
  }
  for (const b of bundles) {
    const r = compileBundle(b);
    if (!r.ok)
      throw new AuthoringError(
        "source.invalid-profile",
        `the profiles of '${b.entries.join(", ")}' were rejected: ${r.diagnostics
          .slice(0, 3)
          .map((d) => `${d.code}: ${d.message}`)
          .join("; ")}`,
      );
  }
  return bundles;
}

/** The declaration bundles of the selected sources (see `selectDefinitions`). */
export function selectBundles(
  workspace: string,
  refs: readonly string[],
  cwd: string,
  prefix = "workspace/",
  library?: string,
): Bundle[] {
  return selectDefinitions(workspace, refs, cwd, prefix, library).bundles;
}
