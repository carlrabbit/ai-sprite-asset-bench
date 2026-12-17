// Pure dependency scheduling of IK chain solves at chain/bone granularity.
//
// A chain job *writes* the rotations of its chain bones except the end bone (the solver rotates
// each bone toward the next; an oriented job also writes the end bone's rotation) and *reads* the rotations that move what it starts from: the strict
// ancestors of the chain root (they carry the root pivot, the holder frame of a local target, and
// the whole chain), plus, for a follow, the rotations that move the followed anchor. A job must
// run after every job that writes something it reads. Independent chains - also on one instance -
// have no edge and are never ordered by declaration accident; ambiguous double writes and genuine
// dependency cycles are reported with qualified members instead of being resolved silently.

import type { PlanInstance, RealizationPlan, TargetSource } from "./plan";

export const boneKey = (instance: string, bone: string): string =>
  `${instance}\u0000${bone}`;

export interface ChainJob {
  /** `instance.chain`. */
  readonly id: string;
  readonly instance: string;
  readonly chain: string;
  readonly driver: TargetSource;
  /** Composition constraint index when the job is a follow/plant. */
  readonly constraint: number | null;
  readonly writes: readonly string[];
  readonly reads: readonly string[];
  /** Follow only: the followed anchor. */
  readonly follow: {
    readonly instance: string;
    readonly anchor: string;
  } | null;
}

function strictAncestors(inst: PlanInstance, bone: string): string[] {
  const byName = new Map(inst.bones.map((b) => [b.name, b]));
  const out: string[] = [];
  for (
    let p = byName.get(bone)?.parent ?? null;
    p;
    p = byName.get(p)?.parent ?? null
  )
    out.push(p);
  return out;
}

/** Rotations that move a point attached to `bone` with local offset `offset` (null: a frame). */
function anchorReads(
  inst: PlanInstance,
  bone: string,
  offset: readonly [number, number, number] | null,
): string[] {
  const own =
    offset !== null && offset[0] === 0 && offset[1] === 0 && offset[2] === 0;
  // An anchor on a bone's own pivot is not moved by that bone's rotation, only by its ancestors'.
  return [...(own ? [] : [bone]), ...strictAncestors(inst, bone)].map((b) =>
    boneKey(inst.name, b),
  );
}

/** Reads every chain of `instance` has regardless of what drives it: its root's strict ancestors. */
export function chainBaseReads(
  inst: PlanInstance,
  chain: string,
): string[] | undefined {
  const c = inst.chains.find((x) => x.name === chain);
  if (!c) return undefined;
  return strictAncestors(inst, c.bones[0] as string).map((b) =>
    boneKey(inst.name, b),
  );
}

/** One job per chain that has a driver (a pose/track target, a follow or a plant). */
export function chainJobs(plan: RealizationPlan): ChainJob[] {
  const jobs: ChainJob[] = [];
  for (const inst of plan.instances)
    for (const c of inst.chains) {
      if (c.driver === null) continue;
      const reads = new Set(chainBaseReads(inst, c.name));
      let follow: ChainJob["follow"] = null;
      if (c.constraint?.kind === "follow" && c.constraint.targetInstance) {
        const ti = plan.instances.find(
          (i) => i.name === c.constraint?.targetInstance,
        );
        const anchor = ti?.anchors.find(
          (a) => a.name === c.constraint?.targetAnchor,
        );
        if (ti && anchor) {
          // an oriented follow reads the anchor's rotation too: the bone itself always counts
          for (const r of anchorReads(
            ti,
            anchor.bone,
            c.oriented ? null : anchor.position,
          ))
            reads.add(r);
          follow = { instance: ti.name, anchor: anchor.name };
        }
      }
      jobs.push({
        id: `${inst.name}.${c.name}`,
        instance: inst.name,
        chain: c.name,
        driver: c.driver,
        constraint: c.constraint?.index ?? null,
        writes: (c.oriented ? c.bones : c.bones.slice(0, -1)).map((b) =>
          boneKey(inst.name, b),
        ),
        reads: [...reads],
        follow,
      });
    }
  return jobs;
}

