/**
 * bridge: the authenticated loopback bridge of the real editor plugin, driven by the real bridge
 * client and the asset CLI. Operations are compared with the direct operation; the bridge token
 * never appears in results.
 */
import { expect } from "bun:test";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer, connect as tcpConnect } from "node:net";
import { join } from "node:path";
import {
  BRIDGE_PROTOCOL,
  encodeFrame,
  FrameDecoder,
} from "../../src/bridge/protocol";
import type { ProductApi } from "../../src/plugin/ai_sprite_asset_bench";
import type { PreviewResult } from "../../src/plugin/operations";
import { previewSeed } from "../../tests/fixtures/preview/seed";
import { exampleModules } from "../../tests/fixtures/realization/example";
import { decodePng, must } from "../../tests/support/png";
import {
  bridgeStatus,
  cli,
  cliOk,
  connectClient,
  sourceBundle,
  startBridge,
  stopBridge,
  TOKEN,
} from "../bridge";
import { type GroupContext, op } from "../context";
import { seedWorkspace } from "../workspace";

const ASSET = { kind: "asset", id: "workspace/preview.ts#shape" } as const;

const BAD = `import { fill, geometry } from "ai-sprite-asset-bench/author";
export const g = geometry({
  key: "g",
  size: [1, 1, 1],
  cellCm: 10,
  operations: [fill("bad.ts#missing")],
});
`;

