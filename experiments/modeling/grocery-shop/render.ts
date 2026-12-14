/**
 * Reproducible, direct Blockbench model validation and offscreen preview batch for the grocery
 * shop experiment. Uses the repository-owned host/CDP lifecycle and actual plugin API; no MCP,
 * browser UI, viewport capture or alternate renderer is involved.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";
import "./generate";
import { compile } from "../../../src/dsl";
import {
  awaitDebugEndpoint,
  findBlockbenchExecutable,
  RUN_BUDGET_MS,
  STARTUP_TIMEOUT_MS,
  waitFor,
  withHost,
} from "../../../integration/host";

const root = import.meta.dir;
const repo = join(root, "../../../");
const bundle = join(repo, "dist", "ai_sprite_asset_bench.js");
const modelFiles = [
  "models/geometry.voxel",
  "models/shop.voxel",
  "models/shop_stock.voxel",
  "models/wordmark.voxel",
  "models/profiles.voxel",
];
const readSources = async (files: readonly string[]) =>
  Object.fromEntries(
    await Promise.all(
      files.map(async (file) => [file, await readFile(join(root, file), "utf8")]),
    ),
  );

async function assertCompiles(
  snapshot: Record<string, string>,
  entries: readonly string[],
): Promise<void> {
  const result = compile(snapshot, { entries });
  if (!result.ok)
    throw new Error(
      result.diagnostics
        .map(
          (d) =>
            `${d.span?.document ?? "?"}:${d.span?.line ?? "?"}:${d.span?.column ?? "?"} ${d.severity} ${d.code}: ${d.message}`,
        )
        .join("\n"),
    );
  console.log(
    `compile ${entries.join(", ")}: ok; ${result.model.declarations.length} declarations`,
  );
}

type Preview = {
  readonly ok: boolean;
  readonly failure?: { readonly phase: string; readonly code: string; readonly message: string };
  readonly preview?: {
    readonly target: { readonly kind: string; readonly id: string };
    readonly mode: string;
    readonly profile?: {
      readonly id: string;
      readonly elevation: number;
      readonly pixelsPerUnit: number;
      readonly ambient: number;
      readonly lights: readonly { readonly direction: readonly number[]; readonly intensity: number }[];
    };
    readonly views: readonly {
      readonly name: string;
      readonly azimuth: number;
      readonly elevation: number;
      readonly pixelsPerUnit: number;
      readonly width: number;
      readonly height: number;
      readonly offset: readonly number[];
      readonly coveredPixels: number;
      readonly png?: string;
    }[];
    readonly sheet?: { readonly png?: string };
  };
};

async function savePreview(
  api: (name: string, ...args: unknown[]) => Promise<any>,
  key: string,
  folder: string,
  label: string,
  request: Record<string, unknown>,
): Promise<void> {
  const result = (await api("preview", { key, ...request })) as Preview;
  if (!result.ok || !result.preview)
    throw new Error(
      `preview ${label}: ${result.failure?.phase ?? "unknown"}/${result.failure?.code ?? "unknown"}: ${result.failure?.message ?? "no preview data"}`,
    );
  const data = result.preview;
  const outDir = join(root, "previews", folder);
  await mkdir(outDir, { recursive: true });
  for (const view of data.views) {
    if (!view.png) throw new Error(`preview ${label}/${view.name} omitted PNG data`);
    await writeFile(
      join(outDir, `${label}-${view.name}.png`),
      Buffer.from(view.png, "base64"),
    );
  }
  if (data.sheet?.png)
    await writeFile(
      join(outDir, `${label}-sheet.png`),
      Buffer.from(data.sheet.png, "base64"),
    );
  const settings = {
    label,
    key,
    target: data.target,
    mode: data.mode,
    request,
    profile: data.profile,
    views: data.views.map(({ png: _png, ...view }) => view),
    files: data.views.map((v) => `${label}-${v.name}.png`),
    sheet: data.sheet?.png ? `${label}-sheet.png` : null,
  };
  await writeFile(
    join(outDir, `${label}.json`),
    `${JSON.stringify(settings, null, 2)}\n`,
  );
  console.log(
    `${label}: ${data.views.map((v) => `${v.name} e${v.elevation} ${v.pixelsPerUnit}px/m ${v.width}x${v.height} @${v.offset.join(",")}`).join("; ")}`,
  );
}

const blockoutSnapshot = await readSources(["models/blockout.voxel", "models/profiles.voxel"]);
await assertCompiles(blockoutSnapshot, ["models/blockout.voxel", "models/profiles.voxel"]);
const snapshot = await readSources(modelFiles);
const shopEntries = ["models/shop.voxel", "models/shop_stock.voxel", "models/profiles.voxel"];
await assertCompiles(snapshot, shopEntries);

const { value } = await withHost(
  {
    exe: findBlockbenchExecutable(),
    label: "cdp",
    runBudgetMs: RUN_BUDGET_MS,
    prepare: async (profile) => {
      await writeFile(
        join(profile, "plugin_permissions.json"),
        JSON.stringify({ ai_sprite_asset_bench: { allowed: { net: true } } }),
      );
    },
    args: [
      "--remote-debugging-port=0",
      "--remote-debugging-address=127.0.0.1",
    ],
  },
  async (host) => {
    const port = await awaitDebugEndpoint(host);
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
      timeout: STARTUP_TIMEOUT_MS,
    });
    host.release = () => browser.close();
    host.graceful = async () => {
      const session = await browser.newBrowserCDPSession();
      await session.send("Browser.close");
    };
    const page = await waitFor(
      "owned Blockbench editor page",
      async () => {
        for (const context of browser.contexts())
          for (const candidate of context.pages())
            if (await candidate.evaluate(() => typeof Blockbench !== "undefined").catch(() => false))
              return candidate;
        return undefined;
      },
      STARTUP_TIMEOUT_MS,
    );
    const identity = await page.evaluate(() => ({
      version: Blockbench.version,
      isApp,
      pluginPath: Plugins.path,
    }));
    if (!identity.isApp || !identity.pluginPath.toLowerCase().startsWith(host.profile.toLowerCase()))
      throw new Error(`Blockbench isolation check failed: ${JSON.stringify(identity)}`);
    console.log(`owned host: Blockbench ${identity.version}`);

    await page.evaluate(async (path) => {
      const plugin = new BBPlugin();
      await plugin.loadFromFile({ path, name: path, content: "" }, false);
    }, bundle);
    await waitFor(
      "direct plugin API",
      () => page.evaluate(() => Boolean((globalThis as any).AiSpriteAssetBench)),
      10_000,
    );
    const api = (name: string, ...args: unknown[]) =>
      page.evaluate(
        ([n, a]) =>
          (globalThis as any).AiSpriteAssetBench[n](...a),
        [name, args] as const,
      );

    const blockout = await api("realize", {
      snapshot: blockoutSnapshot,
      entries: ["models/blockout.voxel", "models/profiles.voxel"],
      target: { kind: "asset", id: "blockout_shop" },
      key: "grocery-shop:blockout",
    });
    if (!blockout.ok) throw new Error(`blockout realize: ${JSON.stringify(blockout.failure)}`);
    console.log(`blockout native summary: ${JSON.stringify(await api("describe", blockout.summary.key))}`);
    await savePreview(api, blockout.summary.key, "blockout", "blockout-oblique-45-16", {
      profile: "oblique_45_16",
      sheet: false,
    });

    const shop = await api("realize", {
      snapshot,
      entries: shopEntries,
      target: { kind: "composition", id: "stocked_street_view" },
      key: "grocery-shop:street",
    });
    if (!shop.ok) throw new Error(`street composition realize: ${JSON.stringify(shop.failure)}`);
    console.log(`street native summary: ${JSON.stringify(shop.summary.counts)}`);
    const streetProfiles = [
      "cardinal_16",
      "oblique_30_8",
      "oblique_30_16",
      "oblique_30_32",
      "oblique_45_16",
      "oblique_60_16",
      "topdown_90_16",
    ];
    for (const profile of streetProfiles)
      await savePreview(api, shop.summary.key, "final", `street-${profile}`, {
        profile,
        sheet: profile === "cardinal_16",
      });

    for (const [asset, label] of [
      ["grocery_shop_stocked", "roof-on"],
      ["grocery_shop_stocked_open", "roof-off"],
    ] as const) {
      const realized = await api("realize", {
        snapshot,
        entries: shopEntries,
        target: { kind: "asset", id: asset },
        key: `grocery-shop:${label}`,
      });
      if (!realized.ok) throw new Error(`${label} realize: ${JSON.stringify(realized.failure)}`);
      await savePreview(api, realized.summary.key, "final", label, {
        profile: "oblique_45_16",
        sheet: false,
      });
      if (label === "roof-on")
        await savePreview(api, realized.summary.key, "final", "shop-orientation", {
          mode: "orientation",
          pixelsPerUnit: 16,
          sheet: true,
        });
    }

    const interior = await api("realize", {
      snapshot,
      entries: shopEntries,
      target: { kind: "composition", id: "stocked_interior_view" },
      key: "grocery-shop:interior",
    });
    if (!interior.ok) throw new Error(`interior composition realize: ${JSON.stringify(interior.failure)}`);
    await savePreview(api, interior.summary.key, "final", "interior-topdown-90-16", {
      profile: "topdown_90_16",
      sheet: false,
    });
    await savePreview(api, interior.summary.key, "final", "interior-oblique-60-16", {
      profile: "oblique_60_16",
      sheet: false,
    });
    return { version: identity.version };
  },
);

console.log(`owned Blockbench session cleaned up; version ${value.version}`);
