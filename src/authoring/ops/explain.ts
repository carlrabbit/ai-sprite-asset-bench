// Why a placement stopped short: facts about the domain each operation actually searched, gathered
// while it searched. Nothing is searched again and no capacity beyond the achieved count is claimed.

import {
  type Box,
  ceilLattice,
  eulerOf,
  type FitCandidate,
  type FitRegion,
  facingOf,
  floorLattice,
  orientedSize,
  type Rot,
  sizeOf,
  snapCm,
  tolerance,
  type V3,
} from "../spatial";

export type Rejection = "alignment" | "outside" | "overlap";
export type StopCause =
  | "no-eligible-candidate"
  | "empty-domain"
  | "too-large"
  | "lattice-excluded"
  | "blocked"
  | "attempts-exhausted"
  | "no-further-slot";

export interface CandidateExplanation {
  /** Index in the authored candidates list, and its use id when known. */
  readonly candidate: number;
  readonly use?: string;
  readonly orientation: {
    readonly index: number;
    /** Euler degrees (fixed X, Y, Z) of the orientation in region axes. */
    readonly rotation_deg: V3;
    /** Where the item's +Y and +Z point: a region axis, or a direction vector off the axes. */
    readonly up: string;
    readonly front: string;
  };
  /** Oriented footprint and effective domain extents in region U, V, W (cm). */
  readonly required_cm: V3;
  readonly available_cm: V3;
  readonly deficit_cm: V3;
  /** Axes wide enough but holding no lattice position (step, insets or fixed alignment). */
  readonly lattice_excluded: readonly ("u" | "v")[];
  /**
   * Rejected tries: since the last accepted item (grid: over all slots; seeded: over the items that
   * stayed unplaced). 0 = never tried and rejected.
   */
  readonly attempts: number;
  readonly rejected: Readonly<Record<Rejection, number>>;
  /** Authored `reserved` boxes that overlapped a tried position. */
  readonly blocking_reservations: readonly number[];
  /** Tries rejected by an earlier item (rejections, not distinct items). */
  readonly item_overlaps: number;
  /** One actual box that blocked a try: an authored reservation when there was one. */
  readonly blocker?: Blocker;
}
export interface Blocker {
  readonly kind: "reserved" | "earlier-item";
  /** Index in the authored `reserved` boxes, or among the items placed before. */
  readonly index: number;
  readonly box: Box;
}

/** One searched domain: the whole operation, or one edge of a boundary. */
export interface PlacementSection {
  readonly edge?: string;
  readonly cause: StopCause;
  readonly domain: Box;
  readonly step_cm: readonly [number, number];
  /** Seeded placement: requested items whose attempts were all rejected. */
  readonly failed_items?: number;
  readonly candidates: readonly CandidateExplanation[];
}

interface Tally {
  attempts: number;
  rejected: Record<Rejection, number>;
  reservations: Set<number>;
  itemOverlaps: number;
  blocker?: Blocker;
}

export class Trace {
  private readonly tallies = new Map<string, Tally>();
  /**
   * `authored`: reserved boxes before any item of this operation was placed. `reserved`: the live
   * list the fit kernel indexes into.
   */
  constructor(
    readonly authored: number,
    private readonly reserved: readonly Box[] = [],
  ) {}
  private of(candidate: number, orientation: number): Tally {
    const key = `${candidate}|${orientation}`;
    let t = this.tallies.get(key);
    if (!t) {
      t = {
        attempts: 0,
        rejected: { alignment: 0, outside: 0, overlap: 0 },
        reservations: new Set(),
        itemOverlaps: 0,
      };
      this.tallies.set(key, t);
    }
    return t;
  }
  private keep(t: Tally, blocker: Blocker | undefined): void {
    if (
      blocker &&
      (!t.blocker ||
        (t.blocker.kind === "earlier-item" && blocker.kind === "reserved"))
    )
      t.blocker = blocker;
  }
  /** One rejected position; `blocker` is the reserved-list index for an overlap. */
  note(
    candidate: number,
    orientation: number,
    why: Rejection,
    blocker?: number,
  ): void {
    const t = this.of(candidate, orientation);
    t.attempts++;
    t.rejected[why]++;
    if (blocker === undefined) return;
    const authored = blocker < this.authored;
    if (authored) t.reservations.add(blocker);
    else t.itemOverlaps++;
    const box = this.reserved[blocker];
    if (box)
      this.keep(t, {
        kind: authored ? "reserved" : "earlier-item",
        index: authored ? blocker : blocker - this.authored,
        box,
      });
  }
  /** An item was accepted: what was rejected on the way to it does not explain a later stop. */
  accepted(): void {
    this.tallies.clear();
  }
  /** Add another trace's tallies (a requested item that stayed unplaced). */
  absorb(other: Trace): void {
    for (const [key, from] of other.tallies) {
      const [candidate, orientation] = key.split("|").map(Number) as [
        number,
        number,
      ];
      const t = this.of(candidate, orientation);
      t.attempts += from.attempts;
      for (const why of ["alignment", "outside", "overlap"] as const)
        t.rejected[why] += from.rejected[why];
      for (const i of from.reservations) t.reservations.add(i);
      t.itemOverlaps += from.itemOverlaps;
      this.keep(t, from.blocker);
    }
  }

