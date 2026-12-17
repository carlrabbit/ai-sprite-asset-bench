// Child-process side of MCP source selection. The server never evaluates caller sources itself:
// each request runs in a fresh Bun process that loads the explicitly selected trusted modules and
// answers with data only (a declaration bundle and, for models, the appearance extension).

import { isAbsolute, join, resolve } from "node:path";
import { mergeBundles, physicalAssetId } from "../author/bundle";
import { selectDefinitions, selectModelOrAsset } from "../author/select";
import { author } from "../authoring/asset";
import { loadRegistry } from "../authoring/registry";
import { assembleScene } from "../authoring/scene";
import { AuthoringError, type Diagnostic } from "../authoring/types";
import { DiskSource, diskImporter } from "../cli/disk";

export interface Selection {
  readonly workspace: string;
  readonly sources?: readonly string[] | undefined;
  readonly model?: string | undefined;
  readonly library?: string | undefined;
  readonly parameters?: Readonly<Record<string, unknown>> | undefined;
  readonly variant?: string | undefined;
  readonly name?: string | undefined;
  readonly pixelsPerUnit?: number | undefined;
}

export type Evaluation =
  | {
      readonly ok: true;
      readonly bundle: unknown;
      /** Model selections only: the generated asset and its appearance extension. */
      readonly assetId?: string;
      readonly authoring?: unknown;
      /** Model selections only: authoring warnings (e.g. unplaced items, with their details). */
      readonly sourceWarnings?: readonly Diagnostic[];
    }
  | {
      readonly ok: false;
      readonly code: string;
      readonly message: string;
      readonly details?: unknown;
    };

const MARK = "@@evaluation:";

function evaluate(selection: Selection, cwd: string): Evaluation {
  const workspace = resolve(cwd, selection.workspace);
  const inWorkspace = (ref: string): string =>
    isAbsolute(ref) ? ref : join(workspace, ref);
  const sources = (selection.sources ?? []).map(inWorkspace);
  const picked =
    selection.model !== undefined && /\.tsx?(#|$)/.test(selection.model)
      ? selectModelOrAsset(workspace, inWorkspace(selection.model), cwd)
      : null;
  // a physical asset is named by its source also when no definition sources are selected
  const selected =
    sources.length || (picked && "asset" in picked)
      ? selectDefinitions(
          workspace,
          sources,
          cwd,
          "workspace/",
          selection.library,
        )
      : null;
  const bundles = selected?.bundles ?? [];
  const physical = [
    ...(selected?.physical ?? []),
    ...(picked && "asset" in picked ? [picked.asset] : []),
  ];
  const modelRef =
    selection.model === undefined
      ? undefined
      : picked === null
        ? selection.model
        : "model" in picked
          ? picked.model
          : undefined;
  if (modelRef === undefined && physical.length === 0) {
    if (bundles.length === 0)
      return {
        ok: false,
        code: "source.input",
        message: "select 'sources' (domain definition modules) or a 'model'",
      };
    return { ok: true, bundle: mergeBundles(bundles) };
  }
  const root = selection.library
    ? resolve(cwd, selection.library)
    : join(workspace, "library");
  const registry = loadRegistry(new DiskSource(root), diskImporter(root));
  const errors = registry.diagnostics.filter((d) => d.severity === "error");
  if (errors.length > 0)
    throw new AuthoringError(
      "library.invalid",
      errors
        .slice(0, 5)
        .map((d) => `${d.code}: ${d.message}`)
        .join("; "),
    );
  const scale = selection.pixelsPerUnit
    ? { pixelsPerUnit: selection.pixelsPerUnit }
    : {};
  if (modelRef === undefined) {
    const scene = assembleScene(registry, {
      bundles,
      physical,
      ...(selected ? { locate: selected.locate } : {}),
      production: scale,
    });
    const only =
      picked && "asset" in picked
        ? physicalAssetId(picked.asset, selected?.locate)
        : undefined;
    const asset = only
      ? scene.assets.find((a) => a.lowered.assetId === only)
      : scene.assets.length === 1
        ? scene.assets[0]
        : undefined;
    return {
      ok: true,
      bundle: scene.bundle,
      ...(asset ? { assetId: asset.lowered.assetId } : {}),
      ...(scene.wire ? { authoring: scene.wire } : {}),
      ...(scene.diagnostics.length
        ? { sourceWarnings: scene.diagnostics }
        : {}),
    };
  }
  if (physical.length > 0)
    return {
      ok: false,
      code: "source.input",
      message:
        "select either a 'model' or sources with physical assets, not both",
    };
  const authored = author(registry, {
    use: modelRef,
    parameters: selection.parameters ?? {},
    ...(selection.variant ? { variant: selection.variant } : {}),
    ...(selection.name ? { name: selection.name } : {}),
    production: {
      ...scale,
      ...(bundles.length ? { sources: bundles } : {}),
    },
  });
  return {
    ok: true,
    bundle: authored.lowered.bundle,
    assetId: authored.lowered.assetId,
    ...(authored.wire ? { authoring: authored.wire } : {}),
    ...(authored.diagnostics.length
      ? { sourceWarnings: authored.diagnostics }
      : {}),
  };
}

/** Worker entry: one JSON request on stdin, one marked JSON result on stdout. */
export async function runEvaluation(): Promise<void> {
  const request = JSON.parse(await Bun.stdin.text()) as {
    selection: Selection;
    cwd: string;
    nonce: string;
  };
  // Source code may print; only the marked line is the answer.
  console.log = console.info = console.debug = console.error;
  let result: Evaluation;
  try {
    result = evaluate(request.selection, request.cwd);
  } catch (e) {
    result = {
      ok: false,
      code: e instanceof AuthoringError ? e.code : "source.evaluation",
      message: (e as Error).message,
      ...(e instanceof AuthoringError && e.details !== undefined
        ? { details: e.details }
        : {}),
    };
  }
  let answer: string;
  try {
    answer = JSON.stringify(result);
  } catch (e) {
    answer = JSON.stringify({
      ok: false,
      code: "source.output-limit",
      message: `the evaluated declarations cannot be serialized into one result: ${(e as Error).message}`,
    });
  }
  await Bun.write(Bun.stdout, `\n${MARK}${request.nonce}:${answer}\n`);
  process.exit(0);
}
