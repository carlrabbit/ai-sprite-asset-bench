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
//
// Safety: the build is staged in a private temporary directory first. The destination must be
// missing, empty, or a previous layout of this distribution (recognized by its manifest.json);
// only the files that manifest lists are replaced or removed. Anything else in the destination is
// never touched: an occupied destination without our manifest, a file where an output belongs,
// a file edited since it was installed, or a redirected (symbolic link/junction) path is refused
// with instructions, before anything is written.

import { createHash } from "node:crypto";
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  rmdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, parse, resolve, sep } from "node:path";
import { BRIDGE_PROTOCOL } from "../src/bridge/protocol";
import { PRODUCT_VERSION } from "../src/bridge/version";

const root = resolve(import.meta.dir, "..");
const out = resolve(process.argv[2] ?? join(root, "dist", "asset-bench"));
const NAME = "ai-sprite-asset-bench";

class Refusal extends Error {}
const refuse = (message: string): never => {
  throw new Refusal(message);
};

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
const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");
const exists = (p: string) =>
  lstat(p).then(
    (s) => s,
    (e: NodeJS.ErrnoException) => {
      if (e.code === "ENOENT" || e.code === "ENOTDIR") return null;
      throw e;
    },
  );

type FileEntry = { bytes: number; sha256: string };

/** What an existing destination allows: nothing to preserve, or the files a prior manifest owns. */
/** No existing ancestor of the destination (nor the destination) may be a link/junction or a non-directory. */
async function checkDestinationPath(): Promise<void> {
  const { root: driveRoot } = parse(out);
  let cur = driveRoot;
  for (const part of out.slice(driveRoot.length).split(sep).filter(Boolean)) {
    cur = join(cur, part);
    const s = await exists(cur);
    if (!s) return; // the rest does not exist yet and is created as ordinary directories
    if (s.isSymbolicLink())
      refuse(
        `'${cur}' (on the path to the destination '${out}') is a symbolic link or junction, so the destination would be redirected. Choose a destination whose path contains no links; nothing was changed.`,
      );
    if (!s.isDirectory())
      refuse(
        `'${cur}' (on the path to the destination '${out}') is not a directory. Choose another destination; nothing was changed.`,
      );
  }
}

