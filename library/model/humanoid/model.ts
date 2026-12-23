import {
  type ChildInput,
  defineModel,
  type ModelSpec,
  string,
} from "ai-sprite-asset-bench/author";
import { type Box, type Paint, SEGMENTS, type Segment } from "./parts";

const piece = (
  key: string,
  [x0, y0, z0, x1, y1, z1]: Box,
  material: string,
) => ({
  key,
  minCm: [x0, y0, z0] as const,
  sizeCm: [x1 - x0, y1 - y0, z1 - z0] as const,
  material,
});

/** Where the surface details and hand frames of one figure sit (rest coordinates, cm). */
export interface FigureFrames {
  readonly chest: {
    readonly positionCm: readonly [number, number, number];
    readonly sizeCm: readonly [number, number];
    readonly badgeCm: readonly [number, number, number, number];
    readonly placketCm: readonly [number, number, number, number];
  };
  /** The left hand's grip frame; the right one mirrors it. */
  readonly leftGripCm: readonly [number, number, number];
}

export const ADULT_FRAMES: FigureFrames = {
  chest: {
    positionCm: [-18, 119, 11],
    sizeCm: [36, 26],
    badgeCm: [23, 14, 30, 19],
    placketCm: [17, 0, 19, 26],
  },
  leftGripCm: [22, 82, 4],
};

/** Appearance on the surfaces that move: a chest badge and placket, and a hand mark. */
function detail(
  segment: Segment,
  badge: string,
  chest: FigureFrames["chest"],
): Pick<ModelSpec, "regions" | "effects"> {
  // an emptied segment (selective layer production) has no surface to paint
  if (segment.key !== "chest" || segment.boxes.length === 0) return {};
  return {
    regions: [
      {
        id: "front",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: chest.positionCm,
        sizeCm: chest.sizeCm,
        stepCm: 1,
      },
    ],
    effects: [
      // one badge on the left chest only, so mirrored or unmoving paint is measurable
      {
        region: "front",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [...chest.badgeCm], color: badge },
      },
      {
        region: "front",
        use: "detailing.pattern",
        parameters: {
          kind: "fill",
          rect_cm: [...chest.placketCm],
          color: "#2E3A36",
        },
      },
    ],
  };
}

/**
 * A clothed figure from segment data: feet, legs, trunk, head and arms as separate segments. It
 * is plain occupancy and appearance; which joint carries which segment is stated by the rig
 * module, so the same body can be published static or articulated.
 */
export const figureModel = (
  segments: readonly Segment[],
  frames: FigureFrames,
) =>
  defineModel(
    {
      skin: string({ default: "#C99C76" }),
      hair: string({ default: "#51402E" }),
      shirt: string({ default: "#557C68" }),
      trousers: string({ default: "#46566A" }),
      shoe: string({ default: "#4A3B32" }),
      sleeves: string({
        default: "long",
        description: "'long' sleeves, or 'short' (bare forearms).",
      }),
      badge: string({ default: "#E8D9A0" }),
    },
    (p) => {
      const colors: Record<Paint, string> = {
        skin: p.skin,
        hair: p.hair,
        shirt: p.shirt,
        sleeve: p.shirt,
        trousers: p.trousers,
        belt: "#2B2622",
        shoe: p.shoe,
        sole: "#1E1C1A",
        eye: "#2A2320",
      };
      const children: ChildInput[] = segments.map((s) => {
        const bare = p.sleeves === "short" && s.key.endsWith("forearm");
        return {
          key: s.key,
          partition: bare ? "body" : s.partition,
          inline: {
            pieces: s.boxes.map(([paint, box], i) =>
              piece(`${paint}${i}`, box, bare ? p.skin : colors[paint]),
            ),
            ...detail(s, p.badge, frames.chest),
            ...(s.key.endsWith("_hand")
              ? {
                  regions: [
                    {
                      id: "grip",
                      kind: "frame" as const,
                      role: "hand_frame",
                      positionCm: [
                        (s.key.startsWith("left") ? 1 : -1) *
                          frames.leftGripCm[0],
                        frames.leftGripCm[1],
                        frames.leftGripCm[2],
                      ] as const,
                    },
                  ],
                }
              : {}),
          },
        };
      });
      return {
        partitions: [
          { name: "body", priority: 0 },
          { name: "trousers", priority: 1 },
          { name: "shirt", priority: 2 },
          { name: "shoes", priority: 3 },
          { name: "hair", priority: 4 },
        ],
        children,
      };
    },
  );

/** A clothed adult of about 1.77 m. */
export const humanoidBody = figureModel(SEGMENTS, ADULT_FRAMES);
