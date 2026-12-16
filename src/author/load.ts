// Bun-side loading of selected trusted source modules. Registers the public authoring specifier so
// that sources anywhere (copied libraries, temporary workspaces) resolve the same API instance.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, sep } from "node:path";
import * as api from "./index";
import * as operations from "./operations";
import { TRACKER, tracker } from "./origin";

export const AUTHOR_SPECIFIER = "ai-sprite-asset-bench/author";

/** This package's own modules, which are never authored sources. */
const OWN = `${dirname(import.meta.dir)}${sep}`;

let registered = false;
export function registerAuthorModule(): void {
  if (registered) return;
  registered = true;
  tracker();
  Bun.plugin({
    name: "asset-author-api",
    setup(build) {
      for (const [name, exports] of [
        [AUTHOR_SPECIFIER, api],
        [`${AUTHOR_SPECIFIER}/operations`, operations],
      ] as const)
        build.module(name, () => ({
          loader: "object",
          exports: exports as unknown as Record<string, unknown>,
        }));
      // Every TypeScript module loaded from now on records which definitions its body creates.
      // Imports run before the body, so the bracket needs no rewriting of the source itself;
      // the opening statement shares the first line to keep reported line numbers.
      build.onLoad(
        { filter: /^(?!.*[\\/]node_modules[\\/]).*\.tsx?$/ },
        ({ path }) => {
          const text = readFileSync(path, "utf8").replace(/^\uFEFF/, "");
          return {
            loader: path.endsWith("x") ? "tsx" : "ts",
            contents: path.startsWith(OWN)
              ? text
              : `globalThis.${TRACKER}.enter(${JSON.stringify(path)});${text}\n;globalThis.${TRACKER}.leave();`,
          };
        },
      );
    },
  });
}

/** Loads one module synchronously; transitive imports are ordinary trusted code. */
export function loadModule(file: string): Record<string, unknown> {
  registerAuthorModule();
  const req = createRequire(import.meta.url);
  const { stack } = tracker();
  const depth = stack.length;
  try {
    return req(file) as Record<string, unknown>;
  } finally {
    stack.length = depth; // a throwing module never reaches its closing statement
  }
}
