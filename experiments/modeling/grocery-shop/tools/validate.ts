/** Host-free validation via the existing compiler. Usage: bun tools/validate.ts <entry.voxel>... (from repo root) */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { compile, formatDiagnostic } from "../../../../src/dsl";

const dir = "experiments/modeling/grocery-shop/models";
const snapshot: Record<string, string> = {};
for (const f of await readdir(dir))
  if (f.endsWith(".voxel")) snapshot[f] = await readFile(join(dir, f), "utf8");
const entries = process.argv.slice(2);
const r = compile(snapshot, { entries });
if (!r.ok) {
  for (const d of r.diagnostics) console.log(formatDiagnostic(d));
  process.exit(1);
}
let occupied = 0;
for (const g of r.model.ofKind("geometry")) occupied += g.volume?.occupiedCount ?? 0;
console.log(`ok: ${r.warnings?.length ?? 0} warnings; geometries ${r.model.ofKind("geometry").length}; occupied voxels (all geometry declarations) ${occupied}`);
