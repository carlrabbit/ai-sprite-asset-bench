/**
 * Product plugin: realizes DSL assets and compositions as native Blockbench Generic Model
 * projects. Built to `dist/ai_sprite_asset_bench.js` (the file basename must equal PLUGIN_ID).
 * The test-only M0001 lifecycle fixture is a separate bundle.
 *
 * Reusable operations live in ./operations; this file registers the plugin, publishes the
 * operation registry on `globalThis.AiSpriteAssetBench` for as long as the plugin is loaded and
 * adds one minimal editor action. It never closes or edits projects on unload.
 */

import { DEFAULT_PORT } from "../bridge/protocol";
import { PRODUCT_COMMIT, PRODUCT_VERSION } from "../bridge/version";
import {
  Bridge,
  type BridgeOptions,
  type BridgeStartError,
  type BridgeStatus,
} from "./bridge";
import { currentOwnedKeys, makeHandlers } from "./bridge-handlers";
import {
  clearOwnership,
  describe,
  detailInfo,
  detailLiveCount,
  evaluate,
  listProjects,
  open,
  ownedKeys,
  preview,
  produce,
  type RealizeRequest,
  type RealizeResult,
  realize,
  release,
  save,
  setBudgetsForTest,
  setPose,
  setTime,
  validate,
} from "./operations";
import {
  evaluateParticles,
  previewParticles,
  produceParticles,
} from "./particles";
import * as playback from "./playback";
import {
  createPlaybackPanel,
  PAUSE_ACTION_ID,
  PLAY_ACTION_ID,
  playSelected,
} from "./playback-panel";
import { disposePreviewRenderer, previewRendererActive } from "./preview";
import { requestOutputAccess } from "./production";

export const PLUGIN_ID = "ai_sprite_asset_bench";
export const PLUGIN_VERSION = PRODUCT_VERSION;
export const ACTION_ID = "ai_sprite_asset_bench_realize";
export const BRIDGE_START_ACTION_ID = "ai_sprite_asset_bench_bridge_start";
export const BRIDGE_STOP_ACTION_ID = "ai_sprite_asset_bench_bridge_stop";
export const OUTPUT_ACCESS_ACTION_ID = "ai_sprite_asset_bench_output_access";
const CONFIG_KEY = "ai_sprite_asset_bench.bridge";

export interface BridgeConfig {
  readonly port: number;
  readonly token: string;
  readonly autostart: boolean;
}

export interface ProductApi {
  readonly version: string;
  readonly commit: string;
  realize: typeof realize;
  setPose: typeof setPose;
  save: typeof save;
  open: typeof open;
  release: typeof release;
  describe: typeof describe;
  ownedKeys: typeof ownedKeys;
  validate: typeof validate;
  listProjects: typeof listProjects;
  preview: typeof preview;
  /** Engine-independent sprite package production of a realized target (direct filesystem output). */
  produce: typeof produce;
  evaluateParticles: typeof evaluateParticles;
  previewParticles: typeof previewParticles;
  produceParticles: typeof produceParticles;
  /** Check (or, interactively, request) the plugin's permission to write packages under a folder. */
  allowProductionOutput(
    folder: string,
    interactive?: boolean,
  ): { granted: boolean; folder: string; reason?: string };
  /** Exact-time observational evaluation of an animated project. */
  evaluate: typeof evaluate;
  /** Put an animated project at an exact time (the editor playhead). */
  setTime: typeof setTime;
  /** Interactive play/pause of an animated project (one playback at a time). */
  playback: {
    play: typeof playback.play;
    pause: typeof playback.pause;
    status: typeof playback.status;
    /** Test seam: stale-tick identity checks (not product behavior). */
    testSeam: typeof playback.testSeam;
  };
  /** Test seam: appearance-detail counters of an owned project. */
  detailInfo: typeof detailInfo;
  /** Test seam: number of owners currently holding prepared appearance detail. */
  detailLiveCount: typeof detailLiveCount;
  /** Whether the private preview renderer currently exists (released on unload). */
  previewRendererActive: typeof previewRendererActive;
  /** Test seam: narrow the response/raw-image budgets (null restores them); not product behavior. */
  setBudgetsForTest: typeof setBudgetsForTest;
  /** Form-level entry the editor dialog uses: one declaration bundle, one target. */
  realizeFromForm(form: FormInput): Promise<RealizeResult>;
  /** The dialog the editor action shows once a bundle was picked. */
  showDialog(bundle: unknown): void;
  /** Optional local MCP bridge (nothing listens until started). */
  readonly bridge: {
    start(options: BridgeOptions): Promise<{ port: number }>;
    stop(): Promise<void>;
    status(): BridgeStatus;
    readConfig(): BridgeConfig | null;
    writeConfig(config: BridgeConfig): void;
  };
}

