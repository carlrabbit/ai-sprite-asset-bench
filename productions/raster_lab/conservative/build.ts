// Build the experimental editor bundle into a caller-owned directory. The only difference from the
// product modules is a list of appended export statements; nothing is rewritten.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PRODUCT_ID } from "../../../src/host/editor";
import { ROOT } from "../../../src/host/host";

const APPEND: readonly (readonly [RegExp, string])[] = [
  [
    /src[\\/]plugin[\\/]preview\.ts$/,
    "export { fragmentShader as __fragmentShader, renderer as __renderer, poolTextures as __poolTextures, orientScene as __orientScene, three as __three };",
  ],
  [
    /src[\\/]plugin[\\/]operations\.ts$/,
    "export const __labOwned = (key: string) => registry.get(key)?.owned;",
  ],
];

export async function buildLabPlugin(outdir: string): Promise<string> {
  const result = await Bun.build({
    entrypoints: [join(ROOT, "productions/raster_lab/conservative/native.ts")],
    outdir,
    target: "browser",
    format: "iife",
    // the basename must equal the id the product plugin registers
    naming: `${PRODUCT_ID}.[ext]`,
    minify: false,
    throw: false,
    plugins: [
      {
        name: "append-lab-exports",
        setup(build) {
          build.onLoad({ filter: /src[\\/]plugin[\\/].*\.ts$/ }, (args) => {
            const extra = APPEND.find(([file]) => file.test(args.path));
            const source = readFileSync(args.path, "utf8");
            return {
              contents: extra ? `${source}\n${extra[1]}\n` : source,
              loader: "ts",
            };
          });
        },
      },
    ],
  });
  if (!result.success)
    throw new Error(
      `building the lab plugin failed: ${result.logs.map(String).join("; ")}`,
    );
  return join(outdir, `${PRODUCT_ID}.js`);
}
