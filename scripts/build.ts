// Bundle the technical fixture into dist/m0001_fixture.js (single browser-targeted IIFE).
const result = await Bun.build({
  entrypoints: ["src/fixture/m0001_fixture.ts"],
  outdir: "dist",
  target: "browser",
  format: "iife",
  minify: false,
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
for (const out of result.outputs) console.log(`built ${out.path}`);