  section(input: {
    readonly candidates: readonly FitCandidate[];
    readonly orientations: readonly Rot[];
    readonly region: Pick<FitRegion, "origin" | "step">;
    readonly domain: Box;
    readonly edge?: string;
    readonly seeded?: boolean;
    readonly failedItems?: number;
  }): PlacementSection {
    const { domain, region } = input;
    const available = sizeOf(domain).map((x) =>
      Math.max(0, x),
    ) as unknown as V3;
    const candidates: CandidateExplanation[] = [];
    input.candidates.forEach((c, ci) => {
      input.orientations.forEach((r, oi) => {
        const required = orientedSize(c, r);
        const deficit = required.map((x, a) =>
          Math.max(0, snapCm(x - (available[a] as number))),
        ) as unknown as V3;
        const excluded = (["u", "v"] as const).filter((_, a) => {
          if (deficit[a] !== 0) return false;
          const origin = region.origin[a] as number;
          const step = region.step[a] as number;
          const first = ceilLattice(domain.min[a] as number, origin, step);
          const last = floorLattice(
            (domain.max[a] as number) - (required[a] as number),
            origin,
            step,
          );
          return first > last + tolerance(first, last);
        });
        const t = this.tallies.get(`${ci}|${oi}`);
        candidates.push({
          candidate: ci,
          orientation: {
            index: oi,
            rotation_deg: eulerOf(r).map(
              (x) => Math.round(x * 1e6) / 1e6 || 0,
            ) as unknown as V3,
            ...facingOf(r, "uvw"),
          },
          required_cm: required,
          available_cm: available,
          deficit_cm: deficit,
          lattice_excluded: excluded,
          attempts: t?.attempts ?? 0,
          rejected: t
            ? { ...t.rejected }
            : { alignment: 0, outside: 0, overlap: 0 },
          blocking_reservations: [...(t?.reservations ?? [])],
          item_overlaps: t?.itemOverlaps ?? 0,
          ...(t?.blocker ? { blocker: t.blocker } : {}),
        });
      });
    });
    const fitsSize = candidates.filter((c) =>
      c.deficit_cm.every((d) => d === 0),
    );
    const cause: StopCause =
      input.candidates.length === 0
        ? "no-eligible-candidate"
        : available.some((x) => x === 0)
          ? "empty-domain"
          : fitsSize.length === 0
            ? "too-large"
            : fitsSize.every((c) => c.lattice_excluded.length > 0)
              ? "lattice-excluded"
              : input.seeded
                ? "attempts-exhausted"
                : candidates.some((c) => c.rejected.overlap > 0)
                  ? "blocked"
                  : "no-further-slot";
    return {
      ...(input.edge ? { edge: input.edge } : {}),
      cause,
      domain,
      step_cm: [region.step[0], region.step[1]],
      ...(input.failedItems === undefined
        ? {}
        : { failed_items: input.failedItems }),
      candidates,
    };
  }
}

const AXES = ["U", "V", "W"] as const;

/** The rejection categories actually seen, without claiming any of them explains every try. */
function observed(s: PlacementSection): string {
  const total = (why: Rejection): number =>
    s.candidates.reduce((n, c) => n + c.rejected[why], 0);
  const boxes = [
    ...new Set(s.candidates.flatMap((c) => c.blocking_reservations)),
  ];
  const items = s.candidates.reduce((n, c) => n + c.item_overlaps, 0);
  const by = [
    ...(boxes.length ? [`reserved box ${boxes.join(", ")}`] : []),
    ...(items ? [`${items} rejection(s) by earlier items`] : []),
  ];
  const seen = [
    ...(total("overlap") ? [`overlap (${by.join(", ")})`] : []),
    ...(total("alignment") ? ["alignment"] : []),
    ...(total("outside") ? ["outside-domain"] : []),
  ];
  return seen.length ? `; observed ${seen.join(", ")} rejections` : "";
}

/** One concise sentence per searched domain, for warnings and errors. */
export function describePlacement(
  sections: readonly PlacementSection[],
): string {
  return sections
    .map((s) => {
      const where = s.edge ? `${s.edge} edge: ` : "";
      const who = (c: CandidateExplanation): string =>
        `${c.use ?? `candidate ${c.candidate}`} (up ${c.orientation.up}, front ${c.orientation.front}, rotation [${c.orientation.rotation_deg.join(", ")}] deg)`;
      const each = (text: (c: CandidateExplanation) => string | null): string =>
        s.candidates
          .map(text)
          .filter((x) => x !== null)
          .join("; ");
      switch (s.cause) {
        case "no-eligible-candidate":
          return `${where}no eligible candidate`;
        case "empty-domain":
          return `${where}the domain left after insets is empty`;
        case "too-large":
          return `${where}${each((c) => {
            const short = c.deficit_cm.flatMap((d, a) =>
              d > 0
                ? [
                    `${AXES[a]} clearance short ${d} cm (needs ${c.required_cm[a]}, has ${c.available_cm[a]})`,
                  ]
                : [],
            );
            return `${who(c)}: ${short.join(", ")}`;
          })}`;
        case "lattice-excluded":
          return `${where}no lattice position: ${each((c) =>
            c.lattice_excluded.length
              ? `${who(c)} along ${c.lattice_excluded.join(" and ")} at step ${s.step_cm.join(" x ")} cm`
              : null,
          )}`;
        case "attempts-exhausted":
          return `${where}seeded attempts exhausted for ${s.failed_items ?? 0} requested item(s)${observed(s)}`;
        default:
          return `${where}no further slot found${observed(s)}`;
      }
    })
    .join(" | ");
}
