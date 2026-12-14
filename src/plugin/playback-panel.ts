// The editor face of interactive playback: a small panel (play/pause, seek, time and status) and
// menu actions. All behavior lives in ./playback and ./operations; this only presents it.

import { motionInfo, ownedKeys, setTime } from "./operations";
import {
  onPlaybackChange,
  type PlaybackStatus,
  pause,
  play,
  status,
} from "./playback";

export const PANEL_ID = "ai_sprite_asset_bench_playback";
export const PLAY_ACTION_ID = "ai_sprite_asset_bench_play";
export const PAUSE_ACTION_ID = "ai_sprite_asset_bench_pause";

/** The animated generated project to act on: the playing one, else the selected, else the only one. */
export function targetKey(): string | null {
  const s = status();
  if (s.key && motionInfo(s.key)) return s.key;
  const selected = Project?.uuid;
  const animated = ownedKeys().filter((k) => motionInfo(k) !== undefined);
  const match = animated.find((k) => motionInfo(k)?.uuid === selected);
  return match ?? animated[0] ?? null;
}

export function playSelected(): void {
  const key = targetKey();
  if (key) void play(key);
  else
    Blockbench.showQuickMessage(
      "No animated generated project is open (realize an asset with an animation, or a composition).",
      3000,
    );
}

interface Created {
  panel: Panel;
  dispose(): void;
}

/** Create the panel; `dispose` removes it and its subscription. */
export function createPlaybackPanel(): Created {
  const view = { status: status() as PlaybackStatus, time: 0 };
  const panel = new Panel(PANEL_ID, {
    id: PANEL_ID,
    name: "Sprite bench playback",
    icon: "play_circle",
    growable: true,
    default_side: "right",
    component: {
      name: PANEL_ID,
      data: () => ({ view }),
      methods: {
        toggle() {
          const s = status();
          if (s.state === "playing") pause();
          else playSelected();
        },
        async seek(event: Event) {
          const key = targetKey();
          if (!key) return;
          const t = Number((event.target as HTMLInputElement).value);
          await setTime({ key, time: t });
          notifyChange();
        },
      },
      template: `
        <div style="padding:8px">
          <div>
            <button @click="toggle()">{{ view.status.state === 'playing' ? 'Pause' : 'Play' }}</button>
            <span> {{ view.status.key || 'no animated project' }}</span>
          </div>
          <input type="range" min="0" :max="view.status.duration || 1" step="0.001"
                 :value="view.time" @input="seek($event)" style="width:100%">
          <div>time {{ view.time.toFixed(3) }} / {{ view.status.duration === null ? '-' : view.status.duration }} s
            · {{ view.status.state }}{{ view.status.reason ? ' (' + view.status.reason + ')' : '' }}</div>
        </div>`,
    },
  } as never);
  const refresh = (): void => {
    view.status = status();
    view.time = view.status.time ?? 0;
  };
  const off = onPlaybackChange(refresh);
  const notifyChange = refresh;
  refresh();
  return {
    panel,
    dispose() {
      off();
      panel.delete();
    },
  };
}
