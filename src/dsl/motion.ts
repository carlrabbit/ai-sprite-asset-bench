// Poses and animations: typed, statically validated motion definitions (no solving).

import type { Ctx } from "./context";
import type { DiagnosticExtras, Span } from "./diagnostics";
import type { Vec3 } from "./math";
import type {
  ResolvedAnimation,
  ResolvedEvent,
  ResolvedPose,
  ResolvedTrack,
} from "./model";
import { resolveContract } from "./rigs";
import type { Vec3Lit } from "./syntax";
import { type Found, suggest } from "./workspace";

const vec = (v: Vec3Lit): Vec3 => [v[0].value, v[1].value, v[2].value];

export function resolvePose(
  ctx: Ctx,
  found: Found<"pose">,
): ResolvedPose | undefined {
  return ctx.cached(found.id, () => {
    const node = found.node;
    const decl = { declaration: found.id };
    let ok = true;
    const fail = (
      code: string,
      message: string,
      span: Span,
      extras: DiagnosticExtras = {},
    ): void => {
      ctx.error(code, message, span, { ...decl, ...extras });
      ok = false;
    };
    const cf = ctx.lookup(
      found.doc,
      node.contract,
      "rig_contract",
      "pose 'contract'",
      decl,
    );
    const contract = cf ? resolveContract(ctx, cf) : undefined;
    if (!contract) return undefined;
    const bones = new Set(contract.bones.map((b) => b.name));
    const chains = new Set(contract.chains.map((c) => c.name));
    const seen = new Map<string, Span>();
    const rotations: { bone: string; value: Vec3 }[] = [];
    const translations: { bone: string; value: Vec3 }[] = [];
    const targets: {
      chain: string;
      space: "local" | "asset" | "composition";
      position: Vec3;
    }[] = [];
    for (const it of node.items) {
      const name = it.kind === "target" ? it.chain.name : it.bone.name;
      const nameSpan = it.kind === "target" ? it.chain.span : it.bone.span;
      const pool = it.kind === "target" ? chains : bones;
      if (!pool.has(name)) {
        fail(
          "motion.unknown-target",
          `pose '${node.name.name}' ${it.kind}s unknown ${it.kind === "target" ? "IK chain" : "bone"} '${name}' of contract '${contract.name}'${suggest(name, pool)}`,
          nameSpan,
          { member: name, expected: [...pool].join(", ") },
        );
        continue;
      }
      const key = `${it.kind}:${name}`;
      const prior = seen.get(key);
      if (prior) {
        fail(
          "motion.duplicate-channel",
          `pose sets '${it.kind} ${name}' more than once (one value per property/target)`,
          it.span,
          {
            member: name,
            related: [{ message: "first setting", span: prior }],
          },
        );
        continue;
      }
      seen.set(key, it.span);
      if (it.kind === "target")
        targets.push({
          chain: name,
          space: it.space,
          position: vec(it.position),
        });
      else if (it.kind === "rotate")
        rotations.push({ bone: name, value: vec(it.value) });
      else translations.push({ bone: name, value: vec(it.value) });
    }
    if (!ok) return undefined;
    return {
      kind: "pose",
      id: found.id,
      name: node.name.name,
      document: found.doc,
      span: node.name.span,
      contract: contract.id,
      rotations,
      translations,
      targets,
    };
  });
}