async function inspectDestination(): Promise<Map<string, FileEntry>> {
  await checkDestinationPath();
  const st = await exists(out);
  if (!st) return new Map();
  if (st.isSymbolicLink())
    refuse(
      `'${out}' is a symbolic link or junction; choose a real, empty directory (or a previous asset-bench layout) as the destination.`,
    );
  if (!st.isDirectory())
    refuse(
      `'${out}' exists and is not a directory; choose another destination.`,
    );
  const entries = await readdir(out);
  if (entries.length === 0) return new Map();
  const manifestPath = join(out, "manifest.json");
  const hint = `Choose an empty directory as the destination (nothing in '${out}' was changed).`;
  let manifest: { name?: unknown; files?: unknown };
  try {
    if (!(await exists(manifestPath))?.isFile()) throw new Error("missing");
    manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch {
    return refuse(
      `'${out}' is not empty and has no readable ${NAME} manifest.json, so its contents cannot be shown to belong to this distribution. ${hint}`,
    );
  }
  if (
    manifest.name !== NAME ||
    typeof manifest.files !== "object" ||
    manifest.files === null
  )
    return refuse(
      `'${out}' has a manifest.json that is not from ${NAME}. ${hint}`,
    );
  const owned = new Map<string, FileEntry>();
  for (const [rel, entry] of Object.entries(
    manifest.files as Record<string, FileEntry>,
  )) {
    const parts = rel.split("/");
    if (
      isAbsolute(rel) ||
      rel.includes("\\") ||
      parts.some((p) => p === "" || p === "." || p === "..")
    )
      refuse(`manifest.json lists an unsafe path '${rel}'. ${hint}`);
    owned.set(rel, entry);
  }
  // Every owned file that is present must still be what we wrote; links are never followed.
  for (const [rel, entry] of owned) {
    // Parents first: a file is only read or hashed through real directories.
    await checkParents(rel);
    const p = join(out, ...rel.split("/"));
    const s = await exists(p);
    if (!s) continue;
    if (s.isSymbolicLink() || !s.isFile())
      refuse(
        `'${p}' is listed by the manifest but is not a regular file (link or directory). ${hint}`,
      );
    if (sha256(new Uint8Array(await readFile(p))) !== entry.sha256)
      refuse(
        `'${p}' was modified after it was built, so it is not replaced automatically. Move or restore it, or choose an empty directory as the destination (nothing was changed).`,
      );
  }
  return owned;
}

/** Every directory on the way to `rel` must be a real directory (or absent) inside the destination. */
async function checkParents(rel: string): Promise<void> {
  const parts = rel.split("/").slice(0, -1);
  let cur = out;
  for (const part of parts) {
    cur = join(cur, part);
    const s = await exists(cur);
    if (!s) return;
    if (s.isSymbolicLink() || !s.isDirectory())
      refuse(
        `'${cur}' is in the way of the distribution layout (a file or link where a directory belongs). Choose an empty directory as the destination; nothing was changed.`,
      );
  }
}

const commit = (await git("rev-parse", "--short=12", "HEAD")) || "unknown";
const dirty = (await git("status", "--porcelain")).length > 0;
const buildCommit = dirty ? `${commit}+dirty` : commit;
const define = { __BUILD_INFO__: JSON.stringify({ commit: buildCommit }) };

const stage = await mkdtemp(join(tmpdir(), "asset-bench-stage-"));
try {
  // 1. Build everything into the private staging directory (the destination is not involved).
  const plugin = await Bun.build({
    entrypoints: [join(root, "src/plugin/ai_sprite_asset_bench.ts")],
    outdir: join(stage, "plugin"),
    target: "browser",
    format: "iife",
    naming: "[name].[ext]",
    define,
  });
  const server = await Bun.build({
    entrypoints: [join(root, "src/mcp/main.ts")],
    outdir: join(stage, "mcp"),
    target: "bun",
    format: "esm",
    naming: "server.js",
    define,
  });
  for (const r of [plugin, server])
    if (!r.success) {
      for (const l of r.logs) console.error(l);
      throw new Error("build failed; the destination was not touched");
    }
  const docs: [string, string][] = [
    ["docs/AUTHORING.md", "authoring-guide.md"],
    ["docs/API.md", "api.md"],
    ["docs/ANIMATION.md", "animation.md"],
    ["docs/PHYSICAL-AUTHORING.md", "physical-authoring.md"],
    ["docs/MODELING.md", "modeling.md"],
    ["docs/REVIEW.md", "review.md"],
    ["docs/specs/dsl-semantics.md", "domain-semantics.md"],
    ["docs/specs/sprite-production.md", "sprite-production.md"],
    [
      "docs/examples/articulated-character.md",
      "articulated-character-example.md",
    ],
  ];
  await mkdir(join(stage, "reference"), { recursive: true });
  for (const [src, dst] of docs)
    await copyFile(join(root, src), join(stage, "reference", dst));
  await writeFile(
    join(stage, "INSTALL.md"),
    `# AI Sprite Asset Bench installation (generated)

Version ${PRODUCT_VERSION}, build ${buildCommit}. Nothing here changes your machine settings.

1. Editor: load \`plugin/ai_sprite_asset_bench.js\` in Blockbench Desktop 5.x (File > Plugins > Load Plugin from File, or copy it into the plugins folder).
2. Bridge: run "Start local MCP bridge..." in the editor (allow the local network permission once), choose a port and a token.
3. Agent: run \`bun <this directory>/mcp/server.js\` as an MCP stdio server with environment AI_SPRITE_BRIDGE_PORT and AI_SPRITE_BRIDGE_TOKEN (see the repository's docs/MCP.md for Claude Code and Codex examples).
4. Updating: run the build again with this directory as the destination; only the files listed in manifest.json are replaced. Rebuild plugin and server together (status reports a mismatch otherwise).
`,
  );

  // 2. Manifest of the staged files.
  const files: Record<string, FileEntry> = {};
  const walk = async (dir: string, prefix = ""): Promise<void> => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(join(dir, e.name), rel);
      else {
        const buf = new Uint8Array(await readFile(join(dir, e.name)));
        files[rel] = { bytes: buf.length, sha256: sha256(buf) };
      }
    }
  };
  await walk(stage);
  const manifestText = `${JSON.stringify({ name: NAME, version: PRODUCT_VERSION, commit: buildCommit, dirty, bridgeProtocol: BRIDGE_PROTOCOL, files }, null, 2)}\n`;

  // 3. Decide, before writing anything, that every output is ours to create or replace.
  const owned = await inspectDestination();
  const mine = new Set([...owned.keys(), "manifest.json"]);
  for (const rel of [...Object.keys(files), "manifest.json"]) {
    await checkParents(rel);
    const target = join(out, ...rel.split("/"));
    const s = await exists(target);
    if (s && !mine.has(rel))
      refuse(
        `'${target}' already exists and is not part of a previous ${NAME} layout, so it is left untouched. Choose an empty directory as the destination; nothing was changed.`,
      );
    if (s && (s.isSymbolicLink() || !s.isFile()))
      refuse(`'${target}' is not a regular file; nothing was changed.`);
  }

  // 4. Apply: replace owned files atomically one by one, then drop files this build no longer has.
  await mkdir(out, { recursive: true });
  for (const rel of Object.keys(files)) {
    const target = join(out, ...rel.split("/"));
    await mkdir(dirname(target), { recursive: true });
    const tmp = `${target}.new-${process.pid}`;
    await copyFile(join(stage, ...rel.split("/")), tmp);
    await rename(tmp, target);
  }
  for (const rel of owned.keys())
    if (!(rel in files) && rel !== "manifest.json") {
      await unlink(join(out, ...rel.split("/"))).catch(() => {});
      // Remove a directory only when this removal left it empty; never recursively.
      let dir = dirname(join(out, ...rel.split("/")));
      while (dir !== out && dir.startsWith(out)) {
        try {
          await rmdir(dir);
        } catch {
          break;
        }
        dir = dirname(dir);
      }
    }
  const manifestTmp = join(out, `manifest.json.new-${process.pid}`);
  await writeFile(manifestTmp, manifestText);
  await rename(manifestTmp, join(out, "manifest.json"));
  console.log(
    `built distribution ${out} (${Object.keys(files).length} files, ${PRODUCT_VERSION} ${buildCommit}${owned.size ? ", updated in place" : ""})`,
  );
} catch (e) {
  console.error(e instanceof Refusal ? `refused: ${e.message}` : e);
  process.exitCode = e instanceof Refusal ? 2 : 1;
} finally {
  await rm(stage, { recursive: true, force: true });
}
