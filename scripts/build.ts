// Bundle the product plugin and the test-only fixture into dist/ (browser-targeted IIFEs).
// The bundle basename must equal the id the plugin registers (Blockbench derives it from the file).
const result = await Bun.build({
  entrypoints: [
    "src/fixture/m0001_fixture.ts",
    "src/plugin/ai_sprite_asset_bench.ts",
  ],
  outdir: "dist",
  target: "browser",
  format: "iife",
  naming: "[name].[ext]",
  minify: false,
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
for (const out of result.outputs) console.log(`built ${out.path}`);
