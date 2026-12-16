// A scratch authoring workspace for MCP scenarios: one selected source module that re-exports a
// fixture's typed definitions, so the MCP server evaluates real trusted source.

import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

export async function seedWorkspace(
  dir: string,
  file: string,
  fixture: "preview" | "production",
): Promise<string> {
  const seed = resolve(
    import.meta.dir,
    `../tests/fixtures/${fixture}/seed.ts`,
  ).replaceAll("\\", "/");
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, file),
    `import { ${fixture}Defs } from "${seed}";\nexport default ${fixture}Defs();\n`,
  );
  return dir;
}
