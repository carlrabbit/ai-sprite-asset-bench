// Build the reusable installation layout (default dist/asset-bench; override with the first
// argument). Nothing is installed anywhere: the layout is a self-contained directory that can be
// copied to any location (the plugin file goes into Blockbench's plugin folder or is loaded from
// file; the server runs with Bun from any working directory).
//
//   <out>/plugin/ai_sprite_asset_bench.js   editor plugin (browser IIFE)
//   <out>/mcp/server.js                     self-contained Bun stdio MCP server (docs embedded)
//   <out>/reference/*.md                    the version-matched reference documents (also embedded)
//   <out>/manifest.json                     version, commit, sizes and sha256 of every file
//   <out>/INSTALL.md                        copy/paste setup (no machine configuration is changed)

import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const out = resolve(process.argv[2] ?? join(root, "dist", "asset-bench"));

const git = async (...args: string[]): Promise<string> => {
  const p = Bun.spawn(["git", ...args], {
    cwd: root,
    stdout: "pipe",
    stderr: "ignore",
  });
  const text = await new Response(p.stdout).text();
  await p.exited;
  return text.trim();
};
const commit = (await git("rev-parse", "--short=12", "HEAD")) || "unknown";
const dirty = (await git("status", "--porcelain")).length > 0;
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8")) as {
  version: string;
};

await rm(out, { recursive: true, force: true });
await mkdir(join(out, "plugin"), { recursive: true });
await mkdir(join(out, "mcp"), { recursive: true });
await mkdir(join(out, "reference"), { recursive: true });

const plugin = await Bun.build({
  entrypoints: [join(root, "src/plugin/ai_sprite_asset_bench.ts")],
  outdir: join(out, "plugin"),
  target: "browser",
  format: "iife",
  naming: "[name].[ext]",
});
const server = await Bun.build({
  entrypoints: [join(root, "src/mcp/main.ts")],
  outdir: join(out, "mcp"),
  target: "bun",
  format: "esm",
  naming: "server.js",
  define: {
    __BUILD_INFO__: JSON.stringify({
      commit: dirty ? `${commit}+dirty` : commit,
    }),
  },
});
for (const r of [plugin, server])
  if (!r.success) {
    for (const l of r.logs) console.error(l);
    process.exit(1);
  }

const docs: [string, string][] = [
  ["docs/AUTHORING.md", "authoring-guide.md"],
  ["docs/DSL.md", "dsl-compiler.md"],
  ["docs/specs/dsl-grammar.md", "dsl-grammar.md"],
  ["docs/specs/dsl-semantics.md", "dsl-semantics.md"],
  ["docs/specs/sprite-production.md", "sprite-production.md"],
  [
    "docs/examples/articulated-character.md",
    "articulated-character-example.md",
  ],
];
for (const [src, dst] of docs)
  await cp(join(root, src), join(out, "reference", dst));

await writeFile(
  join(out, "INSTALL.md"),
  `# AI Sprite Asset Bench installation (generated)

Version ${pkg.version}, build ${commit}${dirty ? "+dirty" : ""}. Nothing here changes your machine settings.

1. Editor: load \`plugin/ai_sprite_asset_bench.js\` in Blockbench Desktop 5.x (File > Plugins > Load Plugin from File, or copy it into the plugins folder).
2. Bridge: run "Start local MCP bridge..." in the editor (allow the local network permission once), choose a port and a token.
3. Agent: run \`bun <this directory>/mcp/server.js\` as an MCP stdio server with environment AI_SPRITE_BRIDGE_PORT and AI_SPRITE_BRIDGE_TOKEN (see the repository's docs/MCP.md for Claude Code and Codex examples).
`,
);

const files: Record<string, { bytes: number; sha256: string }> = {};
const walk = async (dir: string, prefix = ""): Promise<void> => {
  for (const e of new Bun.Glob("*").scanSync({ cwd: dir, onlyFiles: false })) {
    const p = join(dir, e);
    const rel = prefix ? `${prefix}/${e}` : e;
    if (
      (await Bun.file(p).exists()) &&
      !(await Bun.file(p).stat()).isDirectory()
    ) {
      const buf = new Uint8Array(await Bun.file(p).arrayBuffer());
      files[rel] = {
        bytes: buf.length,
        sha256: new Bun.CryptoHasher("sha256").update(buf).digest("hex"),
      };
    } else await walk(p, rel);
  }
};
await walk(out);
delete files["manifest.json"];
await writeFile(
  join(out, "manifest.json"),
  `${JSON.stringify({ name: "ai-sprite-asset-bench", version: pkg.version, commit, dirty, bridgeProtocol: 1, files }, null, 2)}\n`,
);
console.log(
  `built distribution ${out} (${Object.keys(files).length} files, ${pkg.version} ${commit}${dirty ? "+dirty" : ""})`,
);
