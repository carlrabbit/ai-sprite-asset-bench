/**
 * Product plugin: realizes DSL assets and compositions as native Blockbench Generic Model
 * projects. Built to `dist/ai_sprite_asset_bench.js` (the file basename must equal PLUGIN_ID).
 * The test-only M0001 lifecycle fixture is a separate bundle.
 *
 * Reusable operations live in ./operations; this file registers the plugin, publishes the
 * operation registry on `globalThis.AiSpriteAssetBench` for as long as the plugin is loaded and
 * adds one minimal editor action. It never closes or edits projects on unload.
 */

import {
  clearOwnership,
  describe,
  open,
  ownedKeys,
  type RealizeRequest,
  type RealizeResult,
  realize,
  release,
  save,
  setPose,
} from "./operations";

export const PLUGIN_ID = "ai_sprite_asset_bench";
export const ACTION_ID = "ai_sprite_asset_bench_realize";

export interface ProductApi {
  readonly version: string;
  realize: typeof realize;
  setPose: typeof setPose;
  save: typeof save;
  open: typeof open;
  release: typeof release;
  describe: typeof describe;
  ownedKeys: typeof ownedKeys;
  /** Form-level entry the editor dialog uses: one source text, one target. */
  realizeFromForm(form: FormInput): Promise<RealizeResult>;
}

export interface FormInput {
  readonly files: Readonly<Record<string, string>>;
  readonly entry: string;
  readonly kind: "asset" | "composition";
  readonly target: string;
  readonly pose?: string;
  readonly staticInspection?: boolean;
  readonly replace?: boolean;
}

interface Registration {
  loads: number;
  unloads: number;
  activeActions: number;
}
type Globals = typeof globalThis & {
  AiSpriteAssetBench?: ProductApi;
  __aiSpriteAssetBenchState?: Registration;
};
const host = globalThis as Globals;
host.__aiSpriteAssetBenchState ??= { loads: 0, unloads: 0, activeActions: 0 };
const state = host.__aiSpriteAssetBenchState;

function toRequest(f: FormInput): RealizeRequest {
  return {
    snapshot: f.files,
    entries: [f.entry],
    target: {
      kind: f.kind,
      id: f.target,
      ...(f.pose ? { pose: f.pose } : {}),
    },
    options: { staticInspection: f.staticInspection ?? false },
    replace: f.replace ?? false,
  };
}

function report(result: RealizeResult): void {
  if (result.ok) {
    const c = result.summary.counts;
    Blockbench.showQuickMessage(
      `Realized ${result.summary.key}: ${c.cubes} cuboids, ${c.groups} groups, ${c.collections} collections` +
        (result.warnings.length
          ? ` (${result.warnings.length} warning(s))`
          : ""),
      3000,
    );
  } else {
    Blockbench.showMessageBox({
      title: `Realization failed (${result.failure.phase})`,
      message: `${result.failure.code}\n\n${result.failure.message}`,
      icon: "error",
    });
  }
}

const api: ProductApi = {
  version: "0.1.0",
  realize,
  setPose,
  save,
  open,
  release,
  describe,
  ownedKeys,
  async realizeFromForm(form) {
    const r = await realize(toRequest(form));
    report(r);
    return r;
  },
};

let action: Action | undefined;

/** Pick the workspace's .voxel files, then ask for the entry document and target. */
function startDialog(): void {
  Blockbench.import(
    {
      resource_id: "voxel_workspace",
      extensions: ["voxel"],
      type: "Voxel DSL source",
      multiple: true,
      readtype: "text",
    },
    (files: unknown) => {
      const picked = files as {
        name: string;
        path?: string;
        content: unknown;
      }[];
      if (picked.length === 0) return;
      // Keys are paths relative to the shared folder, so explicit relative imports resolve.
      const paths = picked.map((f) => (f.path ?? f.name).replace(/\\/g, "/"));
      const dirs = paths.map((p) => p.slice(0, p.lastIndexOf("/") + 1));
      let common = dirs[0] ?? "";
      for (const d of dirs)
        while (common && !d.startsWith(common))
          common = common.slice(
            0,
            common.lastIndexOf("/", common.length - 2) + 1,
          );
      const snapshot: Record<string, string> = {};
      picked.forEach((f, i) => {
        snapshot[(paths[i] as string).slice(common.length)] = String(f.content);
      });
      const docs = Object.keys(snapshot);
      const dialog = new Dialog({
        id: `${ACTION_ID}_dialog`,
        title: "Realize voxel DSL target",
        form: {
          entry: {
            label: "Entry document",
            type: "select",
            options: Object.fromEntries(docs.map((d) => [d, d])),
            value: docs[0],
          },
          kind: {
            label: "Target kind",
            type: "select",
            options: { asset: "asset", composition: "composition" },
            value: "asset",
          },
          target: {
            label: "Target name or qualified id",
            type: "text",
            value: "",
          },
          pose: {
            label: "Named pose (asset only, optional)",
            type: "text",
            value: "",
          },
          staticInspection: {
            label:
              "Static inspection (rest/instance pose only; no motion evaluation)",
            type: "checkbox",
            value: false,
          },
          replace: {
            label: "Replace the project this target already generated",
            type: "checkbox",
            value: false,
          },
        },
        async onConfirm(form: Record<string, unknown>) {
          report(
            await realize(
              toRequest({
                files: snapshot,
                entry: String(form.entry),
                kind: form.kind as "asset" | "composition",
                target: String(form.target),
                pose: String(form.pose ?? ""),
                staticInspection: Boolean(form.staticInspection),
                replace: Boolean(form.replace),
              }),
            ),
          );
        },
      } as never);
      dialog.show();
    },
  );
}

BBPlugin.register(PLUGIN_ID, {
  title: "AI Sprite Asset Bench",
  author: "ai-sprite-asset-bench",
  description:
    "Realizes voxel DSL assets and compositions as native Blockbench Generic Model projects.",
  icon: "view_in_ar",
  version: "0.1.0",
  variant: "desktop",
  onload() {
    state.loads += 1;
    host.AiSpriteAssetBench = api;
    action = new Action(ACTION_ID, {
      name: "Realize voxel DSL target...",
      description:
        "Compile a voxel DSL workspace and realize an asset or composition as a Generic Model project",
      icon: "view_in_ar",
      click: startDialog,
    });
    state.activeActions += 1;
    MenuBar.addAction(action, "file");
  },
  onunload() {
    state.unloads += 1;
    if (action) {
      action.delete();
      action = undefined;
      state.activeActions -= 1;
    }
    clearOwnership();
    if (host.AiSpriteAssetBench === api) host.AiSpriteAssetBench = undefined;
  },
});
