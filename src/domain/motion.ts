// Poses and animations: typed, statically validated motion definitions (no solving).

import { type Ctx, splitId, suggest } from "./context";
import type { InputOf } from "./declarations";
import type { DiagnosticExtras } from "./diagnostics";
import { branchProblem } from "./math";
import type {
  ResolvedAnimation,
  ResolvedContract,
  ResolvedEvent,
  ResolvedPose,
  ResolvedSync,
  ResolvedTrack,
} from "./model";
import { resolveContract } from "./rigs";

type Fail = (code: string, message: string, extras?: DiagnosticExtras) => void;

/** A source anchor of an oriented target must exist and ride on the chain's end bone. */
export function checkTerminalAnchor(
  contract: ResolvedContract,
  chain: string,
  anchor: string,
  fail: Fail,
): void {
  const c = contract.chains.find((x) => x.name === chain);
  const a = contract.anchors.find((x) => x.name === anchor);
  if (!a)
    fail(
      "motion.unknown-anchor",
      `contract '${contract.name}' has no anchor '${anchor}'${suggest(
        anchor,
        contract.anchors.map((x) => x.name),
      )}`,
      { member: anchor },
    );
  else if (c && a.bone !== c.end)
    fail(
      "motion.anchor-not-terminal",
      `anchor '${anchor}' is on bone '${a.bone}', but chain '${chain}' ends on '${c.end}'; a source anchor must be rigidly attached to the chain's end bone`,
      { member: anchor, expected: c.end, actual: a.bone },
    );
}

export function resolvePose(
  ctx: Ctx,
  node: InputOf<"pose">,
): ResolvedPose | undefined {
  return ctx.cached(node.id, () => {
    const { document, name } = splitId(node.id);
    let ok = true;
    const fail = (
      code: string,
      message: string,
      extras: DiagnosticExtras = {},
    ): void => {
      ctx.error(code, message, { declaration: node.id, ...extras });
      ok = false;
    };
    const cf = ctx.lookup(node.contract, "rig_contract", "pose 'contract'", {
      declaration: node.id,
    });
    const contract = cf ? resolveContract(ctx, cf) : undefined;
    if (!contract) return undefined;
    const bones = new Set(contract.bones.map((b) => b.name));
    const chains = new Set(contract.chains.map((c) => c.name));
    const seen = new Set<string>();
    const check = (kind: "rotate" | "translate" | "target", id: string) => {
      const pool = kind === "target" ? chains : bones;
      if (!pool.has(id)) {
        fail(
          "motion.unknown-target",
          `pose '${name}' ${kind}s unknown ${kind === "target" ? "IK chain" : "bone"} '${id}' of contract '${contract.name}'${suggest(id, pool)}`,
          { member: id, expected: [...pool].join(", ") },
        );
        return false;
      }
      if (seen.has(`${kind}:${id}`)) {
        fail(
          "motion.duplicate-channel",
          `pose sets '${kind} ${id}' more than once (one value per property/target)`,
          { member: id },
        );
        return false;
      }
      seen.add(`${kind}:${id}`);
      return true;
    };
    const rotations = (node.rotations ?? []).filter((r) =>
      check("rotate", r.bone),
    );
    const translations = (node.translations ?? []).filter((r) =>
      check("translate", r.bone),
    );
    const targets = (node.targets ?? []).filter((t) =>
      check("target", t.chain),
    );
    for (const t of targets)
      if (t.anchor !== undefined) {
        if (t.orientation === undefined)
          fail(
            "motion.target-channels",
            `target of chain '${t.chain}' names source anchor '${t.anchor}' without an orientation; position-only targets aim the end pivot`,
            { member: t.chain },
          );
        else checkTerminalAnchor(contract, t.chain, t.anchor, fail);
      }
    if (!ok) return undefined;
    return {
      kind: "pose",
      id: node.id,
      name,
      document,
      contract: contract.id,
      rotations,
      translations,
      targets,
    };
  });
}

