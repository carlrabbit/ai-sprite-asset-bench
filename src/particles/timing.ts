// Sample times of a particle effect interval, shared by preview, baked production and the command
// line so that they can never disagree. It is the APNG schedule of physical previews, plus the one
// case particles need that it refuses: an interval of zero length (an effect that emits nothing).

import {
  type AnimationTiming,
  animationFrameCount,
  animationTiming,
} from "../preview/apng";

/** A loop of no length has no frame: the only sample would be the omitted endpoint. */
function assertNotLooping(from: number, loop: boolean): void {
  if (loop)
    throw new Error(
      `animation interval [${from}, ${from}] has no length, so it cannot loop; give a later end or play it once`,
    );
}

const isPoint = (from: number, to: number): boolean =>
  from === to && Number.isFinite(from) && from >= 0;

/** Number of frames, without building them; throws for an interval or rate that cannot be timed. */
export function particleFrameCount(
  from: number,
  to: number,
  fps: number,
  loop: boolean,
): number {
  if (!isPoint(from, to)) return animationFrameCount(from, to, fps, loop);
  assertNotLooping(from, loop);
  // the rate is checked as for any interval
  animationFrameCount(0, 1, fps, loop);
  return 1;
}

/**
 * The frames of [from, to]. An interval of zero length is its terminal sample alone, held for one
 * frame interval as every terminal sample is.
 */
export function particleTiming(
  from: number,
  to: number,
  fps: number,
  loop: boolean,
): AnimationTiming {
  if (!isPoint(from, to)) return animationTiming(from, to, fps, loop);
  particleFrameCount(from, to, fps, loop);
  // one frame interval, to get the delay of a single frame at this rate
  const one = animationTiming(0, 1 / fps, fps, true);
  const [frame] = one.frames as [AnimationTiming["frames"][number]];
  return {
    ...one,
    from,
    to,
    loop,
    frames: [{ ...frame, time: from }],
  };
}
