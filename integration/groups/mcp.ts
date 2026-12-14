/**
 * mcp: the real Bun stdio MCP server, driven by the official SDK client, talking to the real
 * editor plugin through the authenticated loopback bridge. Images are decoded and compared with
 * the direct operation; the bridge token never appears in results.
 */
import { expect } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  rmdir,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createServer, connect as tcpConnect } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import {
  BRIDGE_PROTOCOL,
  encodeFrame,
  FrameDecoder,
} from "../../src/bridge/protocol";
import type { ProductApi } from "../../src/plugin/ai_sprite_asset_bench";
import type { PreviewResult } from "../../src/plugin/operations";
import {
  PREVIEW_ENTRIES,
  previewSeed,
} from "../../tests/fixtures/preview/seed";
import { exampleDocuments } from "../../tests/fixtures/realization/example";
import { decodePng, fromBase64, must } from "../../tests/support/png";
import { type GroupContext, op } from "../context";
import { ROOT } from "../host";

const SERVER_ENTRY = join(ROOT, "src", "mcp", "main.ts");
const TOKEN = "t0ken-for-tests-only-0123456789abcdef";

interface Conn {
  readonly client: Client;
  close(): Promise<void>;
}

export async function connectServer(
  env: Record<string, string>,
  entry = SERVER_ENTRY,
  cwd?: string,
): Promise<Conn> {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env))
    if (v !== undefined && !k.startsWith("AI_SPRITE_BRIDGE_")) clean[k] = v;
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entry],
    env: { ...clean, ...env },
    ...(cwd ? { cwd } : {}),
    stderr: "pipe",
  });
  const client = new Client({ name: "m0004-test-client", version: "1.0.0" });
  await client.connect(transport);
  return { client, close: () => client.close() };
}

type ToolOut = {
  isError?: boolean;
  content: { type: string; text?: string; data?: string; mimeType?: string }[];
  // biome-ignore lint/suspicious/noExplicitAny: structured MCP results are navigated loosely by the tests
  structuredContent?: Record<string, any>;
};

export async function call(
  conn: Conn,
  name: string,
  args: Record<string, unknown> = {},
): Promise<ToolOut> {
  return (await conn.client.callTool({
    name,
    arguments: args,
  })) as unknown as ToolOut;
}
export async function callOk(
  conn: Conn,
  name: string,
  args: Record<string, unknown> = {},
): Promise<ToolOut> {
  const r = await call(conn, name, args);
  if (r.isError)
    throw new Error(
      `${name} failed: ${JSON.stringify(r.structuredContent?.failure ?? r.content)}`,
    );
  return r;
}

const bridgeApi = (page: GroupContext["page"], fn: string, arg?: unknown) =>
  page.evaluate(
    async ([f, a]) => {
      const api = (globalThis as unknown as { AiSpriteAssetBench: ProductApi })
        .AiSpriteAssetBench.bridge;
      return await (
        api as unknown as Record<string, (x: unknown) => Promise<unknown>>
      )[f as string]?.(a);
    },
    [fn, arg] as const,
  );

export async function startBridge(
  ctx: GroupContext,
  token = TOKEN,
  port = 0,
): Promise<number> {
  const r = (await bridgeApi(ctx.page, "start", { port, token })) as {
    port: number;
  };
  return r.port;
}
export const stopBridge = (ctx: GroupContext) => bridgeApi(ctx.page, "stop");
const bridgeStatus = (ctx: GroupContext) =>
  bridgeApi(ctx.page, "status") as Promise<{
    listening: boolean;
    port: number | null;
    connections: number;
    authenticated: number;
  }>;

const ASSET = { kind: "asset", id: "preview.voxel#shape" } as const;
async function runBuild(dest: string): Promise<{ code: number; text: string }> {
  const p = Bun.spawn(
    [process.execPath, join(ROOT, "scripts", "build-dist.ts"), dest],
    { cwd: ROOT, stdout: "pipe", stderr: "pipe" },
  );
  const [out, err] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
  ]);
  return { code: await p.exited, text: out + err };
}
const bytesOf = async (p: string) =>
  Buffer.from(await readFile(p)).toString("base64");

const BAD = { "bad.voxel": "geometry g\n    nonsense here\n" };