export function resolveAnimation(
  ctx: Ctx,
  found: Found<"animation">,
): ResolvedAnimation | undefined {
  return ctx.cached(found.id, () => {
    const node = found.node;
    const decl = { declaration: found.id };
    let ok = true;
    const fail = (
      code: string,
      message: string,
      span: Span,
      extras: DiagnosticExtras = {},
    ): void => {
      ctx.error(code, message, span, { ...decl, ...extras });
      ok = false;
    };
    const cf = ctx.lookup(
      found.doc,
      node.contract,
      "rig_contract",
      "animation 'contract'",
      decl,
    );
    const contract = cf ? resolveContract(ctx, cf) : undefined;
    if (!contract) return undefined;
    const D = node.duration.value;
    if (!(D > 0))
      fail(
        "motion.duration",
        `animation duration must be positive (found ${D})`,
        node.duration.span,
        { expected: "> 0", actual: String(D) },
      );
    const bones = new Set(contract.bones.map((b) => b.name));
    const chains = new Set(contract.chains.map((c) => c.name));

    let basePose: string | null = null;
    const poseItems = node.items.filter((i) => i.kind === "pose");
    if (poseItems.length > 1)
      fail(
        "decl.duplicate-field",
        "an animation has at most one base 'pose'",
        (poseItems[1] as { span: Span }).span,
      );
    const pi = poseItems[0];
    if (pi && pi.kind === "pose") {
      const pf = ctx.lookup(
        found.doc,
        pi.ref,
        "pose",
        "animation base 'pose'",
        decl,
      );
      const pose = pf ? resolvePose(ctx, pf) : undefined;
      if (pose) {
        if (pose.contract !== contract.id) {
          fail(
            "motion.contract-mismatch",
            `base pose '${pi.ref.name}' is for contract '${pose.contract}', but this animation uses '${contract.id}'`,
            pi.ref.span,
            { expected: contract.id, actual: pose.contract },
          );
        } else basePose = pose.id;
      } else ok = false;
    }

    const tracks: ResolvedTrack[] = [];
    const events: ResolvedEvent[] = [];
    const seen = new Map<string, Span>();
    for (const it of node.items) {
      if (it.kind === "event") {
        if (it.time.value < 0 || it.time.value > D) {
          fail(
            "motion.event-time",
            `event '${it.name.name}' at ${it.time.value} is outside the clip [0, ${D}]`,
            it.time.span,
            {
              member: it.name.name,
              expected: `0..${D}`,
              actual: String(it.time.value),
            },
          );
          continue;
        }
        events.push({
          time: it.time.value,
          name: it.name.name,
          payload: it.payload,
        });
      } else if (it.kind === "track") {
        const t = it.track;
        const pool = t.kind === "target" ? chains : bones;
        const name = t.target.name;
        if (!pool.has(name)) {
          fail(
            "motion.unknown-target",
            `${t.kind} track names unknown ${t.kind === "target" ? "IK chain" : "bone"} '${name}' of contract '${contract.name}'${suggest(name, pool)}`,
            t.target.span,
            { member: name, expected: [...pool].join(", ") },
          );
          continue;
        }
        const key = `${t.kind}:${name}`;
        const prior = seen.get(key);
        if (prior) {
          fail(
            "motion.duplicate-track",
            `more than one '${t.kind} ${name}' track (one track per property/target)`,
            t.span,
            {
              member: name,
              related: [{ message: "first track", span: prior }],
            },
          );
          continue;
        }
        seen.set(key, t.span);
        let good = true;
        let prev = Number.NEGATIVE_INFINITY;
        for (const k of t.keys) {
          const time = k.time.value;
          if (time < 0 || time > D) {
            fail(
              "motion.key-range",
              `key time ${time} is outside the clip [0, ${D}]`,
              k.time.span,
              { member: name, expected: `0..${D}`, actual: String(time) },
            );
            good = false;
          } else if (time <= prev) {
            fail(
              "motion.key-order",
              `key times must be strictly increasing (${time} follows ${prev})`,
              k.time.span,
              { member: name, expected: `> ${prev}`, actual: String(time) },
            );
            good = false;
          }
          prev = Math.max(prev, time);
        }
        if (!good) continue;
        tracks.push({
          property: t.kind,
          target: name,
          space: t.space,
          interpolation: t.interpolation ?? "linear",
          keys: t.keys.map((k) => ({
            time: k.time.value,
            value: vec(k.value),
          })),
          span: t.span,
        });
      }
    }
    if (!ok) return undefined;
    // stable sort by time keeps declaration order for simultaneous events
    const ordered = events
      .map((e, i) => ({ e, i }))
      .sort((a, b) => a.e.time - b.e.time || a.i - b.i)
      .map((x) => x.e);
    const root = contract.root;
    return {
      kind: "animation",
      id: found.id,
      name: node.name.name,
      document: found.doc,
      span: node.name.span,
      contract: contract.id,
      duration: D,
      loop: node.loop.value,
      basePose,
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