export interface FormInput {
  readonly bundle: unknown;
  readonly kind: "asset" | "composition";
  readonly target: string;
  readonly pose?: string;
  readonly animation?: string;
  readonly time?: number;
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
    bundle: f.bundle,
    target: {
      kind: f.kind,
      id: f.target,
      ...(f.pose ? { pose: f.pose } : {}),
      ...(f.animation ? { animation: f.animation } : {}),
      ...(f.time !== undefined ? { time: f.time } : {}),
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

function readConfig(): BridgeConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<BridgeConfig>;
    if (typeof v.port !== "number" || typeof v.token !== "string") return null;
    return { port: v.port, token: v.token, autostart: v.autostart === true };
  } catch {
    return null;
  }
}
function writeConfig(config: BridgeConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const bridge = new Bridge(
  {
    pluginId: PLUGIN_ID,
    pluginVersion: PLUGIN_VERSION,
    pluginCommit: PRODUCT_COMMIT,
    hostName: "Blockbench",
    hostVersion: () => Blockbench.version,
  },
  makeHandlers(() => ({
    plugin: { id: PLUGIN_ID, version: PLUGIN_VERSION, commit: PRODUCT_COMMIT },
    host: { name: "Blockbench", version: Blockbench.version },
    bridge: bridge.status(),
    projects: { open: ModelProject.all.length, owned: currentOwnedKeys() },
  })),
);

const api: ProductApi = {
  version: PLUGIN_VERSION,
  commit: PRODUCT_COMMIT,
  bridge: {
    start: (options) => bridge.start(options),
    stop: () => bridge.stop(),
    status: () => bridge.status(),
    readConfig,
    writeConfig,
  },
  realize,
  setPose,
  save,
  open,
  release,
  describe,
  ownedKeys,
  validate,
  listProjects,
  preview,
  produce,
  evaluateParticles,
  previewParticles,
  produceParticles,
  allowProductionOutput: (folder, interactive = false) =>
    requestOutputAccess(folder, interactive),
  evaluate,
  setTime,
  playback: {
    play: playback.play,
    pause: playback.pause,
    status: playback.status,
    testSeam: playback.testSeam,
  },
  previewRendererActive,
  detailInfo,
  detailLiveCount,
  setBudgetsForTest,
  showDialog: showRealizeDialog,
  async realizeFromForm(form) {
    const r = await realize(toRequest(form));
    report(r);
    return r;
  },
};

let action: Action | undefined;
let startAction: Action | undefined;
let stopAction: Action | undefined;
let playAction: Action | undefined;
let pauseAction: Action | undefined;
let outputAction: Action | undefined;
let playbackPanel: { dispose(): void } | undefined;

/** Explicit user action: allow the plugin to write sprite packages under one parent folder. */
function showOutputAccessDialog(): void {
  const dialog = new Dialog({
    id: `${OUTPUT_ACCESS_ACTION_ID}_dialog`,
    title: "Allow sprite production output folder",
    form: {
      info: {
        type: "info",
        text: "Sprite production writes each package as a NEW sub-folder (PNG files and a manifest) and never replaces or deletes existing files. Enter the parent folder you will choose as outputDir's parent; Blockbench then asks for the permission. Choose 'Always allow for this plugin' to keep it.",
      },
      folder: {
        label: "Parent folder (absolute path)",
        type: "text",
        value: "",
      },
    },
    onConfirm(form: Record<string, unknown>) {
      const folder = String(form.folder ?? "").trim();
      if (!folder) return;
      const r = requestOutputAccess(folder, true);
      Blockbench.showQuickMessage(
        r.granted
          ? `Sprite packages may be written under ${r.folder}`
          : `No permission for ${r.folder}: ${r.reason ?? "denied"}`,
        4000,
      );
    },
  } as never);
  dialog.show();
}

/** Explicit user action: configure and start the local bridge (asks for the net permission if needed). */
function showBridgeDialog(): void {
  const saved = readConfig();
  const dialog = new Dialog({
    id: `${BRIDGE_START_ACTION_ID}_dialog`,
    title: "Start local MCP bridge",
    form: {
      info: {
        type: "info",
        text: "Listens on 127.0.0.1 (loopback only) so a local coding agent's MCP server can use this editor. Copy the port and token into the agent's MCP configuration (see the documentation).",
      },
      port: {
        label: "Port",
        type: "number",
        value: saved?.port ?? DEFAULT_PORT,
        min: 1,
        max: 65535,
      },
      token: {
        label: "Token (shared secret)",
        type: "text",
        value: saved?.token ?? randomToken(),
      },
      autostart: {
        label:
          "Start automatically when the editor starts (needs the permission to be granted already)",
        type: "checkbox",
        value: saved?.autostart ?? false,
      },
    },
    async onConfirm(form: Record<string, unknown>) {
      const config: BridgeConfig = {
        port: Number(form.port),
        token: String(form.token),
        autostart: Boolean(form.autostart),
      };
      writeConfig(config);
      try {
        const { port } = await bridge.start({
          port: config.port,
          token: config.token,
          interactive: true,
        });
        Blockbench.showQuickMessage(
          `MCP bridge listening on 127.0.0.1:${port}`,
          3000,
        );
      } catch (e) {
        const err = e as BridgeStartError;
        Blockbench.showMessageBox({
          title: "MCP bridge not started",
          message: `${err.code ?? "bridge.error"}\n\n${err.message}`,
          icon: "error",
        });
      }
    },
  } as never);
  dialog.show();
}

/** Ask for the target of an already loaded declaration bundle. */
function showRealizeDialog(bundle: unknown): void {
  const dialog = new Dialog({
    id: `${ACTION_ID}_dialog`,
    title: "Realize asset target",
    form: {
      kind: {
        label: "Target kind",
        type: "select",
        options: { asset: "asset", composition: "composition" },
        value: "asset",
      },
      target: { label: "Target name or qualified id", type: "text", value: "" },
      pose: {
        label: "Named pose (asset only, optional)",
        type: "text",
        value: "",
      },
      animation: {
        label: "Animation (asset only, optional; evaluated at the time below)",
        type: "text",
        value: "",
      },
      time: {
        label: "Time in seconds (animation / composition motion)",
        type: "number",
        value: 0,
        min: 0,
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
            bundle,
            kind: form.kind as "asset" | "composition",
            target: String(form.target),
            pose: String(form.pose ?? ""),
            animation: String(form.animation ?? ""),
            time: Number(form.time ?? 0),
            staticInspection: Boolean(form.staticInspection),
            replace: Boolean(form.replace),
          }),
        ),
      );
    },
  } as never);
  dialog.show();
}

