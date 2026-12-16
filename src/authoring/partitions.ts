// Render partitions are local to the component that declares them. A child's explicit groups stay
// distinct (qualified by the child) unless its composer maps them; anything unassigned joins the
// composer's default group. Equal local names never merge on their own.

import { AuthoringError } from "./types";

export const DEFAULT_PARTITION = "main";

export interface PartitionUse {
  readonly partition?: string;
  readonly partitionMap?: Readonly<Record<string, string>>;
}
/** One child declaration of a component, in authored order. */
export interface Declaration extends PartitionUse {
  readonly key: string;
  /** The child's resolved component, or every configured candidate of a placement. */
  readonly nodes: readonly PartitionScope[];
  readonly placed: boolean;
}
export interface PartitionScope {
  /** Declared groups of this component. */
  readonly partitions: readonly {
    readonly name: string;
    readonly priority: number;
  }[];
  /** The component's own default group, when it names one. */
  readonly partition?: string;
  readonly declarations: readonly Declaration[];
}

/**
 * The child's groups that stay distinct under a declaration, as `[candidate, childGroup, id]`:
 * `childKey/group`, or `placementKey/candidate_N/group` for placed items (never per item).
 */
function preserved(d: Declaration): [number, string, string][] {
  const out: [number, string, string][] = [];
  if (d.partition !== undefined) return out;
  d.nodes.forEach((node, i) => {
    const prefix = d.placed ? `candidate_${i}/` : "";
    for (const id of exposedGroups(node))
      if (!(d.partitionMap && Object.hasOwn(d.partitionMap, prefix + id)))
        out.push([i, id, `${d.key}/${prefix}${id}`]);
  });
  return out;
}

/** Declared groups in local order: priority, then name. */
const declaredOrder = (node: PartitionScope) =>
  [...node.partitions].sort(
    (a, b) => a.priority - b.priority || (a.name < b.name ? -1 : 1),
  );

/**
 * Group ids a component exposes to its composer, in its own order (declared empty groups included):
 * declared, then its default, then preserved child groups. A component that structures its output
 * (declares groups or names its default) exposes that default, implicit `main` included; one that
 * does not passes its ordinary geometry to the composer's default.
 */
export function exposedGroups(node: PartitionScope): string[] {
  const out = new Set(declaredOrder(node).map((p) => p.name));
  if (node.partition !== undefined || node.partitions.length > 0)
    out.add(node.partition ?? DEFAULT_PARTITION);
  for (const d of node.declarations)
    for (const [, , id] of preserved(d)) out.add(id);
  return [...out];
}

/** Check one child's `partition`/`partitionMap` against the composer's groups and the child's. */
export function checkPartitionUse(
  parent: Pick<PartitionScope, "partitions" | "partition">,
  use: {
    readonly partition?: string;
    readonly partitionMap?: Readonly<Record<string, string>>;
  },
  childGroups: () => readonly string[],
  at: string,
): void {
  if (use.partition !== undefined && use.partitionMap !== undefined)
    throw new AuthoringError(
      "model.partition-use",
      "give partition or partitionMap, not both",
      at,
    );
  const targets = new Set([
    ...parent.partitions.map((p) => p.name),
    parent.partition ?? DEFAULT_PARTITION,
  ]);
  const target = (t: string): void => {
    if (!targets.has(t))
      throw new AuthoringError(
        "model.unknown-partition",
        `'${t}' is not a partition of the composing model (${[...targets].join(", ")}); declare it in 'partitions'`,
        at,
      );
  };
  if (use.partition !== undefined) target(use.partition);
  if (!use.partitionMap) return;
  const known = childGroups();
  for (const [from, to] of Object.entries(use.partitionMap)) {
    if (!known.includes(from))
      throw new AuthoringError(
        "model.unknown-partition",
        `the child exposes no partition '${from}' (${known.join(", ") || "none"})`,
        at,
      );
    target(to);
  }
}

export interface Group<T> {
  readonly id: string;
  readonly items: T[];
  /** Declared priority of this component, when it is one of its declared groups. */
  readonly declared?: number;
}

/** One built instance of a declaration and its own ordered groups. */
export interface Instance<T> {
  readonly declaration: string;
  /** Candidate index of a placed item (0 for an ordinary child). */
  readonly candidate: number;
  readonly groups: readonly Group<T>[];
}

/**
 * Ordered groups of one component: declared (priority, then name), the default, then preserved child
 * groups in child declaration order, candidate order and the child's own order.
 */
export function composeGroups<T>(
  node: PartitionScope,
  own: readonly T[],
  instances: readonly Instance<T>[],
): Group<T>[] {
  const groups = new Map<string, Group<T>>();
  const ensure = (id: string, declared?: number): Group<T> => {
    let g = groups.get(id);
    if (!g) {
      g = {
        id,
        items: [],
        ...(declared === undefined ? {} : { declared }),
      };
      groups.set(id, g);
    }
    return g;
  };
  for (const p of declaredOrder(node)) ensure(p.name, p.priority);
  // The unnamed default is DEFAULT_PARTITION at the root and the composer's default elsewhere.
  const fallback = node.partition ?? DEFAULT_PARTITION;
  ensure(fallback).items.push(...own);
  for (const d of node.declarations) {
    // positions come from the declared candidates, not from the order items were selected in
    const kept = preserved(d);
    for (const [, , id] of kept) ensure(id);
    for (const inst of instances) {
      if (inst.declaration !== d.key) continue;
      const prefix = d.placed ? `candidate_${inst.candidate}/` : "";
      for (const g of inst.groups) {
        const mapped =
          d.partitionMap && Object.hasOwn(d.partitionMap, prefix + g.id)
            ? d.partitionMap[prefix + g.id]
            : undefined;
        const own = kept.find(
          ([i, id]) => i === inst.candidate && id === g.id,
        )?.[2];
        // neither mapped nor preserved: the child's unnamed default joins this component's default
        ensure(d.partition ?? mapped ?? own ?? fallback).items.push(...g.items);
      }
    }
  }
  return [...groups.values()];
}