export async function mcp(ctx: GroupContext): Promise<void> {
  const workspace = join(ctx.artifactDir, "mcp work space");
  await rm(workspace, { recursive: true, force: true });
  const snapshot = previewSeed();
  for (const [name, text] of Object.entries(snapshot)) {
    const p = join(workspace, name);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, text);
  }
  const files = Object.keys(snapshot);

  await ctx.scenario(
    "mcp",
    "offline: handshake, tools, resources and reference without an editor",
    async () => {
      const c = await connectServer({});
      try {
        const tools = (await c.client.listTools()).tools
          .map((t) => t.name)
          .sort();
        expect(tools).toEqual(
          [
            "status",
            "get_reference",
            "validate",
            "realize",
            "describe",
            "list_projects",
            "set_pose",
            "evaluate",
            "set_time",
            "save",
            "open",
            "release",
            "preview",
            "produce",
          ].sort(),
        );
        expect(c.client.getInstructions()).toContain("validate");
        const res = (await c.client.listResources()).resources.map(
          (r) => r.uri,
        );
        expect(res).toContain("asset-bench://reference/guide");
        const body = await c.client.readResource({
          uri: "asset-bench://reference/guide",
        });
        expect(
          String((body.contents[0] as { text: string }).text).length,
        ).toBeGreaterThan(500);
        const idx = await callOk(c, "get_reference");
        expect(idx.structuredContent?.topics.length).toBeGreaterThan(5);
        const topic = await callOk(c, "get_reference", { topic: "geometry" });
        expect(topic.content[0]?.text).toContain("geometry");
        const unk = await call(c, "get_reference", { topic: "nope" });
        expect(unk.isError).toBe(true);
        const st = await callOk(c, "status");
        expect(st.structuredContent?.bridge.connected).toBe(false);
        expect(st.structuredContent?.bridge.error.code).toBe("bridge.no-token");
        const v = await call(c, "validate", {
          snapshot,
          entries: [...PREVIEW_ENTRIES],
        });
        expect(v.isError).toBe(true);
        expect(v.structuredContent?.failure.phase).toBe("bridge");
      } finally {
        await c.close();
      }
    },
  );

  await ctx.scenario(
    "mcp",
    "bridge: validate, realize, preview, pose, save, open, release",
    async () => {
      const port = await startBridge(ctx);
      const c = await connectServer({
        AI_SPRITE_BRIDGE_PORT: String(port),
        AI_SPRITE_BRIDGE_TOKEN: TOKEN,
      });
      try {
        const st = await callOk(c, "status");
        expect(st.structuredContent?.bridge.connected).toBe(true);
        expect(JSON.stringify(st)).not.toContain(TOKEN);

        // Validation: workspace on disk (directory with a space, nested library), no project change.
        const before = (await callOk(c, "list_projects")).structuredContent
          ?.projects.length;
        const v = await callOk(c, "validate", {
          workspace: { root: workspace, files },
          entries: [...PREVIEW_ENTRIES],
        });
        expect(
          v.structuredContent?.declarations.some(
            (d: { id: string }) => d.id === ASSET.id,
          ),
        ).toBe(true);
        const vs = await callOk(c, "validate", {
          snapshot,
          entries: [...PREVIEW_ENTRIES],
        });
        expect(vs.structuredContent?.declarations.length).toBe(
          v.structuredContent?.declarations.length,
        );
        const bad = await call(c, "validate", {
          snapshot: BAD,
          entries: ["bad.voxel"],
        });
        expect(bad.isError).toBe(true);
        expect(bad.structuredContent?.failure.code).toBe("source.invalid");
        const diag = bad.structuredContent?.failure.diagnostics[0];
        expect(diag.span.document).toBe("bad.voxel");
        expect(diag.span.line).toBe(2);
        expect(
          (await callOk(c, "list_projects")).structuredContent?.projects.length,
        ).toBe(before);

        const r = await callOk(c, "realize", {
          workspace: { root: workspace, files },
          entries: [...PREVIEW_ENTRIES],
          target: ASSET,
        });
        const key: string = r.structuredContent?.summary.key;
        const again = await call(c, "realize", {
          snapshot,
          entries: [...PREVIEW_ENTRIES],
          target: ASSET,
        });
        expect(again.isError).toBe(true);
        const replaced = await callOk(c, "realize", {
          snapshot,
          entries: [...PREVIEW_ENTRIES],
          target: ASSET,
          replace: true,
        });
        expect(replaced.structuredContent?.summary.key).toBe(key);
        expect(
          (await callOk(c, "describe", { key })).structuredContent?.ok,
        ).toBe(true);
        const list = (await callOk(c, "list_projects")).structuredContent;
        expect(list?.ownedKeys).toContain(key);

        // Preview over MCP equals the direct operation, decoded.
        const p = await callOk(c, "preview", {
          key,
          mode: "orientation",
          pixelsPerUnit: 4,
          sheet: true,
        });
        const imgs = p.content.filter((x) => x.type === "image");
        expect(imgs.length).toBe(5);
        expect(imgs.every((i) => i.mimeType === "image/png")).toBe(true);
        const sheet = decodePng(fromBase64(imgs[0]?.data as string));
        expect(sheet.width).toBeGreaterThan(8);
        const direct = (
          await op<Extract<PreviewResult, { ok: true }>>(ctx.page, "preview", {
            key,
            mode: "orientation",
            pixelsPerUnit: 4,
            sheet: true,
          })
        ).preview;
        const sheetPng = must(direct.sheet).png;
        expect(imgs[0]?.data).toBe(sheetPng);
        expect(imgs[1]?.data).toBe(must(direct.views[0]).png);
        expect(JSON.stringify(p.structuredContent)).not.toContain(
          sheetPng.slice(0, 64),
        );
        await mkdir(ctx.artifactDir, { recursive: true });
        await writeFile(
          join(ctx.artifactDir, "mcp-orientation-sheet.png"),
          Buffer.from(imgs[0]?.data as string, "base64"),
        );

        // PNG artifacts: written once, never replaced implicitly.
        const outDir = join(ctx.artifactDir, "mcp-out");
        await rm(outDir, { recursive: true, force: true });
        const w = await callOk(c, "preview", {
          key,
          mode: "orientation",
          pixelsPerUnit: 4,
          outputDir: outDir,
        });
        expect(w.structuredContent?.files.length).toBe(5);
        const first = await readFile(w.structuredContent?.files[0]);
        expect(first.length).toBeGreaterThan(50);
        const w2 = await call(c, "preview", {
          key,
          mode: "orientation",
          pixelsPerUnit: 4,
          outputDir: outDir,
        });
        expect(w2.isError).toBe(true);
        expect(w2.structuredContent?.failure.code).toBe(
          "preview.output-exists",
        );
        await callOk(c, "preview", {
          key,
          mode: "orientation",
          pixelsPerUnit: 4,
          outputDir: outDir,
          overwrite: true,
        });

        // Profile preview and pose.
        const prof = await callOk(c, "preview", { key, profile: "flat" });
        expect(prof.content.some((x) => x.type === "image")).toBe(true);
        const nopose = await call(c, "set_pose", { key, pose: "no_such_pose" });
        expect(nopose.isError).toBe(true);

        // Save / open / release.
        const file = join(ctx.artifactDir, "mcp save", "shape.bbmodel");
        await callOk(c, "save", { key, path: file });
        expect((await stat(file)).size).toBeGreaterThan(100);
        const exists = await call(c, "save", { key, path: file });
        expect(exists.isError).toBe(true);
        await callOk(c, "save", { key, path: file, overwrite: true });
        await callOk(c, "open", { path: file });
        await callOk(c, "release", { key });
        const after = (await callOk(c, "list_projects")).structuredContent;
        expect(after?.ownedKeys).not.toContain(key);
        expect(JSON.stringify(after)).not.toContain(TOKEN);
      } finally {
        await c.close();
        await stopBridge(ctx);
      }
    },
  );

  await ctx.scenario(
    "mcp",
    "bridge failures: wrong token, wrong port, stopped and restarted editor bridge",
    async () => {
      const port = await startBridge(ctx);
      const wrong = await connectServer({
        AI_SPRITE_BRIDGE_PORT: String(port),
        AI_SPRITE_BRIDGE_TOKEN: "wrong",
      });
      try {
        const r = await call(wrong, "list_projects");
        expect(r.isError).toBe(true);
        expect(r.structuredContent?.failure.phase).toBe("bridge");
        expect(JSON.stringify(r)).not.toContain(TOKEN);
      } finally {
        await wrong.close();
      }
      expect((await bridgeStatus(ctx)).authenticated).toBe(0);

      const c = await connectServer({
        AI_SPRITE_BRIDGE_PORT: String(port),
        AI_SPRITE_BRIDGE_TOKEN: TOKEN,
      });
      try {
        await callOk(c, "list_projects");
        await stopBridge(ctx);
        expect((await bridgeStatus(ctx)).listening).toBe(false);
        const down = await call(c, "list_projects");
        expect(down.isError).toBe(true);
        expect(down.structuredContent?.failure.phase).toBe("bridge");
        await startBridge(ctx, TOKEN, port);
        await callOk(c, "list_projects");
      } finally {
        await c.close();
        await stopBridge(ctx);
      }
      const st = await bridgeStatus(ctx);
      expect(st.listening).toBe(false);
      expect(st.connections).toBe(0);
    },
  );

  await ctx.scenario(
    "mcp",
    "concurrent clients are serialized and isolated",
    async () => {
      const port = await startBridge(ctx);
      const env = {
        AI_SPRITE_BRIDGE_PORT: String(port),
        AI_SPRITE_BRIDGE_TOKEN: TOKEN,
      };
      const a = await connectServer(env);
      const b = await connectServer(env);
      try {
        const [ra, rb] = await Promise.all([
          callOk(a, "validate", { snapshot, entries: [...PREVIEW_ENTRIES] }),
          callOk(b, "validate", { snapshot, entries: [...PREVIEW_ENTRIES] }),
        ]);
        expect(ra.structuredContent?.ok).toBe(true);
        expect(rb.structuredContent?.ok).toBe(true);
        const [x, y] = await Promise.all([
          callOk(a, "realize", {
            snapshot,
            entries: [...PREVIEW_ENTRIES],
            target: ASSET,
            replace: true,
          }),
          callOk(b, "realize", {
            snapshot,
            entries: [...PREVIEW_ENTRIES],
            target: { kind: "composition", id: "preview.voxel#rotated_pair" },
          }),
        ]);
        expect(x.structuredContent?.summary.key).not.toBe(
          y.structuredContent?.summary.key,
        );
        expect((await bridgeStatus(ctx)).authenticated).toBe(2);
      } finally {
        await a.close();
        await b.close();
        await stopBridge(ctx);
      }
    },
  );

  await ctx.scenario(
    "mcp",
    "plugin operations work without the bridge",
    async () => {
      expect((await bridgeStatus(ctx)).listening).toBe(false);
      const r = await op<{ ok: boolean }>(ctx.page, "validate", {
        snapshot,
        entries: [...PREVIEW_ENTRIES],
      });
      expect(r.ok).toBe(true);
    },
  );

  await ctx.scenario(
    "mcp",
    "installation layout: built outside the checkout, run from another directory",
    async () => {
      const dest = await mkdtemp(join(tmpdir(), "asset-bench-install-"));
      const cwd = await mkdtemp(join(tmpdir(), "asset-bench-cwd-"));
      try {
        expect((await runBuild(dest)).code).toBe(0);
        const manifest = JSON.parse(
          await readFile(join(dest, "manifest.json"), "utf8"),
        );
        expect(Object.keys(manifest.files)).toContain("mcp/server.js");
        expect(Object.keys(manifest.files)).toContain(
          "plugin/ai_sprite_asset_bench.js",
        );
        // Offline first: the embedded reference needs neither the checkout nor the editor.
        const off = await connectServer(
          {},
          join(dest, "mcp", "server.js"),
          cwd,
        );
        try {
          const idx = await callOk(off, "get_reference");
          expect(idx.structuredContent?.topics.length).toBeGreaterThan(5);
          const t = await callOk(off, "get_reference", { topic: "grammar" });
          expect(String(t.content[0]?.text).length).toBeGreaterThan(1000);
        } finally {
          await off.close();
        }
        const port = await startBridge(ctx);
        const c = await connectServer(
          {
            AI_SPRITE_BRIDGE_PORT: String(port),
            AI_SPRITE_BRIDGE_TOKEN: TOKEN,
          },
          join(dest, "mcp", "server.js"),
          cwd,
        );
        try {
          const st = await callOk(c, "status");
          expect(st.structuredContent?.bridge.connected).toBe(true);
          expect(st.structuredContent?.server.commit).not.toBe("development");
          // Distribution server with the development-built plugin: identical version, build not confirmable.
          expect(st.structuredContent?.bridge.compatibility.status).toBe(
            "unverified",
          );
          const r = await callOk(c, "realize", {
            snapshot,
            entries: [...PREVIEW_ENTRIES],
            target: ASSET,
          });
          const p = await callOk(c, "preview", {
            key: r.structuredContent?.summary.key,
            mode: "orientation",
            pixelsPerUnit: 4,
          });
          expect(
            p.content.filter((x) => x.type === "image").length,
          ).toBeGreaterThanOrEqual(4);
          await callOk(c, "release", { key: r.structuredContent?.summary.key });
        } finally {
          await c.close();
          await stopBridge(ctx);
        }

        // The plugin from the same distribution reports the same identity as the server.
        const distPlugin = join(dest, "plugin", "ai_sprite_asset_bench.js");
        try {
          await ctx.page.evaluate(async () => {
            await Plugins.registered.ai_sprite_asset_bench?.unload?.();
          });
          await ctx.page.evaluate(async (path) => {
            const plugin = new BBPlugin();
            await plugin.loadFromFile({ path, name: path, content: "" }, false);
          }, distPlugin);
          const port2 = await startBridge(ctx);
          const c2 = await connectServer(
            {
              AI_SPRITE_BRIDGE_PORT: String(port2),
              AI_SPRITE_BRIDGE_TOKEN: TOKEN,
            },
            join(dest, "mcp", "server.js"),
            cwd,
          );
          try {
            const st2 = (await callOk(c2, "status")).structuredContent;
            // Equal clean commits are matched; a dirty tree can never be confirmed, even for one build command.
            expect(st2?.bridge.compatibility.status).toBe(
              manifest.dirty ? "unverified" : "matched",
            );
            expect(st2?.bridge.plugin.commit).toBe(manifest.commit);
            expect(st2?.bridge.plugin.version).toBe(manifest.version);
            expect(st2?.server.commit).toBe(manifest.commit);
            expect(st2?.server.version).toBe(manifest.version);
          } finally {
            await c2.close();
            await stopBridge(ctx);
          }
        } finally {
          await ctx.page.evaluate(async () => {
            await Plugins.registered.ai_sprite_asset_bench?.unload?.();
          });
          await ctx.ensureProduct();
        }
      } finally {
        await rm(dest, { recursive: true, force: true });
        await rm(cwd, { recursive: true, force: true });
      }
    },
  );

  await ctx.scenario(
    "mcp",
    "distribution builds never delete or replace unrelated files",
    async () => {
      const base = await mkdtemp(join(tmpdir(), "asset-bench-safe-"));
      try {
        // Fresh, empty destination; then an in-place update that keeps the user's own additions.
        const dest = join(base, "layout");
        expect((await runBuild(dest)).code).toBe(0);
        await writeFile(join(dest, "notes.txt"), "mine");
        await mkdir(join(dest, "mcp", "extra"), { recursive: true });
        await writeFile(join(dest, "mcp", "extra", "keep.txt"), "mine too");
        const serverBefore = await bytesOf(join(dest, "mcp", "server.js"));
        const again = await runBuild(dest);
        expect(again.code).toBe(0);
        expect(again.text).toContain("updated in place");
        expect(await readFile(join(dest, "notes.txt"), "utf8")).toBe("mine");
        expect(
          await readFile(join(dest, "mcp", "extra", "keep.txt"), "utf8"),
        ).toBe("mine too");
        expect(await bytesOf(join(dest, "mcp", "server.js"))).toBe(
          serverBefore,
        );

        // A file we built but the user edited is not replaced automatically.
        await writeFile(
          join(dest, "plugin", "ai_sprite_asset_bench.js"),
          "edited by hand",
        );
        const edited = await runBuild(dest);
        expect(edited.code).toBe(2);
        expect(edited.text).toContain("modified after it was built");
        expect(
          await readFile(
            join(dest, "plugin", "ai_sprite_asset_bench.js"),
            "utf8",
          ),
        ).toBe("edited by hand");

        // Occupied destination that is not ours: refused, every byte intact, including a file that
        // collides with an output name.
        const occupied = join(base, "occupied");
        await mkdir(join(occupied, "mcp"), { recursive: true });
        await mkdir(join(occupied, "docs"), { recursive: true });
        await writeFile(join(occupied, "keep.txt"), "do not touch");
        await writeFile(join(occupied, "docs", "a.md"), "doc");
        await writeFile(
          join(occupied, "mcp", "server.js"),
          "someone else's server",
        );
        const refused = await runBuild(occupied);
        expect(refused.code).toBe(2);
        expect(refused.text).toContain("empty directory");
        expect(await readFile(join(occupied, "keep.txt"), "utf8")).toBe(
          "do not touch",
        );
        expect(await readFile(join(occupied, "docs", "a.md"), "utf8")).toBe(
          "doc",
        );
        expect(await readFile(join(occupied, "mcp", "server.js"), "utf8")).toBe(
          "someone else's server",
        );
        expect(await readdir(occupied)).not.toContain("manifest.json");

        // A foreign manifest.json is not ours either; a colliding output name in an otherwise
        // recognized layout is refused as well.
        const foreign = join(base, "foreign");
        await mkdir(foreign, { recursive: true });
        await writeFile(
          join(foreign, "manifest.json"),
          JSON.stringify({ name: "other-tool", files: {} }),
        );
        expect((await runBuild(foreign)).code).toBe(2);
        expect(
          JSON.parse(await readFile(join(foreign, "manifest.json"), "utf8"))
            .name,
        ).toBe("other-tool");
        const mixed = join(base, "mixed");
        expect((await runBuild(mixed)).code).toBe(0);
        const manifest = JSON.parse(
          await readFile(join(mixed, "manifest.json"), "utf8"),
        );
        delete manifest.files["INSTALL.md"]; // INSTALL.md is now an unowned name
        await writeFile(join(mixed, "manifest.json"), JSON.stringify(manifest));
        await writeFile(join(mixed, "INSTALL.md"), "my own install notes");
        expect((await runBuild(mixed)).code).toBe(2);
        expect(await readFile(join(mixed, "INSTALL.md"), "utf8")).toBe(
          "my own install notes",
        );

        // Redirected paths (real directory junctions, owned temporary directories only).
        const real = join(base, "real");
        await mkdir(real, { recursive: true });
        await writeFile(join(real, "sentinel.txt"), "behind the link");
        const viaLink = join(base, "via-link");
        await symlink(real, viaLink, "junction");
        try {
          // A destination below a redirected ancestor (the destination itself does not exist yet).
          const below = await runBuild(join(viaLink, "layout"));
          expect(below.code).toBe(2);
          expect(below.text).toContain("symbolic link or junction");
          expect(below.text).toContain(viaLink);
          expect(await readdir(real)).toEqual(["sentinel.txt"]);
          expect(await readFile(join(real, "sentinel.txt"), "utf8")).toBe(
            "behind the link",
          );
        } finally {
          await rmdir(viaLink); // removes the link, never its target
        }

        // A previous manifest-owned file that the new build no longer produces, beneath a parent that
        // was replaced by a junction. Its bytes agree with the manifest, so only the path check can
        // stop the build from reading and deleting it through the redirect.
        const upd = join(base, "update");
        expect((await runBuild(upd)).code).toBe(0);
        const elsewhere = join(base, "elsewhere");
        await mkdir(elsewhere, { recursive: true });
        const legacy = "obsolete legacy file";
        await writeFile(join(elsewhere, "old.txt"), legacy);
        const man = JSON.parse(
          await readFile(join(upd, "manifest.json"), "utf8"),
        );
        const { createHash } = await import("node:crypto");
        man.files["legacy/old.txt"] = {
          bytes: legacy.length,
          sha256: createHash("sha256").update(legacy).digest("hex"),
        };
        await writeFile(join(upd, "manifest.json"), JSON.stringify(man));
        const legacyLink = join(upd, "legacy");
        await symlink(elsewhere, legacyLink, "junction");
        const serverBytes = await bytesOf(join(upd, "mcp", "server.js"));
        const manifestBytes = await bytesOf(join(upd, "manifest.json"));
        try {
          const redirected = await runBuild(upd);
          expect(redirected.code).toBe(2);
          expect(redirected.text).toContain(legacyLink);
          expect(await readFile(join(elsewhere, "old.txt"), "utf8")).toBe(
            legacy,
          );
          // Refused before any change to the destination.
          expect(await bytesOf(join(upd, "mcp", "server.js"))).toBe(
            serverBytes,
          );
          expect(await bytesOf(join(upd, "manifest.json"))).toBe(manifestBytes);
        } finally {
          await rmdir(legacyLink);
        }
        // Without the redirect the same recognized layout updates normally (the obsolete file is
        // simply absent), and a missing ordinary directory is not mistaken for a link.
        expect((await runBuild(upd)).code).toBe(0);
        expect(
          (await runBuild(join(base, "new", "deeper", "layout"))).code,
        ).toBe(0);
      } finally {
        await rm(base, { recursive: true, force: true });
      }
    },
  );

  await ctx.scenario(
    "mcp",
    "preview outputs: no visual result is refused; concurrent clients never overwrite each other",
    async () => {
      const port = await startBridge(ctx);
      const env = {
        AI_SPRITE_BRIDGE_PORT: String(port),
        AI_SPRITE_BRIDGE_TOKEN: TOKEN,
      };
      const a = await connectServer(env);
      const b = await connectServer(env);
      try {
        const r = await callOk(a, "realize", {
          snapshot,
          entries: [...PREVIEW_ENTRIES],
          target: ASSET,
        });
        const key: string = r.structuredContent?.summary.key;
        // Requests that would return nothing visual are refused; sheet-only and view-only are valid.
        for (const bad of [
          { includeViews: false, sheet: false },
          { includeViews: false, views: ["front"] },
        ]) {
          const n = await call(a, "preview", { key, profile: "flat", ...bad });
          expect(n.isError).toBe(true);
          expect(n.structuredContent?.failure.code).toBe("preview.no-output");
        }
        const sheetOnly = await callOk(a, "preview", {
          key,
          profile: "flat",
          includeViews: false,
        });
        expect(
          sheetOnly.content.filter((x) => x.type === "image"),
        ).toHaveLength(1);
        const viewsOnly = await callOk(a, "preview", {
          key,
          profile: "flat",
          views: ["front"],
        });
        expect(
          viewsOnly.content.filter((x) => x.type === "image"),
        ).toHaveLength(1);

        // Two actual MCP clients, same destination, different content: one winner, bytes preserved.
        const outDir = join(ctx.artifactDir, "mcp-race");
        await rm(outDir, { recursive: true, force: true });
        const req = (ppu: number) => ({
          key,
          mode: "orientation",
          views: ["front"],
          sheet: false,
          pixelsPerUnit: ppu,
          outputDir: outDir,
          outputPrefix: "race-",
        });
        const [ra, rb] = await Promise.all([
          call(a, "preview", req(4)),
          call(b, "preview", req(8)),
        ]);
        const results = [ra, rb];
        expect(results.filter((x) => !x.isError)).toHaveLength(1);
        const loser = results.find((x) => x.isError) as ToolOut;
        expect(loser.structuredContent?.failure.code).toBe(
          "preview.output-exists",
        );
        const winner = results.find((x) => !x.isError) as ToolOut;
        const file = winner.structuredContent?.files[0] as string;
        expect(await bytesOf(file)).toBe(
          winner.content.find((x) => x.type === "image")?.data as string,
        );
      } finally {
        await a.close();
        await b.close();
        await stopBridge(ctx);
      }
    },
  );

  await ctx.scenario(
    "mcp",
    "bridge lifecycle: overlapping starts, stop while starting, port conflicts, restart without leaks",
    async () => {
      const probe = (port: number) =>
        new Promise<string>((resolve) => {
          const s = tcpConnect({ host: "127.0.0.1", port });
          s.once("connect", () => {
            s.destroy();
            resolve("open");
          });
          s.once("error", (e: NodeJS.ErrnoException) =>
            resolve(e.code ?? "error"),
          );
        });
      const inPage = <T>(fn: (token: string) => Promise<T>) =>
        ctx.page.evaluate(fn as never, TOKEN) as Promise<T>;

      // Overlapping starts: exactly one listener, the other refused, identity unchanged.
      const overlap = await inPage(async (token) => {
        const api = (
          globalThis as unknown as { AiSpriteAssetBench: ProductApi }
        ).AiSpriteAssetBench.bridge;
        const r = await Promise.allSettled([
          api.start({ port: 0, token }),
          api.start({ port: 0, token: `${token}-second` }),
        ]);
        return {
          states: r.map((x) => x.status),
          codes: r.map((x) =>
            x.status === "rejected"
              ? (x.reason as { code: string }).code
              : null,
          ),
          port: r[0].status === "fulfilled" ? r[0].value.port : null,
          status: api.status(),
        };
      });
      expect(overlap.states).toEqual(["fulfilled", "rejected"]);
      expect(overlap.codes[1]).toBe("bridge.already-started");
      expect(overlap.status.listening).toBe(true);
      const c = await connectServer({
        AI_SPRITE_BRIDGE_PORT: String(overlap.port),
        AI_SPRITE_BRIDGE_TOKEN: TOKEN,
      });
      try {
        await callOk(c, "list_projects"); // the first start's token is the active identity
      } finally {
        await c.close();
      }
      await stopBridge(ctx);
      const port = overlap.port as number;
      expect(await probe(port)).toBe("ECONNREFUSED");

      // Stop while the listen is still pending: the start fails truthfully, nothing is left behind.
      const pending = await ctx.page.evaluate(
        async ([token, p]) => {
          const api = (
            globalThis as unknown as { AiSpriteAssetBench: ProductApi }
          ).AiSpriteAssetBench.bridge;
          const start = api.start({ port: p, token });
          const stopped = api.stop();
          const r = await Promise.allSettled([start]);
          await stopped;
          return {
            code:
              r[0].status === "rejected"
                ? (r[0].reason as { code: string }).code
                : null,
            status: api.status(),
          };
        },
        [TOKEN, port] as const,
      );
      expect(pending.code).toBe("bridge.stopped-while-starting");
      expect(pending.status.listening).toBe(false);
      expect(await probe(port)).toBe("ECONNREFUSED");
      // The same port starts again (no orphaned listener) and a real SDK call works after recovery.
      expect(await startBridge(ctx, TOKEN, port)).toBe(port);
      const again = await connectServer({
        AI_SPRITE_BRIDGE_PORT: String(port),
        AI_SPRITE_BRIDGE_TOKEN: TOKEN,
      });
      try {
        await callOk(again, "list_projects");
      } finally {
        await again.close();
      }
      await stopBridge(ctx);
      expect(await probe(port)).toBe("ECONNREFUSED");

      // A busy port is a recoverable failure.
      const blocker = createServer();
      const busy = await new Promise<number>((resolve) =>
        blocker.listen(0, "127.0.0.1", () =>
          resolve((blocker.address() as { port: number }).port),
        ),
      );
      try {
        const clash = await ctx.page.evaluate(
          async ([token, p]) => {
            const api = (
              globalThis as unknown as { AiSpriteAssetBench: ProductApi }
            ).AiSpriteAssetBench.bridge;
            try {
              await api.start({ port: p, token });
              return { code: null, status: api.status() };
            } catch (e) {
              return {
                code: (e as { code: string }).code,
                status: api.status(),
              };
            }
          },
          [TOKEN, busy] as const,
        );
        expect(clash.code).toBe("bridge.port-in-use");
        expect(clash.status.listening).toBe(false);
      } finally {
        blocker.close();
      }
      expect(await startBridge(ctx)).toBeGreaterThan(0);
      await stopBridge(ctx);
    },
  );

  await ctx.scenario(
    "mcp",
    "version and protocol identity are diagnosed instead of silently trusted",
    async () => {
      // Protocol mismatch against the real plugin bridge: refused with its own code.
      const port = await startBridge(ctx);
      try {
        const reply = await new Promise<{
          ok: boolean;
          error?: { code: string };
        }>((resolve, reject) => {
          const s = tcpConnect({ host: "127.0.0.1", port });
          const d = new FrameDecoder();
          s.on("data", (chunk) => {
            const m = d.push(chunk)[0] as
              | { ok: boolean; error?: { code: string } }
              | undefined;
            if (m) {
              s.destroy();
              resolve(m);
            }
          });
          s.once("error", reject);
          s.once("connect", () =>
            s.write(
              encodeFrame({
                id: 1,
                op: "hello",
                args: { token: TOKEN, protocol: BRIDGE_PROTOCOL + 1 },
              }),
            ),
          );
        });
        expect(reply.ok).toBe(false);
        expect(reply.error?.code).toBe("bridge.protocol-mismatch");
      } finally {
        await stopBridge(ctx);
      }

      // A plugin of another version (a stand-in bridge answering hello) is reported by status.
      const fake = createServer((socket) => {
        const d = new FrameDecoder();
        socket.on("error", () => {});
        socket.on("data", (chunk) => {
          for (const m of d.push(chunk) as { id: number; op: string }[])
            socket.write(
              encodeFrame({
                id: m.id,
                ok: true,
                result:
                  m.op === "hello"
                    ? {
                        protocol: BRIDGE_PROTOCOL,
                        plugin: {
                          id: "ai_sprite_asset_bench",
                          version: "99.0.0",
                          commit: "feedface0000",
                        },
                        host: { name: "Blockbench", version: "test" },
                        operations: ["status"],
                      }
                    : { plugin: {}, host: {}, bridge: {}, projects: {} },
              }),
            );
        });
      });
      const fakePort = await new Promise<number>((resolve) =>
        fake.listen(0, "127.0.0.1", () =>
          resolve((fake.address() as { port: number }).port),
        ),
      );
      const c = await connectServer({
        AI_SPRITE_BRIDGE_PORT: String(fakePort),
        AI_SPRITE_BRIDGE_TOKEN: TOKEN,
      });
      try {
        const st = await callOk(c, "status");
        expect(st.structuredContent?.bridge.compatibility.status).toBe(
          "mismatch",
        );
        expect(st.content[0]?.text).toContain("mismatch");
        expect(st.content[0]?.text).toContain("99.0.0");
      } finally {
        await c.close();
        fake.close();
      }
    },
  );

  await ctx.scenario(
    "mcp",
    "motion over MCP: realize animated, evaluate, set_time and temporal preview files",
    async () => {
      const port = await startBridge(ctx);
      const conn = await connectServer({
        AI_SPRITE_BRIDGE_PORT: String(port),
        AI_SPRITE_BRIDGE_TOKEN: TOKEN,
      });
      try {
        const docs = exampleDocuments();
        const r = await callOk(conn, "realize", {
          snapshot: docs,
          entries: ["scene.voxel"],
          target: { kind: "composition", id: "scene.voxel#green_reach" },
        });
        const key: string = r.structuredContent?.summary.key;
        expect(r.structuredContent?.summary.motion.evaluated).toBe(true);
        const e = await callOk(conn, "evaluate", {
          key,
          times: [0.8, 0.2],
          events: { from: 0, to: 0.8 },
        });
        expect(e.structuredContent?.samples).toHaveLength(2);
        expect(e.structuredContent?.samples[0].time).toBe(0.8);
        expect(Array.isArray(e.structuredContent?.events.occurrences)).toBe(
          true,
        );
        // no arbitrary batch limit: more than the old 256 times is an ordinary request
        const many = await callOk(conn, "evaluate", {
          key,
          times: Array.from({ length: 300 }, (_, i) => (i * 0.8) / 299),
        });
        expect(many.structuredContent?.samples).toHaveLength(300);
        // a representative capacity refusal over the real transport, with a deliberately narrow
        // budget (no huge response is ever built), then an ordinary request again
        const t0 = (await call(conn, "evaluate", { key, times: [0.1] }))
          .structuredContent?.motion.time;
        await ctx.page.evaluate(() =>
          (globalThis as any).AiSpriteAssetBench.setBudgetsForTest({
            response: 4000,
          }),
        );
        let over: Awaited<ReturnType<typeof call>>;
        try {
          over = await call(conn, "evaluate", {
            key,
            times: Array.from({ length: 300 }, (_, i) => (i * 0.8) / 299),
          });
        } finally {
          await ctx.page.evaluate(() =>
            (globalThis as any).AiSpriteAssetBench.setBudgetsForTest(null),
          );
        }
        expect(over.isError).toBe(true);
        expect(over.structuredContent?.failure.code).toBe(
          "motion.response-too-large",
        );
        expect(over.structuredContent?.failure.message).toContain("split");
        expect(
          (await callOk(conn, "evaluate", { key, times: [0.1] }))
            .structuredContent?.motion.time,
        ).toBe(t0);
        const bad = await call(conn, "evaluate", { key, times: [99] });
        expect(bad.isError).toBe(true);
        expect(bad.structuredContent?.failure.code).toBe("motion.time-invalid");
        const st = await callOk(conn, "set_time", { key, time: 0.4 });
        expect(st.structuredContent?.motion.time).toBe(0.4);
        const outDir = join(ctx.artifactDir, "mcp-temporal");
        await rm(outDir, { recursive: true, force: true });
        const pv = await callOk(conn, "preview", {
          key,
          profile: "game",
          views: ["front", "left"],
          times: [0, 0.4],
          outputDir: outDir,
        });
        const files = ((pv.structuredContent?.files ?? []) as string[]).map(
          (f) => f.replace(/^.*[\\/]/, ""),
        );
        expect(files.sort()).toEqual(
          [
            "sheet.png",
            "time-0-view-0-front.png",
            "time-0-view-2-left.png",
            "time-1-view-0-front.png",
            "time-1-view-2-left.png",
          ].sort(),
        );
        expect(pv.content.filter((x) => x.type === "image")).toHaveLength(5);
        // the preview did not move the playhead set before it
        const d = await callOk(conn, "describe", { key });
        expect(d.structuredContent?.description.summary.motion.time).toBe(0.4);
      } finally {
        await conn.close();
        await stopBridge(ctx);
      }
    },
  );
}
