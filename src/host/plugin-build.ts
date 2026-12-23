/** Build this checkout's product plugin into a caller-owned directory. */
import { join } from "node:path";
import { PRODUCT_ID } from "./editor";
import { ROOT } from "./host";

export async function buildProductPlugin(outdir: string): Promise<string> {
  const result = await Bun.build({
    entrypoints: [join(ROOT, "src", "plugin", `${PRODUCT_ID}.ts`)],
    outdir,
    target: "browser",
    format: "iife",
    // the bundle basename must equal the id the plugin registers
    naming: "[name].[ext]",
    minify: false,
    throw: false,
  });
  if (!result.success)
    throw new Error(
      `building the editor plugin failed: ${result.logs.map(String).join("; ")}`,
    );
  return join(outdir, `${PRODUCT_ID}.js`);
}
