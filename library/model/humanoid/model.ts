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

/** Appearance on the surfaces that move: a chest badge and placket, and a hand mark. */
function detail(
  segment: Segment,
  badge: string,
): Pick<ModelSpec, "regions" | "effects"> {
  if (segment.key !== "chest") return {};
  return {
    regions: [
      {
        id: "front",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [-18, 119, 11],
        sizeCm: [36, 26],
        stepCm: 1,
      },
    ],
    effects: [
      // one badge on the left chest only, so mirrored or unmoving paint is measurable
      {
        region: "front",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [23, 14, 30, 19], color: badge },
      },
      {
        region: "front",
        use: "detailing.pattern",
        parameters: {
          kind: "fill",
          rect_cm: [17, 0, 19, 26],
          color: "#2E3A36",
        },
      },
    ],
  };
}

/**
 * A clothed adult of about 1.77 m with feet, legs, trunk, head and arms as separate segments. It
 * is plain occupancy and appearance; which joint carries which segment is stated by the rig
 * module, so the same body can be published static or articulated.
 */
export const humanoidBody = defineModel(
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
    const children: ChildInput[] = SEGMENTS.map((s) => {
      const bare = p.sleeves === "short" && s.key.endsWith("forearm");
      return {
        key: s.key,
        partition: bare ? "body" : s.partition,
        inline: {
          pieces: s.boxes.map(([paint, box], i) =>
            piece(`${paint}${i}`, box, bare ? p.skin : colors[paint]),
          ),
          ...detail(s, p.badge),
          ...(s.key.endsWith("_hand")
            ? {
                regions: [
                  {
                    id: "grip",
                    kind: "frame" as const,
                    role: "hand_frame",
                    positionCm: [
                      s.key.startsWith("left") ? 22 : -22,
                      82,
                      4,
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
