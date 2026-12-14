/**
 * Reproduce the original ChatGPT first-pass compile, native realizations and offscreen previews.
 * This uses the repository's pure DSL compiler, owned Blockbench/CDP host and direct plugin API.
 * It does not edit model source files or use MCP/UI automation.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { compile, formatDiagnostic } from "../../../src/dsl";
import {
  awaitDebugEndpoint,
  findBlockbenchExecutable,
  waitFor,
  withHost,
} from "../../../integration/host";

const root = import.meta.dir;
const sourceNames = [
  "architecture.voxel",
  "furnishings.voxel",
  "materials.voxel",
  "rig.voxel",
  "scene.voxel",
] as const;
const entries = ["scene.voxel"] as const;
const outputDir = join(root, "previews", "first-pass");
const snapshot = Object.fromEntries(
  await Promise.all(
    sourceNames.map(async (name) => [
      name,
      await readFile(join(root, "models", name), "utf8"),
    ] as const),
  ),
);
const sourceHashes = Object.fromEntries(
  sourceNames.map((name) => [
    name,
    createHash("sha256").update(snapshot[name]).digest("hex"),
  ]),
);

await mkdir(outputDir, { recursive: true });
const compiled = compile(snapshot, { entries });
const compilerDiagnostics = compiled.diagnostics.map((diagnostic) => ({
  ...diagnostic,
  formatted: formatDiagnostic(diagnostic),
}));
const declarations = compiled.ok
  ? compiled.model.declarations.map((declaration) => ({
      id: declaration.id,
      kind: declaration.kind,
      name: declaration.name,
      ...(declaration.kind === "production"
        ? {
            elevation: declaration.elevation,
            pixelsPerUnit: declaration.pixelsPerUnit,
            views: declaration.views,
          }
        : {}),
    }))
  : [];

const report: Record<string, unknown> = {
  experiment: "ChatGPT MOSS Market first pass",
  command: "bun run experiments/modeling/grocery-shop/run.ts",
  compiler: {
    ok: compiled.ok,
    entries,
    sourceFiles: sourceNames,
    sourceSha256: sourceHashes,
    diagnostics: compilerDiagnostics,
    declarations,
  },
  host: null,
  realizations: [],
  previews: [],
};
const reportPath = join(outputDir, "results.json");
const saveReport = async () =>
  writeFile(
    reportPath,
    `${JSON.stringify(report, null, 2)}\n`.replace(/\r?\n/g, "\r\n"),
    "utf8",
  );
const compileOnly = process.argv.includes("--compile-only");

if (!compiled.ok) {
  await saveReport();
  console.error(JSON.stringify(report.compiler, null, 2));
  process.exitCode = 1;
} else if (compileOnly) {
  console.log(
    JSON.stringify(
      {
        ok: compiled.ok,
        entries,
        sourceSha256: sourceHashes,
        diagnostics: compilerDiagnostics,
        declarations: declarations.length,
        compositions: declarations
          .filter((declaration) => declaration.kind === "composition")
          .map((declaration) => declaration.id),
        profiles: declarations
          .filter((declaration) => declaration.kind === "production")
          .map((declaration) => declaration.id),
      },
      null,
      2,
    ),
  );
} else {
  await saveReport();
  const targets = [
    {
      kind: "asset" as const,
      id: "architecture.voxel#moss_market",
      label: "moss-market",
      profiles: [] as string[],
    },
    {
      kind: "composition" as const,
      id: "scene.voxel#shop_closed",
      label: "shop-closed",
      profiles: [
        "oblique_8",
        "oblique_16",
        "oblique_32",
        "low_16",
        "steep_16",
        "top_16",
        "inspection_48",
      ],
    },
    {
      kind: "composition" as const,
      id: "scene.voxel#shop_cutaway",
      label: "shop-cutaway",
      profiles: ["oblique_16"],
    },
    {
      kind: "composition" as const,
      id: "scene.voxel#shop_with_person",
      label: "shop-with-person",
      profiles: ["oblique_16"],
    },
    {
      kind: "composition" as const,
      id: "scene.voxel#shop_cutaway_with_person",
      label: "shop-cutaway-with-person",
      profiles: ["oblique_16"],
    },
  ];

  const { value, stop } = await withHost(
    {
      exe: findBlockbenchExecutable(),
      label: "cdp",
      runBudgetMs: 300_000,
      args: [
        "--remote-debugging-port=0",
        "--remote-debugging-address=127.0.0.1",
      ],
    },
    async (host) => {
      const port = await awaitDebugEndpoint(host);
      const browser = await chromium.connectOverCDP(
        `http://127.0.0.1:${port}`,
        { timeout: 30_000 },
      );
      host.release = () => browser.close();
      host.graceful = async () => {
        const session = await browser.newBrowserCDPSession();
        await session.send("Browser.close");
      };

      const page = await waitFor(
        "owned Blockbench editor page",
        async () => {
          for (const context of browser.contexts()) {
            for (const candidate of context.pages()) {
              const isEditor = await candidate
                .evaluate(() => typeof Blockbench !== "undefined")
                .catch(() => false);
              if (isEditor) return candidate;
            }
          }
          return undefined;
        },
        30_000,
      );
      const identity = await page.evaluate(() => ({
        version: Blockbench.version,
        isApp,
        pluginsPath: Plugins.path,
      }));
      if (
        !identity.isApp ||
        !identity.pluginsPath
          .toLowerCase()
          .startsWith(host.profile.toLowerCase())
      ) {
        throw new Error(
          `Owned Blockbench identity/profile check failed: ${JSON.stringify(identity)}`,
        );
      }
      await page.evaluate(async (bundlePath) => {
        const plugin = new BBPlugin();
        await plugin.loadFromFile(
          { path: bundlePath, name: bundlePath, content: "" },
          false,
        );
      }, join(root, "..", "..", "..", "dist", "ai_sprite_asset_bench.js"));
      await waitFor(
        "direct plugin API",
        () =>
          page.evaluate(() =>
            Boolean(
              (globalThis as { AiSpriteAssetBench?: unknown })
                .AiSpriteAssetBench,
            ),
          ),
        10_000,
      );
      report.host = {
        blockbenchVersion: identity.version,
        isApp: identity.isApp,
        profileClass: "owned disposable profile",
        debugAddress: "127.0.0.1",
      };
      await saveReport();

      const activeKeys: string[] = [];
      try {
        for (const target of targets) {
          const key = `grocery-shop:first-pass:${target.label}`;
          const result = await page.evaluate(
            (request) =>
              (
                globalThis as unknown as {
                  AiSpriteAssetBench: {
                    realize(value: unknown): Promise<unknown>;
                  };
                }
              ).AiSpriteAssetBench.realize(request),
            {
              key,
              snapshot,
              entries,
              target: { kind: target.kind, id: target.id },
            },
          );
          const record: Record<string, unknown> = {
            target: { kind: target.kind, id: target.id },
            key,
          };
          const realization = result as {
            ok?: boolean;
            summary?: unknown;
            warnings?: unknown;
            ik?: unknown;
            motion?: unknown;
            failure?: unknown;
          };
          record.result = realization.ok
            ? {
                ok: true,
                summary: realization.summary,
                warnings: realization.warnings,
                ik: realization.ik,
                motion: realization.motion,
              }
            : { ok: false, failure: realization.failure };
          (report.realizations as unknown[]).push(record);
          await saveReport();
          if (!(result as { ok?: boolean }).ok) continue;
          activeKeys.push(key);

          const description = await page.evaluate(
            (projectKey) =>
              (
                globalThis as unknown as {
                  AiSpriteAssetBench: {
                    describe(value: string): unknown;
                  };
                }
              ).AiSpriteAssetBench.describe(projectKey),
            key,
          );
          const nativeDescription = description as {
            ok?: boolean;
            description?: {
              summary: unknown;
              identities: readonly { kind: string }[];
              collections: readonly {
                name: string;
                children: readonly string[];
              }[];
            };
            failure?: unknown;
          };
          record.description = nativeDescription.ok
            ? {
                ok: true,
                summary: nativeDescription.description?.summary,
                identitiesByKind:
                  nativeDescription.description?.identities.reduce<
                    Record<string, number>
                  >((counts, identity) => {
                    counts[identity.kind] =
                      (counts[identity.kind] ?? 0) + 1;
                    return counts;
                  }, {}) ?? {},
                collections: nativeDescription.description?.collections.map(
                  ({ name, children }) => ({
                    name,
                    children: children.length,
                  }),
                ),
              }
            : { ok: false, failure: nativeDescription.failure };
          await saveReport();

          const profileModes =
            target.kind === "asset"
              ? [{ mode: "orientation" as const, label: "orientation" }]
              : target.profiles.map((profile) => ({
                  mode: "profile" as const,
                  label: profile,
                  profile: `scene.voxel#${profile}`,
                }));
          for (const mode of profileModes) {
            const previewResult = await page.evaluate(
              (request) =>
                (
                  globalThis as unknown as {
                    AiSpriteAssetBench: {
                      preview(value: unknown): Promise<unknown>;
                    };
                  }
                ).AiSpriteAssetBench.preview(request),
              {
                key,
                mode: mode.mode,
                ...(mode.profile ? { profile: mode.profile } : {}),
                sheet: true,
                sheetScale: 1,
                includeViews: true,
              },
            );
            const item: Record<string, unknown> = {
              target: target.id,
              key,
              mode: mode.mode,
              label: mode.label,
              request: {
                ...(mode.profile ? { profile: mode.profile } : {}),
                sheet: true,
                sheetScale: 1,
                includeViews: true,
              },
              files: [],
            };
            (report.previews as unknown[]).push(item);
            const payload = previewResult as {
              ok?: boolean;
              preview?: {
                sheet?: { png: string };
                views: readonly {
                  name: string;
                  png?: string;
                }[];
              };
            };
            if (payload.ok && payload.preview) {
              const fileList = item.files as string[];
              if (payload.preview.sheet?.png) {
                const file = `${target.label}--${mode.label}--sheet.png`;
                await writeFile(
                  join(outputDir, file),
                  Buffer.from(payload.preview.sheet.png, "base64"),
                );
                fileList.push(file);
              }
              for (const view of payload.preview.views) {
                if (!view.png) continue;
                const file = `${target.label}--${mode.label}--${view.name}.png`;
                await writeFile(
                  join(outputDir, file),
                  Buffer.from(view.png, "base64"),
                );
                fileList.push(file);
              }
              const { sheet, views, ...metadata } = payload.preview as {
                [key: string]: unknown;
                sheet?: { png: string; [key: string]: unknown };
                views: readonly {
                  png?: string;
                  [key: string]: unknown;
                }[];
              };
              item.result = {
                ok: true,
                preview: {
                  ...metadata,
                  ...(sheet
                    ? {
                        sheet: Object.fromEntries(
                          Object.entries(sheet).filter(
                            ([name]) => name !== "png",
                          ),
                        ),
                      }
                    : {}),
                  views: views.map((view) =>
                    Object.fromEntries(
                      Object.entries(view).filter(
                        ([name]) => name !== "png",
                      ),
                    ),
                  ),
                },
              };
            } else {
              item.result = previewResult;
            }
            await saveReport();
          }
          await page.evaluate(
            (projectKey) =>
              (
                globalThis as unknown as {
                  AiSpriteAssetBench: {
                    release(value: string): Promise<unknown>;
                  };
                }
              ).AiSpriteAssetBench.release(projectKey),
            key,
          );
          activeKeys.splice(activeKeys.indexOf(key), 1);
        }
      } finally {
        for (const key of activeKeys) {
          await page
            .evaluate(
              (projectKey) =>
                (
                  globalThis as unknown as {
                    AiSpriteAssetBench: {
                      release(value: string): Promise<unknown>;
                    };
                  }
                ).AiSpriteAssetBench.release(projectKey),
              key,
            )
            .catch(() => undefined);
        }
      }

      return {
        identity,
        realizations: report.realizations,
        previews: report.previews,
      };
    },
  );
  report.host = { ...(report.host as object), stop };
  report.run = {
    realizations: (value.realizations as unknown[]).length,
    previewCalls: (value.previews as unknown[]).length,
    pngFiles: (await Array.fromAsync(
      new Bun.Glob("*.png").scan(outputDir),
    )).length,
  };
  await saveReport();
  console.log(`Wrote ${reportPath}`);
  console.log(
    `Realizations: ${(report.realizations as unknown[]).length}; previews: ${(report.previews as unknown[]).length}; cleanup failures: ${stop.failures.length}`,
  );
  if (stop.failures.length > 0) process.exitCode = 1;
}
