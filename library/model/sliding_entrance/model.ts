import { defineModel, integer, string } from "ai-sprite-asset-bench/author";
import { faceRegion, paint } from "../shared/faces";

/**
 * Front +Z, depth 12 cm. Leaves run behind the fixed sidelights; `open_cm` is each leaf's travel
 * (0 closed). The clear walk-through width is 2 * open_cm, exposed as the region `passage`.
 */
export const slidingEntrance = defineModel(
  {
    width_cm: integer({ default: 240, min: 160, max: 400 }),
    height_cm: integer({ default: 235, min: 200, max: 280 }),
    door_height_cm: integer({ default: 210, min: 190, max: 250 }),
    open_cm: integer({ default: 56, min: 0, max: 100 }),
    frame_color: string({ default: "#28332F" }),
    glass_color: string({ default: "#8FB7C2" }),
    mark_color: string({ default: "#F2F5F0" }),
  },
  (p) => {
    const W = p.width_cm;
    const H = p.height_cm;
    const f = 6;
    const leaf = Math.floor((W - 2 * f) / 4);
    const open = Math.min(p.open_cm, leaf);
    const dh = p.door_height_cm;
    const mid = Math.floor(W / 2);
    const sidelight = mid - f - leaf;
    const fixed = [f, W - f - sidelight];
    const leaves = [mid - leaf - open, mid + open];
    const clear = 2 * open;
    const glazed = (key: string, x: number, w: number, z: number) => [
      {
        key: `${key}_glass`,
        minCm: [x + 3, 8, z + 1] as const,
        sizeCm: [w - 6, dh - 11, 1] as const,
        material: p.glass_color,
      },
      {
        key: `${key}_bottom`,
        minCm: [x, 0, z] as const,
        sizeCm: [w, 8, 3] as const,
        material: p.frame_color,
      },
      {
        key: `${key}_top`,
        minCm: [x, dh - 3, z] as const,
        sizeCm: [w, 3, 3] as const,
        material: p.frame_color,
      },
      {
        key: `${key}_left`,
        minCm: [x, 8, z] as const,
        sizeCm: [3, dh - 11, 3] as const,
        material: p.frame_color,
      },
      {
        key: `${key}_right`,
        minCm: [x + w - 3, 8, z] as const,
        sizeCm: [3, dh - 11, 3] as const,
        material: p.frame_color,
      },
    ];
    const panes = [
      ...fixed.map((x, i) => ({ id: `side_${i}`, x, w: sidelight, z: 8 })),
      ...leaves.map((x, i) => ({ id: `leaf_${i}`, x, w: leaf, z: 2 })),
    ];
    return {
      pieces: [
        { key: "jamb_left", sizeCm: [f, H, 12], material: p.frame_color },
        {
          key: "jamb_right",
          minCm: [W - f, 0, 0],
          sizeCm: [f, H, 12],
          material: p.frame_color,
        },
        {
          key: "head",
          minCm: [f, H - f, 0],
          sizeCm: [W - 2 * f, f, 12],
          material: p.frame_color,
        },
        {
          key: "track",
          minCm: [f, dh, 0],
          sizeCm: [W - 2 * f, 6, 12],
          material: p.frame_color,
        },
        {
          key: "transom",
          minCm: [f, dh + 6, 5],
          sizeCm: [W - 2 * f, H - f - dh - 6, 1],
          material: p.glass_color,
        },
        {
          key: "sensor",
          minCm: [mid - 8, dh + 6, 6],
          sizeCm: [16, 5, 8],
          material: "#C9CFCB",
        },
        ...panes.flatMap((g) => glazed(g.id, g.x, g.w, g.z)),
      ],
      regions: [
        {
          id: "passage",
          kind: "box",
          role: "passage_opening",
          positionCm: [mid - open, 0, 0],
          sizeCm: [Math.max(1, clear), dh, 12],
        },
        ...panes.map((g) =>
          faceRegion(
            `${g.id}_front`,
            "front",
            [g.x + 3, 8, g.z + 1],
            [g.w - 6, dh - 11, 1],
          ),
        ),
      ],
      effects: panes.flatMap((g) => {
        const r = `${g.id}_front`;
        return [
          paint(r, p.mark_color, [0, 92, g.w - 6, 95]),
          paint(r, "#B9D6DC", [3, 120, 7, 170]),
          paint(r, "#B9D6DC", [9, 140, 11, 185]),
        ];
      }),
    };
  },
);