export interface WriteConflict {
  readonly bone: string;
  readonly instance: string;
  readonly jobs: readonly string[];
}

/** Bones written by more than one job at once: the result would depend on declaration order. */
export function writeConflicts(jobs: readonly ChainJob[]): WriteConflict[] {
  const by = new Map<string, string[]>();
  for (const j of jobs)
    for (const w of j.writes) by.set(w, [...(by.get(w) ?? []), j.id]);
  const out: WriteConflict[] = [];
  for (const [key, ids] of by)
    if (ids.length > 1) {
      const [instance = "", bone = ""] = key.split("\u0000");
      out.push({ bone, instance, jobs: ids });
    }
  return out;
}

const depends = (later: ChainJob, earlier: ChainJob): boolean => {
  const w = new Set(earlier.writes);
  return later.reads.some((r) => w.has(r));
};

export type Order =
  | { readonly ok: true; readonly order: readonly ChainJob[] }
  | { readonly ok: false; readonly cycle: readonly ChainJob[] };

/**
 * Dependency order of the jobs (an edge writer -> reader), stable with respect to the given
 * order among independent jobs. A cycle (including a job that reads what it writes) is returned
 * as one concrete cycle.
 */
export function orderJobs(jobs: readonly ChainJob[]): Order {
  const n = jobs.length;
  const before: number[][] = jobs.map(() => []); // before[i]: indexes that must precede i
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      if (
        depends(jobs[i] as ChainJob, jobs[j] as ChainJob) &&
        (i !== j || (jobs[i] as ChainJob).writes.length > 0)
      )
        (before[i] as number[]).push(j);
    }
  for (let i = 0; i < n; i++)
    if ((before[i] as number[]).includes(i))
      return { ok: false, cycle: [jobs[i] as ChainJob] };
  const done = new Set<number>();
  const order: ChainJob[] = [];
  while (done.size < n) {
    const next = jobs.findIndex(
      (_, i) =>
        !done.has(i) && (before[i] as number[]).every((d) => done.has(d)),
    );
    if (next < 0) {
      // Every remaining job waits on another remaining one: extract a concrete cycle.
      const start = jobs.findIndex((_, i) => !done.has(i));
      const seen: number[] = [];
      let at = start;
      while (!seen.includes(at)) {
        seen.push(at);
        at = (before[at] as number[]).find((d) => !done.has(d)) as number;
      }
      return {
        ok: false,
        cycle: seen.slice(seen.indexOf(at)).map((i) => jobs[i] as ChainJob),
      };
    }
    done.add(next);
    order.push(jobs[next] as ChainJob);
  }
  return { ok: true, order };
}

/**
 * The jobs whose results can influence where the end of `instance.chain` is: the chain's own job
 * (when it has one) and, transitively, every job writing something these read. Used to evaluate
 * only what a plant's start-time capture needs.
 */
export function prerequisiteJobs(
  jobs: readonly ChainJob[],
  plan: RealizationPlan,
  instance: string,
  chain: string,
): Set<string> {
  const inst = plan.instances.find((i) => i.name === instance) as PlanInstance;
  const need = new Set<string>();
  // The chain end's position is read: every rotation of the end bone's strict ancestors matters,
  // whoever writes it (the chain's own bones included, since another job, or none, may drive them).
  const c = inst.chains.find((x) => x.name === chain);
  const end = c?.bones[c.bones.length - 1];
  const wanted = new Set<string>(
    end ? strictAncestors(inst, end).map((b) => boneKey(inst.name, b)) : [],
  );
  const own = jobs.find((j) => j.instance === instance && j.chain === chain);
  const queue: string[] = [...wanted];
  if (own) {
    need.add(own.id);
    queue.push(...own.reads);
  }
  while (queue.length > 0) {
    const r = queue.pop() as string;
    for (const j of jobs) {
      if (need.has(j.id) || !j.writes.includes(r)) continue;
      need.add(j.id);
      queue.push(...j.reads);
    }
  }
  return need;
}
