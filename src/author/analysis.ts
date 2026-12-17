// Pure checks over evaluated motion samples (the `samples` of `evaluate` with `inspect.joints`, or
// any equally shaped data). Positions are meters in the sample's scene space; rotations are unit
// quaternions (x, y, z, w). Nothing here evaluates motion: it only measures what was evaluated.

export type Point = readonly [number, number, number] | readonly number[];

export interface FrameData {
  readonly position: Point;
  readonly rotation: readonly number[];
}
export interface InstanceData {
  readonly name: string;
  readonly root: FrameData;
  readonly anchors: readonly (FrameData & { readonly name: string })[];
  readonly joints?: readonly (FrameData & { readonly name: string })[];
}
export interface SampleData {
  readonly time: number;
  readonly instances: readonly InstanceData[];
  readonly ik: readonly {
    readonly instance: string;
    readonly chain: string;
    readonly error: number;
    readonly status: string;
  }[];
}

const at = (v: readonly number[], i: number): number => v[i] as number;

export const offsetOf = (a: Point, b: Point): [number, number, number] => [
  at(a, 0) - at(b, 0),
  at(a, 1) - at(b, 1),
  at(a, 2) - at(b, 2),
];
export const distanceBetween = (a: Point, b: Point): number =>
  Math.hypot(...offsetOf(a, b));

function instanceIn(sample: SampleData, instance: string): InstanceData {
  const found = sample.instances.find((i) => i.name === instance);
  if (!found)
    throw new Error(
      `the sample at ${sample.time} has no instance '${instance}' (${sample.instances.map((i) => i.name).join(", ")})`,
    );
  return found;
}
const named = (
  list: readonly (FrameData & { readonly name: string })[],
  what: string,
  name: string,
): FrameData => {
  const found = list.find((x) => x.name === name);
  if (!found)
    throw new Error(
      `no ${what} '${name}' in the sample (${list.map((x) => x.name).join(", ") || "none; was it requested?"})`,
    );
  return found;
};

export const jointIn = (
  sample: SampleData,
  instance: string,
  joint: string,
): FrameData =>
  named(instanceIn(sample, instance).joints ?? [], "joint", joint);
export const anchorIn = (
  sample: SampleData,
  instance: string,
  anchor: string,
): FrameData => named(instanceIn(sample, instance).anchors, "anchor", anchor);

/** Direction in scene space of a frame's local unit axis. */
export function axisOf(
  frame: FrameData,
  axis: "x" | "y" | "z",
): [number, number, number] {
  const [x, y, z, w] = [0, 1, 2, 3].map((i) => at(frame.rotation, i)) as [
    number,
    number,
    number,
    number,
  ];
  if (axis === "x")
    return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)];
  if (axis === "y")
    return [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)];
  return [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
}

/** Largest distance of any point from the first: how much something meant to stay put moves. */
export const drift = (points: readonly Point[]): number =>
  points.reduce(
    (m, p) => Math.max(m, distanceBetween(p, points[0] as Point)),
    0,
  );

/** Largest change of each joint-to-joint distance over the samples (rigid segments give ~0). */
export function segmentDrift(
  samples: readonly SampleData[],
  instance: string,
  segments: readonly (readonly [string, string])[],
): number {
  let worst = 0;
  for (const [a, b] of segments) {
    const lengths = samples.map((s) =>
      distanceBetween(
        jointIn(s, instance, a).position,
        jointIn(s, instance, b).position,
      ),
    );
    for (const l of lengths)
      worst = Math.max(worst, Math.abs(l - (lengths[0] as number)));
  }
  return worst;
}

/** Largest position and orientation difference between the joints of two samples. */
export function poseGap(
  a: SampleData,
  b: SampleData,
  instance: string,
): { position: number; rotation: number } {
  const first = instanceIn(a, instance).joints ?? [];
  let position = 0;
  let rotation = 0;
  for (const j of first) {
    const other = jointIn(b, instance, (j as { name: string }).name);
    position = Math.max(position, distanceBetween(j.position, other.position));
    const dot = Math.abs(
      [0, 1, 2, 3].reduce(
        (s, i) => s + at(j.rotation, i) * at(other.rotation, i),
        0,
      ),
    );
    rotation = Math.max(rotation, 2 * Math.acos(Math.min(1, dot)));
  }
  return { position, rotation };
}

/**
 * Contact stability of a locomoting limb: with the actor's nominal forward velocity added back,
 * a planted point should not move. Returns its largest deviation from the first stance sample.
 */
export const stanceSlip = (
  track: readonly { readonly time: number; readonly position: Point }[],
  speed: number,
  forward: 0 | 2 = 2,
): number =>
  drift(
    track.map(({ time, position }) => {
      const p = [...position];
      p[forward] = at(p, forward) + speed * time;
      return p;
    }),
  );

/** Largest IK residual over all samples, optionally of one instance or chain. */
export const worstResidual = (
  samples: readonly SampleData[],
  match: { instance?: string; chain?: string } = {},
): number =>
  samples
    .flatMap((s) => s.ik)
    .filter(
      (o) =>
        (!match.instance || o.instance === match.instance) &&
        (!match.chain || o.chain === match.chain),
    )
    .reduce((m, o) => Math.max(m, o.error), 0);