export function resolveAnimation(
  ctx: Ctx,
  node: InputOf<"animation">,
): ResolvedAnimation | undefined {
  return ctx.cached(node.id, () => {
    const { document, name } = splitId(node.id);
    let ok = true;
    const fail = (
      code: string,
      message: string,
      extras: DiagnosticExtras = {},
    ): void => {
      ctx.error(code, message, { declaration: node.id, ...extras });
      ok = false;
    };
    const cf = ctx.lookup(
      node.contract,
      "rig_contract",
      "animation 'contract'",
      { declaration: node.id },
    );
    const contract = cf ? resolveContract(ctx, cf) : undefined;
    if (!contract) return undefined;
    const D = node.duration;
    if (!(D > 0))
      fail(
        "motion.duration",
        `animation duration must be positive (found ${D})`,
        { expected: "> 0", actual: String(D) },
      );
    const bones = new Set(contract.bones.map((b) => b.name));
    const chains = new Set(contract.chains.map((c) => c.name));

    let basePose: string | null = null;
    if (node.basePose !== undefined) {
      const pf = ctx.lookup(node.basePose, "pose", "animation base 'pose'", {
        declaration: node.id,
      });
      const pose = pf ? resolvePose(ctx, pf) : undefined;
      if (!pose) ok = false;
      else if (pose.contract !== contract.id)
        fail(
          "motion.contract-mismatch",
          `base pose '${pose.name}' is for contract '${pose.contract}', but this animation uses '${contract.id}'`,
          { expected: contract.id, actual: pose.contract },
        );
      else basePose = pose.id;
    }

    const events: ResolvedEvent[] = [];
    for (const e of node.events ?? []) {
      if (e.time < 0 || e.time > D)
        fail(
          "motion.event-time",
          `event '${e.name}' at ${e.time} is outside the clip [0, ${D}]`,
          { member: e.name, expected: `0..${D}`, actual: String(e.time) },
        );
      else
        events.push({ time: e.time, name: e.name, payload: e.payload ?? null });
    }
    const tracks: ResolvedTrack[] = [];
    const seen = new Set<string>();
    for (const t of node.tracks ?? []) {
      const pool = t.property === "target" ? chains : bones;
      if (!pool.has(t.target)) {
        fail(
          "motion.unknown-target",
          `${t.property} track names unknown ${t.property === "target" ? "IK chain" : "bone"} '${t.target}' of contract '${contract.name}'${suggest(t.target, pool)}`,
          { member: t.target, expected: [...pool].join(", ") },
        );
        continue;
      }
      if ((t.property === "target") !== (t.space !== undefined)) {
        fail(
          "motion.target-space",
          "a target track names its space; rotate and translate tracks have none",
          { member: t.target },
        );
        continue;
      }
      const oriented = t.keys.filter((k) => k.orientation !== undefined).length;
      if (t.property !== "target" && (oriented > 0 || t.anchor !== undefined)) {
        fail(
          "motion.target-channels",
          `'${t.property} ${t.target}' track has an orientation channel or source anchor; only target tracks take them`,
          { member: t.target },
        );
        continue;
      }
      if (oriented > 0 && oriented !== t.keys.length) {
        fail(
          "motion.target-channels",
          `target track '${t.target}' gives an orientation on ${oriented} of ${t.keys.length} keys; a target is atomic, so give every key one or none`,
          { member: t.target },
        );
        continue;
      }
      if (t.anchor !== undefined) {
        if (oriented === 0) {
          fail(
            "motion.target-channels",
            `target track '${t.target}' names source anchor '${t.anchor}' without orientation keys; position-only targets aim the end pivot`,
            { member: t.target },
          );
          continue;
        }
        checkTerminalAnchor(contract, t.target, t.anchor, fail);
      }
      if (t.fraction !== undefined) {
        const bad =
          t.property !== "rotate"
            ? "only rotate tracks can take a fraction"
            : !(t.fraction >= 0 && t.fraction <= 1)
              ? `a fraction must lie in [0, 1] (found ${t.fraction})`
              : branchProblem(t.keys, t.interpolation ?? "linear");
        if (bad) {
          fail("motion.fraction", `'${t.property} ${t.target}' track: ${bad}`, {
            member: t.target,
          });
          continue;
        }
      }
      const key = `${t.property}:${t.target}`;
      if (seen.has(key)) {
        fail(
          "motion.duplicate-track",
          `more than one '${t.property} ${t.target}' track (one track per property/target)`,
          { member: t.target },
        );
        continue;
      }
      seen.add(key);
      let good = true;
      let prev = Number.NEGATIVE_INFINITY;
      for (const k of t.keys) {
        if (k.time < 0 || k.time > D) {
          fail(
            "motion.key-range",
            `key time ${k.time} is outside the clip [0, ${D}]`,
            { member: t.target, expected: `0..${D}`, actual: String(k.time) },
          );
          good = false;
        } else if (k.time <= prev) {
          fail(
            "motion.key-order",
            `key times must be strictly increasing (${k.time} follows ${prev})`,
            {
              member: t.target,
              expected: `> ${prev}`,
              actual: String(k.time),
            },
          );
          good = false;
        } else prev = k.time;
      }
      if (!good) continue;
      tracks.push({
        property: t.property,
        target: t.target,
        space: t.space ?? null,
        interpolation: t.interpolation ?? "linear",
        ...(t.anchor !== undefined ? { anchor: t.anchor } : {}),
        ...(t.fraction !== undefined ? { fraction: t.fraction } : {}),
        keys: t.keys,
      });
    }
    const sync: ResolvedSync[] = [];
    for (const m of node.sync ?? []) {
      const set = m.set;
      const bad = (message: string) =>
        fail("motion.sync", `synchronization of '${name}': ${message}`, {
          member: set,
        });
      if (set.trim() === "" || m.role.trim() === "")
        bad("set and role must be nonempty strings");
      else if ((m.startSeconds ?? 0) < 0)
        bad(`startSeconds must not be negative (found ${m.startSeconds})`);
      else if (sync.some((s) => s.set === set))
        bad(`set '${set}' is listed twice; a motion has one role per set`);
      else
        sync.push({
          set,
          role: m.role,
          startSeconds: m.startSeconds ?? 0,
          position: m.position ?? [0, 0, 0],
          rotationDegrees: m.rotationDegrees ?? [0, 0, 0],
        });
    }
    sync.sort((a, b) => (a.set < b.set ? -1 : a.set > b.set ? 1 : 0));
    if (!ok) return undefined;
    // stable sort by time keeps declaration order for simultaneous events
    const ordered = events
      .map((e, i) => ({ e, i }))
      .sort((a, b) => a.e.time - b.e.time || a.i - b.i)
      .map((x) => x.e);
    const root = contract.root;
    return {
      kind: "animation",
      id: node.id,
      name,
      document,
      contract: contract.id,
      duration: D,
      loop: node.loop,
      basePose,
      ...(sync.length > 0 ? { sync } : {}),
      tracks,
      events: ordered,
      rootMotion: {
        bone: root,
        translate: tracks.some(
          (t) => t.property === "translate" && t.target === root,
        ),
        rotate: tracks.some(
          (t) => t.property === "rotate" && t.target === root,
        ),
      },
    };
  });
}
