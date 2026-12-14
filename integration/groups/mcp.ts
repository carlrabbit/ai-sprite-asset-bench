/**
 * mcp: the real Bun stdio MCP server, driven by the official SDK client, talking to the real
 * editor plugin through the authenticated loopback bridge. Images are decoded and compared with
 * the direct operation; the bridge token never appears in results.
 */
import { expect } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import {
  PREVIEW_ENTRIES,
  previewSeed,
} from "../../tests/fixtures/preview/seed";
import { decodePng, fromBase64 } from "../../tests/support/png";
import { type GroupContext, op } from "../context";
import { ROOT } from "../host";

const SERVER_ENTRY = join(ROOT, "src", "mcp", "main.ts");
const TOKEN = "t0ken-for-tests-only-0123456789abcdef";

interface Conn {
  readonly client: Client;
  close(): Promise<void>;
}

async function connectServer(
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
  structuredContent?: Record<string, any>;
};

async function call(
  conn: Conn,
  name: string,
  args: Record<string, unknown> = {},
): Promise<ToolOut> {
  return (await conn.client.callTool({
    name,
    arguments: args,
  })) as unknown as ToolOut;
}
async function callOk(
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
      const api = (globalThis as any).AiSpriteAssetBench.bridge;
      return await api[f as string](a);
    },
    [fn, arg] as const,
  );

async function startBridge(
  ctx: GroupContext,
  token = TOKEN,
  port = 0,
): Promise<number> {
  const r = (await bridgeApi(ctx.page, "start", { port, token })) as {
    port: number;
  };
  return r.port;
}
const stopBridge = (ctx: GroupContext) => bridgeApi(ctx.page, "stop");
const bridgeStatus = (ctx: GroupContext) =>
  bridgeApi(ctx.page, "status") as Promise<{
    listening: boolean;
    port: number | null;
    connections: number;
    authenticated: number;
  }>;

const ASSET = { kind: "asset", id: "preview.voxel#shape" } as const;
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
            "save",
            "open",
            "release",
            "preview",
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
          v.structuredContent?.declarations.some((d: any) => d.id === ASSET.id),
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
          await op<any>(ctx.page, "preview", {
            key,
            mode: "orientation",
            pixelsPerUnit: 4,
            sheet: true,
          })
        ).preview;
        expect(imgs[0]?.data).toBe(direct.sheet.png);
        expect(imgs[1]?.data).toBe(direct.views[0].png);
        expect(JSON.stringify(p.structuredContent)).not.toContain(
          direct.sheet.png.slice(0, 64),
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
      const r = await op<any>(ctx.page, "validate", {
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
        const build = Bun.spawn(
          [process.execPath, join(ROOT, "scripts", "build-dist.ts"), dest],
          { cwd: ROOT, stdout: "pipe", stderr: "pipe" },
        );
        expect(await build.exited).toBe(0);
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
      } finally {
        await rm(dest, { recursive: true, force: true });
        await rm(cwd, { recursive: true, force: true });
      }
    },
  );
}
