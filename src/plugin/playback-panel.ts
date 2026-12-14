// The editor face of interactive playback: a small panel (play/pause, seek, time and status) and
// menu actions. All behavior lives in ./playback and ./operations; this only presents it.
//
// The controls always act on the generated animated project that is *currently selected* in the
// editor. They never start another project implicitly: on an unrelated or static tab they are
// disabled. The displayed state is re-read from the editor on every relevant change (selection,
// operation outcome, playback tick), and the subscriptions are removed on unload.

import {
  onOperationsChange,
  type SelectedMotion,
  selectedMotion,
  setTime,
} from "./operations";
import { onPlaybackChange, pause, play, status } from "./playback";

export const PANEL_ID = "ai_sprite_asset_bench_playback";
export const PLAY_ACTION_ID = "ai_sprite_asset_bench_play";
export const PAUSE_ACTION_ID = "ai_sprite_asset_bench_pause";

/** The selected generated animated project's key, or null. Never falls back to another project. */
export const targetKey = (): string | null => selectedMotion()?.key ?? null;

/** Play (or, when it is already playing, pause) the selected project; reports why it could not. */
export async function toggleSelected(): Promise<string | null> {
  const sel = selectedMotion();
  if (!sel) return "No animated generated project is selected.";
  const s = status();
  if (s.state === "playing" && s.key === sel.key) {
    pause(sel.key);
    return null;
  }
  const after = await play(sel.key);
  return after.state === "playing" ? null : (after.reason ?? "Could not play.");
}

export function playSelected(): void {
  void toggleSelected().then((problem) => {
    if (problem) Blockbench.showQuickMessage(problem, 3000);
  });
}

export interface PanelView {
  hasTarget: boolean;
  key: string;
  playing: boolean;
  time: number;
  duration: number;
  valid: boolean;
  label: string;
  message: string;
}

/** Pure projection of editor state onto what the panel shows. */
export function viewOf(
  sel: SelectedMotion | null,
  playingKey: string | null,
  reason: string | null,
): PanelView {
  if (!sel)
    return {
      hasTarget: false,
      key: "",
      playing: false,
      time: 0,
      duration: 0,
      valid: true,
      label: "no animated generated project selected",
      message: "",
    };
  const playing = playingKey === sel.key;
  return {
    hasTarget: true,
    key: sel.key,
    playing,
    time: sel.time ?? 0,
    duration: sel.duration,
    valid: sel.valid,
    label: playing ? "playing" : sel.valid ? "stopped" : "state unreliable",
    message: !sel.valid ? (sel.invalid ?? "") : playing ? "" : (reason ?? ""),
  };
}

interface Created {
  panel: Panel;
  dispose(): void;
}

type Listenable = {
  on(event: string, cb: () => void): void;
  removeListener?(event: string, cb: () => void): void;
  off?(event: string, cb: () => void): void;
};
const SELECTION_EVENTS = [
  "select_project",
  "unselect_project",
  "close_project",
  "new_project",
];

/** Create the panel; `dispose` removes it and every subscription it made. */
export function createPlaybackPanel(): Created {
  const view: { v: PanelView } = { v: viewOf(null, null, null) };
  let feedback = "";
  const refresh = (): void => {
    const s = status();
    view.v = viewOf(
      selectedMotion(),
      s.state === "playing" ? s.key : null,
      s.reason,
    );
    if (feedback) view.v.message = feedback;
  };
  const panel = new Panel(PANEL_ID, {
    id: PANEL_ID,
    name: "Sprite bench playback",
    icon: "play_circle",
    growable: true,
    default_side: "right",
    component: {
      name: PANEL_ID,
      data: () => view,
      methods: {
        async toggle() {
          feedback = (await toggleSelected()) ?? "";
          refresh();
        },
        async seek(event: Event) {
          const key = targetKey();
          if (!key) return;
          const r = await setTime({
            key,
            time: Number((event.target as HTMLInputElement).value),
          });
          feedback = r.ok ? "" : `${r.failure.code}: ${r.failure.message}`;
          refresh();
        },
      },
      template: `
        <div class="sprite-bench-playback" style="padding:8px">
          <div>
            <button class="sb-toggle" :disabled="!v.hasTarget" @click="toggle()">{{ v.playing ? 'Pause' : 'Play' }}</button>
            <span class="sb-key"> {{ v.hasTarget ? v.key : 'none' }}</span>
          </div>
          <input class="sb-seek" type="range" min="0" :max="v.duration || 1" step="0.001"
                 :disabled="!v.hasTarget" :value="v.time" @input="seek($event)" style="width:100%">
          <div class="sb-time">time {{ v.time.toFixed(3) }} / {{ v.hasTarget ? v.duration : '-' }} s</div>
          <div class="sb-state">{{ v.label }}</div>
          <div class="sb-message">{{ v.message }}</div>
        </div>`,
    },
  } as never);
  const offPlayback = onPlaybackChange(refresh);
  const offOps = onOperationsChange(refresh);
  const host = Blockbench as unknown as Listenable;
  for (const e of SELECTION_EVENTS) host.on(e, refresh);
  refresh();
  return {
    panel,
    dispose() {
      offPlayback();
      offOps();
      for (const e of SELECTION_EVENTS)
        (host.removeListener ?? host.off)?.call(host, e, refresh);
      panel.delete();
    },
  };
}
