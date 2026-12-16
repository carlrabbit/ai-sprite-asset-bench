import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import articulatedCharacter from "../../../docs/examples/articulated-character.md" with {
  type: "text",
};
import { mergeBundles } from "../../../src/author/bundle";
import { selectBundles } from "../../../src/author/select";
import type { Bundle } from "../../../src/domain";

/**
 * The five modules of the worked example, extracted from the documentation page itself (the
 * `## n. ... — file.ts` headings followed by a ts fence), so the documented example and the
 * executable example can never drift apart. Shared by unit and real-host tests.
 */
export function exampleModules(): Record<string, string> {
  const files: Record<string, string> = {};
  const re = /^## .* — (\S+\.ts)[ \t]*\r?\n\r?\n```ts\r?\n([\s\S]*?)```/gm;
  for (const m of articulatedCharacter.matchAll(re))
    files[m[1] as string] = m[2] as string;
  return files;
}

/** Evaluates `modules` in a scratch directory and returns the declarations reachable from `entry`. */
export function evaluateModules(
  modules: Readonly<Record<string, string>>,
  entry: string,
): Bundle {
  const dir = mkdtempSync(join(tmpdir(), "example-"));
  try {
    for (const [name, code] of Object.entries(modules)) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, name), code);
    }
    return mergeBundles(selectBundles(dir, [join(dir, entry)], dir, ""));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The worked example's declarations, identified as `<defining module>#<name>`. */
export const exampleBundle = (): Bundle =>
  evaluateModules(exampleModules(), "scene.ts");
