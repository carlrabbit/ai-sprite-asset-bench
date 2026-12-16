// Child-process side of MCP source selection. The server never evaluates caller sources itself:
// each request runs in a fresh Bun process that loads the explicitly selected trusted modules and
// answers with data only (a declaration bundle and, for models, the appearance extension).

import { isAbsolute, join, resolve } from "node:path";
import { mergeBundles } from "../author/bundle";
import { selectBundles, selectModel } from "../author/select";
import { author } from "../authoring/asset";
import { loadRegistry } from "../authoring/registry";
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
  const bundles = sources.length
    ? selectBundles(workspace, sources, cwd, "workspace/", selection.library)
    : ([] as ReturnType<typeof selectBundles>);
  if (selection.model === undefined) {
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
  const production = {
    ...(selection.pixelsPerUnit
      ? { pixelsPerUnit: selection.pixelsPerUnit }
      : {}),
    ...(bundles.length ? { sources: bundles } : {}),
  };
  const authored = author(registry, {
    use: /\.tsx?(#|$)/.test(selection.model)
      ? selectModel(workspace, inWorkspace(selection.model), cwd)
      : selection.model,
    parameters: selection.parameters ?? {},
    ...(selection.variant ? { variant: selection.variant } : {}),
    ...(selection.name ? { name: selection.name } : {}),
    production,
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
