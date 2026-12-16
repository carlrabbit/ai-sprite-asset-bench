// Why a placement stopped short: facts about the domain each operation actually searched, gathered
// while it searched. Nothing is searched again and no capacity beyond the achieved count is claimed.

import {
  type Box,
  ceilLattice,
  type FitCandidate,
  type FitRegion,
  facingOf,
  floorLattice,
  orientedSize,
  type Rot,
  sizeOf,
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
    readonly up: string;
    readonly front: string;
  };
  /** Oriented footprint and effective domain extents in region U, V, W (cm). */
  readonly required_cm: V3;
  readonly available_cm: V3;
  readonly deficit_cm: V3;
  /** Axes wide enough but holding no lattice position (step, insets or fixed alignment). */
  readonly lattice_excluded: readonly ("u" | "v")[];
  /** Positions tried since the last accepted item (grid: over all slots); 0 = not attempted. */
  readonly attempts: number;
  readonly rejected: Readonly<Record<Rejection, number>>;
  /** Authored `reserved` boxes and earlier items that overlapped a tried position. */
  readonly blocking_reservations: readonly number[];
  readonly blocking_items: number;
}

/** One searched domain: the whole operation, or one edge of a boundary. */
export interface PlacementSection {
  readonly edge?: string;
  readonly cause: StopCause;
  readonly domain: Box;
  readonly step_cm: readonly [number, number];
  readonly candidates: readonly CandidateExplanation[];
}

interface Tally {
  attempts: number;
  rejected: Record<Rejection, number>;
  reservations: Set<number>;
  items: Set<number>;
}

export class Trace {
  private readonly tallies = new Map<string, Tally>();
  /** `authored`: reserved boxes before any item of this operation was placed. */
  constructor(readonly authored: number) {}
  private of(candidate: number, orientation: number): Tally {
    const key = `${candidate}|${orientation}`;
    let t = this.tallies.get(key);
    if (!t) {
      t = {
        attempts: 0,
        rejected: { alignment: 0, outside: 0, overlap: 0 },
        reservations: new Set(),
        items: new Set(),
      };
      this.tallies.set(key, t);
    }
    return t;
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
    if (blocker < this.authored) t.reservations.add(blocker);
    else t.items.add(blocker);
  }
  /** An item was accepted: what was rejected on the way to it does not explain a later stop. */
  accepted(): void {
    this.tallies.clear();
  }

  section(input: {
    readonly candidates: readonly FitCandidate[];
    readonly orientations: readonly Rot[];
    readonly region: Pick<FitRegion, "origin" | "step">;
    readonly domain: Box;
    readonly edge?: string;
    readonly seeded?: boolean;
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
          Math.max(0, x - (available[a] as number)),
        ) as unknown as V3;
        const excluded = (["u", "v"] as const).filter((_, a) => {
          if (deficit[a] !== 0) return false;
          const origin = region.origin[a] as number;
          const step = region.step[a] as number;
          return (
            ceilLattice(domain.min[a] as number, origin, step) >
            floorLattice(
              (domain.max[a] as number) - (required[a] as number),
              origin,
              step,
            )
          );
        });
        const t = this.tallies.get(`${ci}|${oi}`);
        candidates.push({
          candidate: ci,
          orientation: { index: oi, ...facingOf(r, "uvw") },
          required_cm: required,
          available_cm: available,
          deficit_cm: deficit,
          lattice_excluded: excluded,
          attempts: t?.attempts ?? 0,
          rejected: t
            ? { ...t.rejected }
            : { alignment: 0, outside: 0, overlap: 0 },
          blocking_reservations: [...(t?.reservations ?? [])],
          blocking_items: t?.items.size ?? 0,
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
      candidates,
    };
  }
}

const AXES = ["U", "V", "W"] as const;

/** One concise sentence per searched domain, for warnings and errors. */
export function describePlacement(
  sections: readonly PlacementSection[],
): string {
  return sections
    .map((s) => {
      const where = s.edge ? `${s.edge} edge: ` : "";
      const who = (c: CandidateExplanation): string =>
        `${c.use ?? `candidate ${c.candidate}`} (up ${c.orientation.up}, front ${c.orientation.front})`;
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
        case "blocked": {
          const boxes = [
            ...new Set(s.candidates.flatMap((c) => c.blocking_reservations)),
          ];
          const items = Math.max(...s.candidates.map((c) => c.blocking_items));
          const by = [
            ...(boxes.length ? [`reserved box ${boxes.join(", ")}`] : []),
            ...(items ? [`${items} earlier item(s)`] : []),
          ];
          return `${where}every remaining position tried overlaps ${by.join(" and ")} or leaves the domain`;
        }
        case "attempts-exhausted":
          return `${where}the seeded attempts found no free position`;
        default:
          return `${where}no further slot inside the domain`;
      }
    })
    .join(" | ");
}
