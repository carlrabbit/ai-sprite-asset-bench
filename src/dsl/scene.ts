// Compositions: instances, placements, pose/clip references, alignment, follow/plant constraints
// and their statically decidable conflicts. Nothing here solves motion.

import type { Ctx } from "./context";
import type { DiagnosticExtras, Span } from "./diagnostics";
import type { Vec3 } from "./math";
import type {
  ResolvedAnimation,
  ResolvedAppearance,
  ResolvedAsset,
  ResolvedComposition,
  ResolvedConstraint,
  ResolvedContract,
  ResolvedInstance,
  ResolvedRig,
} from "./model";
import { resolveAnimation, resolvePose } from "./motion";
import { resolveAsset } from "./rigs";
import type { Vec3Lit } from "./syntax";
import { type Found, suggest } from "./workspace";

const vec = (v: Vec3Lit): Vec3 => [v[0].value, v[1].value, v[2].value];

interface InstInfo {
  readonly name: string;
  readonly contract: ResolvedContract;
  /** The instance's concrete rig, used for anchor rest offsets. */
  readonly rig: ResolvedRig | undefined;
  readonly span: Span;
}

export function resolveComposition(
  ctx: Ctx,
  found: Found<"composition">,
): ResolvedComposition | undefined {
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

    // An instance whose own asset failed is declared but unusable: references to it are not "unknown".
    const noInstance = (
      name: string,
      what: string,
      span: Span,
      extras: DiagnosticExtras,
      known: Iterable<string>,
    ): void => {
      if (seenName.has(name)) ok = false;
      else {
        fail(
          "composition.unknown-instance",
          `${what}: unknown instance '${name}'${suggest(name, known)}`,
          span,
          extras,
        );
      }
    };

    let explicit: number | null = null;
    if (node.durations.length > 1) {
      fail(
        "decl.duplicate-field",
        "a composition has at most one 'duration'",
        (node.durations[1] as { span: Span }).span,
      );
    }
    const d0 = node.durations[0];
    if (d0) {
      if (d0.value.value < 0)
        fail(
          "composition.duration",
          `composition duration must be nonnegative (found ${d0.value.value})`,
          d0.value.span,
        );
      else explicit = d0.value.value;
    }

    // pass 1: instance names and their assets (forward references between instances are legal)
    const info = new Map<string, InstInfo>();
    const assets = new Map<string, ResolvedAsset>();
    const seenName = new Map<string, Span>();
    for (const inst of node.instances) {
      const prior = seenName.get(inst.name.name);
      if (prior) {
        fail(
          "composition.duplicate-instance",
          `instance '${inst.name.name}' is declared twice`,
          inst.name.span,
          {
            member: inst.name.name,
            related: [{ message: "first instance", span: prior }],
          },
        );
        continue;
      }
      seenName.set(inst.name.name, inst.name.span);
      const af = ctx.lookup(
        found.doc,
        inst.asset,
        "asset",
        `instance '${inst.name.name}' asset`,
        { ...decl, member: inst.name.name },
      );
      const asset = af ? resolveAsset(ctx, af) : undefined;
      if (!asset) {
        ok = false;
        continue;
      }
      const contract = ctx.peek<ResolvedContract>(asset.contract);
      if (!contract) {
        ok = false;
        continue;
      }
      info.set(inst.name.name, {
        name: inst.name.name,
        contract,
        rig: ctx.peek<ResolvedRig>(asset.rig),
        span: inst.name.span,
      });
      assets.set(inst.name.name, asset);
    }

    // pass 2: per-instance content
    const instances: ResolvedInstance[] = [];
    const alignEdges = new Map<string, { to: string; span: Span }>();
    for (const inst of node.instances) {
      const me = info.get(inst.name.name);
      const asset = assets.get(inst.name.name);
      if (!me || !asset || seenName.get(inst.name.name) !== inst.name.span)
        continue;
      const m = { ...decl, member: inst.name.name };
      let pose: string | null = null;
      let clip: ResolvedInstance["clip"] = null;
      let align: ResolvedInstance["align"] = null;
      let position: Vec3 = [0, 0, 0];
      let rotation: Vec3 = [0, 0, 0];
      let placed: Span | null = null;
      const counts = { pose: 0, play: 0, align: 0, position: 0, rotation: 0 };
      for (const it of inst.items) {
        const key = it.kind === "transform" ? it.transform.kind : it.kind;
        counts[key] += 1;
        if (counts[key] > 1) {
          fail(
            "composition.duplicate-field",
            `instance '${inst.name.name}' has more than one '${key}' line`,
            it.kind === "transform" ? it.transform.span : it.span,
            { member: inst.name.name },
          );
          continue;
        }
        if (it.kind === "transform") {
          if (it.transform.kind === "position")
            position = vec(it.transform.value);
          else rotation = vec(it.transform.value);
          placed = placed ?? it.transform.span;
        } else if (it.kind === "pose") {
          const pf = ctx.lookup(
            found.doc,
            it.ref,
            "pose",
            `instance '${inst.name.name}' pose`,
            m,
          );
          const p = pf ? resolvePose(ctx, pf) : undefined;
          if (!p) {
            ok = false;
          } else if (p.contract !== asset.contract) {
            fail(
              "motion.contract-mismatch",
              `pose '${p.name}' is for contract '${p.contract}' but instance '${inst.name.name}' uses rig contract '${asset.contract}'`,
              it.ref.span,
              { ...m, expected: asset.contract, actual: p.contract },
            );
          } else pose = p.id;
        } else if (it.kind === "play") {
          const af = ctx.lookup(
            found.doc,
            it.clip,
            "animation",
            `instance '${inst.name.name}' 'play'`,
            m,
          );
          const a = af ? resolveAnimation(ctx, af) : undefined;
          if (it.start.value < 0)
            fail(
              "composition.clip-start",
              `clip start time must be >= 0 (found ${it.start.value})`,
              it.start.span,
              m,
            );
          else if (!a) ok = false;
          else if (a.contract !== asset.contract) {
            fail(
              "motion.contract-mismatch",
              `animation '${a.name}' is for contract '${a.contract}' but instance '${inst.name.name}' uses rig contract '${asset.contract}'`,
              it.clip.span,
              { ...m, expected: asset.contract, actual: a.contract },
            );
          } else
            clip = {
              animation: a.id,
              start: it.start.value,
              end: it.start.value + a.duration,
            };
        } else if (it.kind === "align") {
          const target = info.get(it.target.instance.name);
          if (!me.contract.anchors.some((a) => a.name === it.anchor.name)) {
            fail(
              "composition.unknown-anchor",
              `align: '${it.anchor.name}' is not an anchor of this instance's rig contract '${me.contract.name}'${suggest(
                it.anchor.name,
                me.contract.anchors.map((a) => a.name),
              )}`,
              it.anchor.span,
              {
                ...m,
                expected: me.contract.anchors.map((a) => a.name).join(", "),
              },
            );
          } else if (!target) {
            noInstance(
              it.target.instance.name,
              "align",
              it.target.instance.span,
              m,
              info.keys(),
            );
          } else if (
            !target.contract.anchors.some(
              (a) => a.name === it.target.member.name,
            )
          ) {
            fail(
              "composition.unknown-anchor",
              `align: instance '${target.name}' has no anchor '${it.target.member.name}'${suggest(
                it.target.member.name,
                target.contract.anchors.map((a) => a.name),
              )}`,
              it.target.member.span,
              {
                ...m,
                expected: target.contract.anchors.map((a) => a.name).join(", "),
              },
            );
          } else {
            align = {
              anchor: it.anchor.name,
              targetInstance: target.name,
              targetAnchor: it.target.member.name,
            };
            alignEdges.set(inst.name.name, { to: target.name, span: it.span });
          }
        }
      }
      if (counts.align > 0 && placed) {
        fail(
          "composition.conflicting-placement",
          `instance '${inst.name.name}' has both 'align' and an explicit position/rotation; alignment determines the placement`,
          placed,
          {
            ...m,
            related: [
              {
                message: "align line",
                span: inst.items.find((i) => i.kind === "align")?.span ?? null,
              },
            ],
          },
        );
      }
      const app = ctx.peek<ResolvedAppearance>(asset.appearance);
      instances.push({
        name: inst.name.name,
        asset: asset.id,
        appearance: asset.appearance,
        rig: asset.rig,
        contract: asset.contract,
        position,
        rotation,
        pose,
        clip,
        align,
        partitions: app?.partitions ?? [],
        span: inst.name.span,
      });
    }

    // align dependencies must be acyclic (instance level)
    const reportedAlign = new Set<string>();
    for (const start of alignEdges.keys()) {
      const path: string[] = [];
      let cur: string | undefined = start;
      while (cur !== undefined) {
        const at = path.indexOf(cur);
        if (at >= 0) {
          const cyc = path.slice(at);
          const key = [...cyc].sort().join(",");
          if (!reportedAlign.has(key)) {
            reportedAlign.add(key);
            fail(
              "composition.align-cycle",
              `align dependencies form a cycle: ${[...cyc, cyc[0]].join(" -> ")}`,
              alignEdges.get(cyc[0] as string)?.span ?? node.name.span,
              { member: cyc[0] },
            );
          }
          break;
        }
        path.push(cur);
        cur = alignEdges.get(cur)?.to;
      }
    }

    // constraints
    const constraints: ResolvedConstraint[] = [];
    for (const c of node.constraints) {
      const inst = info.get(c.chain.instance.name);
      if (!inst) {
        noInstance(
          c.chain.instance.name,
          c.kind,
          c.chain.instance.span,
          decl,
          info.keys(),
        );
        continue;
      }
      let good = true;
      if (!inst.contract.chains.some((x) => x.name === c.chain.member.name)) {
        fail(
          "composition.unknown-chain",
          `${c.kind}: '${c.chain.member.name}' is not an IK chain of instance '${inst.name}' (contract '${inst.contract.name}')${suggest(
            c.chain.member.name,
            inst.contract.chains.map((x) => x.name),
          )}`,
          c.chain.member.span,
          {
            ...decl,
            member: c.chain.member.name,
            expected: inst.contract.chains.map((x) => x.name).join(", "),
          },
        );
        good = false;
      }
      if (c.start.value < 0 || c.end.value < 0) {
        fail(
          "composition.constraint-time",
          `${c.kind} times must be nonnegative (found ${c.start.value}..${c.end.value})`,
          c.start.value < 0 ? c.start.span : c.end.span,
          decl,
        );
        good = false;
      } else if (c.start.value > c.end.value) {
        fail(
          "composition.constraint-time",
          `${c.kind} interval ${c.start.value}..${c.end.value} is reversed (start must not exceed end)`,
          c.start.span,
          { ...decl, expected: "start <= end" },
        );
        good = false;
      }
      if (c.kind === "follow") {
        const ti = info.get(c.target.instance.name);
        if (!ti) {
          noInstance(
            c.target.instance.name,
            "follow",
            c.target.instance.span,
            decl,
            info.keys(),
          );
          good = false;
        } else if (
          !ti.contract.anchors.some((a) => a.name === c.target.member.name)
        ) {
          fail(
            "composition.unknown-anchor",
            `follow: instance '${ti.name}' has no anchor '${c.target.member.name}'${suggest(
              c.target.member.name,
              ti.contract.anchors.map((a) => a.name),
            )}`,
            c.target.member.span,
            {
              ...decl,
              expected: ti.contract.anchors.map((a) => a.name).join(", "),
            },
          );
          good = false;
        }
        if (good) {
          constraints.push({
            kind: "follow",
            instance: inst.name,
            chain: c.chain.member.name,
            targetInstance: c.target.instance.name,
            targetAnchor: c.target.member.name,
            start: c.start.value,
            end: c.end.value,
            span: c.span,
          });
        }
      } else if (good) {
        constraints.push({
          kind: "plant",
          instance: inst.name,
          chain: c.chain.member.name,
          start: c.start.value,
          end: c.end.value,
          span: c.span,
        });
      }
    }

    // overlapping constraints on one chain (closed intervals: touching endpoints overlap)
    for (let i = 0; i < constraints.length; i++) {
      for (let j = 0; j < i; j++) {
        const a = constraints[j] as ResolvedConstraint;
        const b = constraints[i] as ResolvedConstraint;
        if (
          a.instance === b.instance &&
          a.chain === b.chain &&
          a.start <= b.end &&
          b.start <= a.end
        ) {
          fail(
            "composition.constraint-conflict",
            `${b.kind} on ${b.instance}.${b.chain} during ${b.start}..${b.end} overlaps ${a.kind} ${a.start}..${a.end} on the same chain (intervals are inclusive); one chain cannot have competing constraints`,
            b.span,
            {
              member: `${b.instance}.${b.chain}`,
              related: [{ message: `competing ${a.kind}`, span: a.span }],
            },
          );
        }
      }
    }

    // cyclic follow dependencies between chains, at any instant
    const follows = constraints.filter(
      (c): c is Extract<ResolvedConstraint, { kind: "follow" }> =>
        c.kind === "follow",
    );
    const subtree = (contract: ResolvedContract, root: string): Set<string> => {
      const s = new Set([root]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const b of contract.bones)
          if (b.parent !== null && s.has(b.parent) && !s.has(b.name)) {
            s.add(b.name);
            changed = true;
          }
      }
      return s;
    };
    const reportedFollow = new Set<string>();
    for (const t of new Set(follows.map((f) => f.start))) {
      const active = follows.filter((f) => f.start <= t && t <= f.end);
      const edges = (f: (typeof active)[number]): (typeof active)[number][] => {
        const ti = info.get(f.targetInstance);
        const anchor = ti?.contract.anchors.find(
          (a) => a.name === f.targetAnchor,
        );
        if (!ti || !anchor) return [];
        return active.filter((d) => {
          if (d.instance !== f.targetInstance) return false;
          const ch = ti.contract.chains.find((x) => x.name === d.chain);
          if (!ch || !subtree(ti.contract, ch.root).has(anchor.bone))
            return false;
          // Position dependence, not mere subtree membership: a chain rotates about its root
          // joint, so an anchor sitting exactly on that pivot (root bone, zero local offset)
          // is not moved by the chain. Anything else in the subtree is, and an anchor whose
          // rest offset is unknown is conservatively treated as dependent.
          const rest = ti.rig?.anchors.find((a) => a.name === anchor.name);
          const onPivot =
            anchor.bone === ch.root &&
            rest !== undefined &&
            rest.position.every((c) => c === 0);
          return !onPivot;
        });
      };
      const state = new Map<(typeof active)[number], 1 | 2>();
      const stack: (typeof active)[number][] = [];
      const visit = (f: (typeof active)[number]): void => {
        state.set(f, 1);
        stack.push(f);
        for (const d of edges(f)) {
          const s = state.get(d);
          if (s === 1) {
            const cyc = stack.slice(stack.indexOf(d));
            const key = cyc
              .map((x) => `${x.instance}.${x.chain}`)
              .sort()
              .join(",");
            if (!reportedFollow.has(key)) {
              reportedFollow.add(key);
              fail(
                "composition.follow-cycle",
                `follow constraints form a dependency cycle at time ${t}: ${[...cyc, d].map((x) => `${x.instance}.${x.chain}`).join(" -> ")} (a chain end cannot depend on its own result)`,
                d.span,
                {
                  member: `${d.instance}.${d.chain}`,
                  related: cyc
                    .filter((x) => x !== d)
                    .map((x) => ({
                      message: `part of the cycle: ${x.instance}.${x.chain}`,
                      span: x.span,
                    })),
                },
              );
            }
          } else if (s === undefined) visit(d);
        }
        stack.pop();
        state.set(f, 2);
      };
      for (const f of active) if (!state.has(f)) visit(f);
    }

    if (!ok) return undefined;
    // inferred duration: latest clip end or constraint end; zero when static
    let inferred = 0;
    for (const i of instances)
      if (i.clip) inferred = Math.max(inferred, i.clip.end);
    for (const c of constraints) inferred = Math.max(inferred, c.end);
    return {
      kind: "composition",
      id: found.id,
      name: node.name.name,
      document: found.doc,
      span: node.name.span,
      duration: explicit ?? inferred,
      durationInferred: explicit === null,
      instances,
      constraints,
    };
  });
}

export type { ResolvedAnimation };