/**
 * Pick a declaration bundle (`bun run asset -- resolve ... --bundle-out file.json`) with the
 * native file picker, then show the dialog. The editor reads data only, never source modules.
 */
function startDialog(): void {
  Blockbench.import(
    {
      resource_id: "asset_bundle",
      extensions: ["json"],
      type: "Asset declaration bundle",
      readtype: "text",
    },
    (files: unknown) => {
      const picked = (files as { content: unknown }[])[0];
      if (!picked) return;
      let bundle: unknown;
      try {
        bundle = JSON.parse(String(picked.content));
      } catch (e) {
        Blockbench.showMessageBox({
          title: "Not a declaration bundle",
          message: (e as Error).message,
          icon: "error",
        });
        return;
      }
      showRealizeDialog(bundle);
    },
  );
}

BBPlugin.register(PLUGIN_ID, {
  title: "AI Sprite Asset Bench",
  author: "ai-sprite-asset-bench",
  description:
    "Realizes authored assets and compositions as native Blockbench Generic Model projects.",
  icon: "view_in_ar",
  version: "0.1.0",
  variant: "desktop",
  onload() {
    state.loads += 1;
    host.AiSpriteAssetBench = api;
    action = new Action(ACTION_ID, {
      name: "Realize asset bundle...",
      description:
        "Realize an asset or composition of a declaration bundle as a Generic Model project",
      icon: "view_in_ar",
      click: startDialog,
    });
    state.activeActions += 1;
    MenuBar.addAction(action, "file");
    startAction = new Action(BRIDGE_START_ACTION_ID, {
      name: "Start local MCP bridge...",
      description: "Listen on 127.0.0.1 for a local coding agent's MCP server",
      icon: "cable",
      click: showBridgeDialog,
    });
    stopAction = new Action(BRIDGE_STOP_ACTION_ID, {
      name: "Stop local MCP bridge",
      description: "Close the local bridge listener and its connections",
      icon: "cancel_presentation",
      click: () => {
        void bridge.stop();
      },
    });
    MenuBar.addAction(startAction, "file");
    MenuBar.addAction(stopAction, "file");
    outputAction = new Action(OUTPUT_ACCESS_ACTION_ID, {
      name: "Allow sprite production output folder...",
      description:
        "Grant the plugin permission to write sprite packages as new sub-folders of a chosen parent folder",
      icon: "folder_open",
      click: showOutputAccessDialog,
    });
    MenuBar.addAction(outputAction, "file");
    playAction = new Action(PLAY_ACTION_ID, {
      name: "Play generated animation",
      description:
        "Play the animated generated project (one playback at a time)",
      icon: "play_arrow",
      click: playSelected,
    });
    pauseAction = new Action(PAUSE_ACTION_ID, {
      name: "Pause generated animation",
      description: "Pause playback; the evaluated time stays",
      icon: "pause",
      click: () => {
        playback.pause();
      },
    });
    MenuBar.addAction(playAction, "file");
    MenuBar.addAction(pauseAction, "file");
    playbackPanel = createPlaybackPanel();
    // Autostart only when the permission is already granted: no prompt without an explicit action.
    const config = readConfig();
    if (config?.autostart)
      bridge
        .start({ port: config.port, token: config.token, interactive: false })
        .catch((e: BridgeStartError) =>
          console.warn(
            `MCP bridge autostart skipped: ${e.code ?? ""} ${e.message}`,
          ),
        );
  },
  onunload() {
    state.unloads += 1;
    if (action) {
      action.delete();
      action = undefined;
      state.activeActions -= 1;
    }
    void bridge.stop();
    playback.stopAll("the plugin was unloaded");
    playbackPanel?.dispose();
    playbackPanel = undefined;
    for (const a of [
      startAction,
      stopAction,
      playAction,
      pauseAction,
      outputAction,
    ])
      a?.delete();
    outputAction = undefined;
    startAction = undefined;
    stopAction = undefined;
    playAction = undefined;
    pauseAction = undefined;
    clearOwnership();
    disposePreviewRenderer();
    if (host.AiSpriteAssetBench === api) host.AiSpriteAssetBench = undefined;
  },
});
