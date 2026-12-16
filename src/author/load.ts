// Bun-side loading of selected trusted source modules. Registers the public authoring specifier so
// that sources anywhere (copied libraries, temporary workspaces) resolve the same API instance.

import { createRequire } from "node:module";
import * as api from "./index";
import * as operations from "./operations";

export const AUTHOR_SPECIFIER = "ai-sprite-asset-bench/author";

let registered = false;
export function registerAuthorModule(): void {
  if (registered) return;
  registered = true;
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
    },
  });
}

/** Loads one module synchronously; transitive imports are ordinary trusted code. */
export function loadModule(file: string): Record<string, unknown> {
  registerAuthorModule();
  const req = createRequire(import.meta.url);
  return req(file) as Record<string, unknown>;
}
