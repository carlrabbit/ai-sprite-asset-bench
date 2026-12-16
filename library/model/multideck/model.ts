import {
  defineModel,
  type EffectInput,
  integer,
  type RegionInput,
  string,
} from "ai-sprite-asset-bench/author";
import { faceRegion, paint } from "../shared/faces";

/** Front +Z. Deck i has the support volume `deck_i`; deck 0 is the well above the base. */
export const multideck = defineModel(
  {
    width_cm: integer({ default: 120, min: 60, max: 250 }),
    depth_cm: integer({ default: 70, min: 40, max: 100 }),
    height_cm: integer({ default: 200, min: 140, max: 240 }),
    decks: integer({ default: 4, min: 2, max: 5 }),
    case_color: string({ default: "#2E3B40" }),
    liner_color: string({ default: "#E4ECEE" }),
    accent_color: string({ default: "#6FB3C8" }),
  },
  (p) => {
    const W = p.width_cm;
    const D = p.depth_cm;
    const H = p.height_cm;
    const side = 4;
    const back = 6;
    const base = 40;
    const canopy = 20;
    const inner = W - 2 * side;
    const pitch = Math.floor((H - base - canopy) / p.decks);
    const decks = Array.from({ length: p.decks }, (_, i) => i);
    const deckDepth = (i: number) => (i === 0 ? D - back : D - back - 14);
    const regions: RegionInput[] = [
      faceRegion("grille", "front", [side, 0, 0], [inner, base, D]),
      faceRegion("header", "front", [0, H - canopy, 0], [W, canopy, D]),
      faceRegion(
        "liner",
        "front",
        [side, base, 0],
        [inner, H - base - canopy, back],
      ),
    ];
    const effects: EffectInput[] = [
      {
        region: "grille",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "v",
          width_cm: 2,
          period_cm: 5,
          color: "#141C1F",
          rect_cm: [4, 5, inner - 4, 25],
        },
      },
      paint("grille", p.accent_color, [0, base - 6, inner, base - 2]),
      paint("header", p.accent_color, [4, 6, W - 4, 14]),
      paint("header", "#F4FBFF", [4, 0, W - 4, 2]),
      {
        region: "liner",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "u",
          width_cm: 1,
          period_cm: 10,
          color: "#C2D0D4",
        },
      },
    ];
    for (const i of decks) {
      const y = base + i * pitch;
      regions.push({
        id: `deck_${i}`,
        kind: "box",
        role: "storage_volume",
        positionCm: [side, y, back + deckDepth(i)],
        frame: { up: "+y", front: "+z" },
        sizeCm: [inner, deckDepth(i), pitch - (i === p.decks - 1 ? 0 : 3)],
        support: true,
      });
      if (i > 0) {
        const id = `rail_${i}`;
        regions.push(
          faceRegion(
            id,
            "front",
            [side, y - 3, back + deckDepth(i) - 3],
            [inner, 3, 3],
          ),
        );
        effects.push(
          paint(id, "#F4F1E4"),
          paint(id, p.accent_color, [0, 0, inner, 1]),
        );
      }
    }
    return {
      pieces: [
        {
          key: "base",
          minCm: [side, 0, 0],
          sizeCm: [inner, base, D],
          material: p.case_color,
        },
        {
          key: "liner",
          minCm: [side, base, 0],
          sizeCm: [inner, H - base - canopy, back],
          material: p.liner_color,
        },
        {
          key: "canopy",
          minCm: [side, H - canopy, 0],
          sizeCm: [inner, canopy, D],
          material: p.case_color,
        },
        { key: "side_left", sizeCm: [side, H, D], material: p.case_color },
        {
          key: "side_right",
          minCm: [W - side, 0, 0],
          sizeCm: [side, H, D],
          material: p.case_color,
        },
        ...decks.slice(1).map((i) => ({
          key: `shelf_${i}`,
          minCm: [side, base + i * pitch - 3, back] as const,
          sizeCm: [inner, 3, deckDepth(i)] as const,
          material: p.liner_color,
        })),
      ],
      regions,
      effects,
    };
  },
);