export async function bridge(ctx: GroupContext): Promise<void> {
  const workspace = join(ctx.artifactDir, "bridge work space");
  await rm(workspace, { recursive: true, force: true });
  await seedWorkspace(workspace, "preview.ts", "preview");
  await writeFile(join(workspace, "bad.ts"), BAD);
  const source = () => sourceBundle(workspace, ["preview.ts"]);

  await ctx.scenario(
    "bridge",
    "validate, realize, preview, pose, save, open, release",
    async () => {
      const port = await startBridge(ctx);
      const c = connectClient(port);
      try {
        const st = await c.ok("status");
        expect(JSON.stringify(st)).not.toContain(TOKEN);

        // Validation of sources on disk (a directory with a space): no project change.
        const before = (await c.ok("list_projects")).projects.length;
        const bundle = source();
        const v = await c.ok("validate", { bundle });
        expect(
          v.declarations.some((d: { id: string }) => d.id === ASSET.id),
        ).toBe(true);
        const bad = await c.call("validate", {
          bundle: sourceBundle(workspace, ["bad.ts"]),
        });
        expect(bad.ok).toBe(false);
        const diag = bad.failure.diagnostics[0];
        expect(diag.declaration).toBe("workspace/bad.ts#g");
        expect(diag.code).toBe("ref.unknown");
        expect((await c.ok("list_projects")).projects.length).toBe(before);

        const realize = { bundle, target: ASSET, key: "bridged" };
        await c.ok("realize", realize);
        expect((await c.call("realize", realize)).ok).toBe(false);
        await c.ok("realize", { ...realize, replace: true });
        const key = "bridged";
        await c.ok("describe", { key });
        expect((await c.ok("list_projects")).ownedKeys).toContain(key);

        // Preview over the bridge equals the direct operation.
        const request = {
          key,
          mode: "orientation" as const,
          pixelsPerUnit: 4,
          sheet: true,
        };
        const bridged = (await c.ok("preview", request)).preview;
        expect(bridged.views).toHaveLength(4);
        expect(
          decodePng(Buffer.from(bridged.sheet.png, "base64")).width,
        ).toBeGreaterThan(8);
        const direct = (
          await op<Extract<PreviewResult, { ok: true }>>(
            ctx.page,
            "preview",
            request,
          )
        ).preview;
        expect(bridged.sheet.png).toBe(must(direct.sheet).png);
        expect(bridged.views[0].png).toBe(must(direct.views[0]).png);

        // The CLI's bridged preview writes exactly these bytes.
        const out = join(ctx.artifactDir, "bridge-out", "sheet.png");
        await rm(join(ctx.artifactDir, "bridge-out"), {
          recursive: true,
          force: true,
        });
        const written = await cliOk(port, [
          "preview",
          "--key",
          key,
          "--out",
          out,
          "--ppu",
          "4",
          "--sheet",
        ]);
        expect(written.files).toHaveLength(5);
        expect((await readFile(out)).toString("base64")).toBe(
          bridged.sheet.png,
        );

        // Profile preview and pose.
        expect(
          (await c.ok("preview", { key, mode: "profile", profile: "flat" }))
            .preview.views.length,
        ).toBeGreaterThan(0);
        expect(
          (await c.call("set_pose", { key, pose: "no_such_pose" })).ok,
        ).toBe(false);

        // Save / open / release.
        await mkdir(join(ctx.artifactDir, "bridge save"), { recursive: true });
        const file = join(ctx.artifactDir, "bridge save", "shape.bbmodel");
        await c.ok("save", { key, path: file, overwrite: true });
        expect((await stat(file)).size).toBeGreaterThan(100);
        expect((await c.call("save", { key, path: file })).ok).toBe(false);
        await c.ok("open", { path: file });
        await c.ok("release", { key });
        const after = await c.ok("list_projects");
        expect(after.ownedKeys).not.toContain(key);
        expect(JSON.stringify(after)).not.toContain(TOKEN);
      } finally {
        c.close();
        await stopBridge(ctx);
      }
    },
  );

  await ctx.scenario(
    "bridge",
    "failures: wrong token, stopped and restarted editor bridge",
    async () => {
      const port = await startBridge(ctx);
      const wrong = connectClient(port, "wrong-token-value");
      try {
        await expect(wrong.call("list_projects")).rejects.toMatchObject({
          code: expect.stringMatching(/^bridge\./),
        });
      } finally {
        wrong.close();
      }
      expect((await bridgeStatus(ctx)).authenticated).toBe(0);
      const refused = await cli(
        port,
        ["release", "--key", "none"],
        "wrong-token-value",
      );
      expect(refused.code).toBe(1);
      expect(refused.json.error.code).toStartWith("bridge.");

      const c = connectClient(port);
      try {
        await c.ok("list_projects");
        await stopBridge(ctx);
        expect((await bridgeStatus(ctx)).listening).toBe(false);
        await expect(c.call("list_projects")).rejects.toMatchObject({
          code: expect.stringMatching(/^bridge\./),
        });
        await startBridge(ctx, TOKEN, port);
        await c.ok("list_projects");
      } finally {
        c.close();
        await stopBridge(ctx);
      }
      const st = await bridgeStatus(ctx);
      expect(st.listening).toBe(false);
      expect(st.connections).toBe(0);
    },
  );

  await ctx.scenario(
    "bridge",
    "concurrent clients are serialized and isolated",
    async () => {
      const port = await startBridge(ctx);
      const a = connectClient(port);
      const b = connectClient(port);
      try {
        const bundle = source();
        await Promise.all([
          a.ok("validate", { bundle }),
          b.ok("validate", { bundle }),
        ]);
        await Promise.all([
          a.ok("realize", { bundle, target: ASSET, key: "first" }),
          b.ok("realize", {
            bundle,
            target: {
              kind: "composition",
              id: "workspace/preview.ts#rotated_pair",
            },
            key: "second",
          }),
        ]);
        expect((await a.ok("list_projects")).ownedKeys.sort()).toEqual([
          "first",
          "second",
        ]);
        expect((await bridgeStatus(ctx)).authenticated).toBe(2);
      } finally {
        a.close();
        b.close();
        await stopBridge(ctx);
      }
    },
  );

  await ctx.scenario(
    "bridge",
    "plugin operations work without the bridge",
    async () => {
      expect((await bridgeStatus(ctx)).listening).toBe(false);
      const r = await op<{ ok: boolean }>(ctx.page, "validate", {
        bundle: previewSeed(),
      });
      expect(r.ok).toBe(true);
    },
  );

  await ctx.scenario(
    "bridge",
    "preview requests with no visual result are refused",
    async () => {
      const port = await startBridge(ctx);
      const c = connectClient(port);
      try {
        await c.ok("realize", { bundle: source(), target: ASSET, key: "k" });
        const base = { key: "k", mode: "profile", profile: "flat" };
        for (const bad of [
          { includeViews: false, sheet: false },
          { includeViews: false, views: ["front"] },
        ]) {
          const r = await c.call("preview", { ...base, ...bad });
          expect(r.failure.code).toBe("preview.no-output");
        }
        const sheetOnly = (
          await c.ok("preview", { ...base, includeViews: false })
        ).preview;
        expect(sheetOnly.sheet).toBeDefined();
        expect(sheetOnly.views.some((v: { png?: string }) => v.png)).toBe(
          false,
        );
      } finally {
        c.close();
        await stopBridge(ctx);
      }
    },
  );

  await ctx.scenario(
    "bridge",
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
      const c = connectClient(overlap.port as number);
      try {
        await c.ok("list_projects"); // the first start's token is the active identity
      } finally {
        c.close();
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
      // The same port starts again (no orphaned listener) and a real call works after recovery.
      expect(await startBridge(ctx, TOKEN, port)).toBe(port);
      const again = connectClient(port);
      try {
        await again.ok("list_projects");
      } finally {
        again.close();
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
    "bridge",
    "a client of another protocol is refused",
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
    },
  );

  await ctx.scenario(
    "bridge",
    "motion: realize animated, evaluate, set time and temporal preview files",
    async () => {
      const port = await startBridge(ctx);
      const c = connectClient(port);
      try {
        const docs = join(ctx.artifactDir, "bridge-motion-sources");
        await mkdir(docs, { recursive: true });
        for (const [name, code] of Object.entries(exampleModules()))
          await writeFile(join(docs, name), code);
        const key = "motion";
        const realized = await cliOk(port, [
          "realize",
          "--workspace",
          docs,
          "--source",
          join(docs, "scene.ts"),
          "--composition",
          "green_reach",
          "--key",
          key,
        ]);
        expect(realized.result.summary.motion.evaluated).toBe(true);
        const e = (
          await cliOk(port, [
            "evaluate",
            "--key",
            key,
            "--times",
            "0.8,0.2",
            "--events",
            "0,0.8",
          ])
        ).evaluation;
        expect(e.samples).toHaveLength(2);
        expect(e.samples[0].time).toBe(0.8);
        expect(Array.isArray(e.events.occurrences)).toBe(true);
        // no arbitrary batch limit: more than the old 256 times is an ordinary request
        const times = Array.from({ length: 300 }, (_, i) => (i * 0.8) / 299);
        expect((await c.ok("evaluate", { key, times })).samples).toHaveLength(
          300,
        );
        // a representative capacity refusal over the real transport, with a deliberately narrow
        // budget (no huge response is ever built), then an ordinary request again
        const t0 = (await c.ok("evaluate", { key, times: [0.1] })).motion.time;
        await ctx.page.evaluate(() =>
          (globalThis as any).AiSpriteAssetBench.setBudgetsForTest({
            response: 4000,
          }),
        );
        let over: Awaited<ReturnType<typeof c.call>>;
        try {
          over = await c.call("evaluate", { key, times });
        } finally {
          await ctx.page.evaluate(() =>
            (globalThis as any).AiSpriteAssetBench.setBudgetsForTest(null),
          );
        }
        expect(over.failure.code).toBe("motion.response-too-large");
        expect(over.failure.message).toContain("split");
        expect(
          (await c.ok("evaluate", { key, times: [0.1] })).motion.time,
        ).toBe(t0);
        expect(
          (await c.call("evaluate", { key, times: [99] })).failure.code,
        ).toBe("motion.time-invalid");
        expect((await c.ok("set_time", { key, time: 0.4 })).motion.time).toBe(
          0.4,
        );
        const outDir = join(ctx.artifactDir, "bridge-temporal");
        await rm(outDir, { recursive: true, force: true });
        const preview = await cliOk(port, [
          "preview",
          "--key",
          key,
          "--profile",
          "game",
          "--views",
          "front,left",
          "--times",
          "0,0.4",
          "--sheet",
          "--out",
          join(outDir, "sheet.png"),
        ]);
        expect(
          (preview.files as string[])
            .map((f) => f.replace(/^.*[\\/]/, ""))
            .sort(),
        ).toEqual(
          [
            "sheet.png",
            "sheet.t0.front.png",
            "sheet.t0.left.png",
            "sheet.t1.front.png",
            "sheet.t1.left.png",
          ].sort(),
        );
        // the preview did not move the playhead set before it
        expect(
          (await c.ok("describe", { key })).description.summary.motion.time,
        ).toBe(0.4);
      } finally {
        c.close();
        await stopBridge(ctx);
      }
    },
  );
}
