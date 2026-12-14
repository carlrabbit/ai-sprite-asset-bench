// Interactive playback of an animated generated project inside the editor.
//
// There is no timeline and no native animation: every tick evaluates an absolute time with the
// same evaluator the programmatic operations use (`seekNow`), from a monotonic elapsed-time clock
// (`performance.now`), so a busy editor simply skips intermediate times instead of drifting. At
// most one playback exists at a time. Each tick runs in the exclusive operation lane, is
// coalesced (one pending tick, no backlog) and is guarded by the playback generation and the
// actual owned project identity, so a tick that was queued before a pause, replacement, release or
// project close can never touch a newer state. Playback never selects another tab by itself
// after it started: when the user switches away from the playing project it pauses.

import { hostApi } from "./native";
import { motionInfo, playbackHooks, runExclusive, seekNow } from "./operations";
import { activate } from "./realizer";

export type PlaybackState = "idle" | "playing" | "paused" | "ended" | "stopped";

export interface PlaybackStatus {
  readonly state: PlaybackState;
  readonly key: string | null;
  /** Why the playback is not playing (pause/stop/end reason, or a failure message). */
  readonly reason: string | null;
  /** The evaluated time; null when there is no project or its native state is unreliable. */
  readonly time: number | null;
  /** False while the project's native state is unreliable (no time is reported then). */
  readonly valid: boolean;
  /** Why the state is unreliable, or null. */
  readonly invalid: string | null;
  readonly duration: number | null;
  readonly loop: boolean | null;
  /** Ticks that evaluated a time since this playback started (observable progression). */
  readonly ticks: number;
}

interface Active {
  readonly key: string;
  readonly uuid: string;
  readonly generation: number;
  /** Logical time (seconds) at the start instant. */
  readonly startTime: number;
  readonly startedAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  queued: boolean;
  ticks: number;
}

const TICK_MS = 16;
let generation = 0;
let active: Active | null = null;
let last: {
  state: PlaybackState;
  key: string | null;
  reason: string | null;
  ticks: number;
} = { state: "idle", key: null, reason: null, ticks: 0 };

const listeners = new Set<() => void>();
const notify = (): void => {
  for (const l of [...listeners]) {
    try {
      l();
    } catch {}
  }
};
/** Subscribe to state changes (the editor panel). Returns the unsubscribe function. */
export const onPlaybackChange = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** End the active playback (when it is for `key`, or any when null) without touching a project. */
function end(key: string | null, state: PlaybackState, reason: string): void {
  if (!active || (key !== null && active.key !== key)) return;
  const pb = active;
  if (pb.timer) clearTimeout(pb.timer);
  pb.timer = null;
  generation++;
  active = null;
  last = { state, key: pb.key, reason, ticks: pb.ticks };
  notify();
}

playbackHooks.playing = (key) => active !== null && active.key === key;
playbackHooks.stop = (key, reason) => end(key, "stopped", reason);

function schedule(pb: Active): void {
  if (active !== pb || pb.timer || pb.queued) return;
  pb.timer = setTimeout(() => {
    pb.timer = null;
    if (active !== pb || pb.queued) return;
    pb.queued = true; // coalesced: at most one tick waits in the lane
    void tick(pb);
  }, TICK_MS);
}

/** One guarded tick; also the target of the stale-tick test seam. */
async function tick(pb: Active): Promise<void> {
  await runExclusive(() => {
    pb.queued = false;
    // An obsolete tick (paused, replaced, released, closed, or from an older playback) does nothing.
    if (active !== pb || pb.generation !== generation) return;
    const info = motionInfo(pb.key);
    if (!info || info.uuid !== pb.uuid) {
      end(pb.key, "stopped", "the playing project is no longer open");
      return;
    }
    if (hostApi().getProject()?.uuid !== pb.uuid) {
      end(pb.key, "paused", "paused: another project was selected");
      return;
    }
    const elapsed = pb.startTime + (performance.now() - pb.startedAt) / 1000;
    const finished = !info.loop && elapsed >= info.duration;
    const r = seekNow(pb.key, finished ? info.duration : elapsed, {
      stopPlayback: false,
    });
    pb.ticks++;
    if (!r.ok) {
      end(pb.key, "stopped", `${r.failure.code}: ${r.failure.message}`);
      return;
    }
    if (finished) end(pb.key, "ended", "reached the end");
    else notify();
  });
  if (active === pb && pb.generation === generation) schedule(pb);
}

export interface PlayOptions {
  /** Start from this time instead of the project's current time. */
  readonly from?: number;
}

/**
 * Start playing an owned animated project from its current time (or `from`). A finished
 * non-looping playback restarts from 0. Replaces any other playback. Playing a project is an
 * explicit request, so it becomes the selected one; later tab switches pause it.
 */
export async function play(
  key: string,
  options: PlayOptions = {},
): Promise<PlaybackStatus> {
  await runExclusive(() => {
    const stop = (reason: string): void => {
      last = { state: "stopped", key, reason, ticks: 0 };
      notify();
    };
    const info = motionInfo(key);
    if (!info)
      return stop(`'${key}' is not an open animated generated project`);
    end(null, "stopped", "replaced by another playback");
    // An unreliable state is recovered by this seek; it starts from the recorded value.
    let from = options.from ?? info.recorded;
    if (options.from === undefined && !info.loop && from >= info.duration)
      from = 0;
    try {
      const project = hostApi().ModelProject.all.find(
        (p) => p.uuid === info.uuid,
      );
      if (!project) return stop("the project is no longer open");
      activate(project, `playing '${key}'`);
    } catch (e) {
      return stop(e instanceof Error ? e.message : String(e));
    }
    const seek = seekNow(key, from, { stopPlayback: false });
    if (!seek.ok) return stop(`${seek.failure.code}: ${seek.failure.message}`);
    generation++;
    active = {
      key,
      uuid: info.uuid,
      generation,
      startTime: from,
      startedAt: performance.now(),
      timer: null,
      queued: false,
      ticks: 0,
    };
    last = { state: "playing", key, reason: null, ticks: 0 };
    schedule(active);
    notify();
  });
  return status();
}

/** Pause the playback of `key` (or the active one), keeping the evaluated time. */
export function pause(key?: string): PlaybackStatus {
  end(key ?? null, "paused", "paused");
  return status();
}

/** Stop all playback and forget it (plugin unload). */
export function stopAll(reason = "stopped"): void {
  end(null, "stopped", reason);
}

export function status(): PlaybackStatus {
  const key = active?.key ?? last.key;
  const info = key ? motionInfo(key) : undefined;
  return {
    state: active ? "playing" : last.state,
    key,
    reason: active ? null : (info?.invalid ?? last.reason),
    time: info?.time ?? null,
    valid: info ? info.invalid === null : true,
    invalid: info?.invalid ?? null,
    duration: info?.duration ?? null,
    loop: info?.loop ?? null,
    ticks: active ? active.ticks : last.ticks,
  };
}

/**
 * Test seam (not product API): the identity of the running playback, and a way to run a tick for
 * an identity that is no longer current, to prove stale ticks cannot mutate anything.
 */
export const testSeam = {
  identity: (): { key: string; uuid: string; generation: number } | null =>
    active
      ? { key: active.key, uuid: active.uuid, generation: active.generation }
      : null,
  staleTick: async (id: {
    key: string;
    uuid: string;
    generation: number;
  }): Promise<void> => {
    await tick({
      key: id.key,
      uuid: id.uuid,
      generation: id.generation,
      startTime: 0,
      startedAt: performance.now() - 10_000,
      timer: null,
      queued: true,
      ticks: 0,
    });
  },
};
