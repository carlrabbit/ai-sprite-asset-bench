import {
  choice,
  defineModel,
  integer,
  string,
} from "ai-sprite-asset-bench/author";
import { faceRegion, lettering, paint, textCells } from "../shared/faces";

/**
 * Front +Z; the frame is `depth_cm` deep and the hinge is at the left (x = 0). `open_back` swings the
 * leaf 90 degrees behind the frame (toward -Z), `open_front` in front of it (toward +Z).
 */
export const hingedDoor = defineModel(
  {
    width_cm: integer({ default: 100, min: 70, max: 160 }),
    height_cm: integer({ default: 215, min: 190, max: 260 }),
    depth_cm: integer({ default: 10, min: 6, max: 30 }),
    state: choice(["closed", "open_back", "open_front"] as const, {
      default: "closed",
    }),
    frame_color: string({ default: "#5B6468" }),
    leaf_color: string({ default: "#7E8C90" }),
    label: string({ default: "STAFF" }),
  },
  (p) => {
    const W = p.width_cm;
    const H = p.height_cm;
    const d = p.depth_cm;
    const f = 5;
    const leafW = W - 2 * f;
    const leafH = H - f;
    const t = 4;
    const closed = p.state === "closed";
    const front = p.state === "open_front";
    const leafMin = closed
      ? ([f, 0, Math.floor((d - t) / 2)] as const)
      : ([f, 0, front ? d : -leafW] as const);
    const leafSize = closed
      ? ([leafW, leafH, t] as const)
      : ([t, leafH, leafW] as const);
    const face = closed ? "front" : "right";
    const clearX = closed ? f : f + t;
    const text = textCells(p.label);
    const along = (u: number, y: number, w: number, h: number) =>
      closed
        ? {
            minCm: [f + u, y, leafMin[2] + t] as const,
            sizeCm: [w, h, 3] as const,
          }
        : {
            minCm: [
              f + t,
              y,
              front ? d + leafW - u - w : -leafW + leafW - u - w,
            ] as const,
            sizeCm: [3, h, w] as const,
          };
    return {
      pieces: [
        { key: "jamb_left", sizeCm: [f, H, d], material: p.frame_color },
        {
          key: "jamb_right",
          minCm: [W - f, 0, 0],
          sizeCm: [f, H, d],
          material: p.frame_color,
        },
        {
          key: "head",
          minCm: [f, H - f, 0],
          sizeCm: [W - 2 * f, f, d],
          material: p.frame_color,
        },
        {
          key: "leaf",
          minCm: leafMin,
          sizeCm: leafSize,
          material: p.leaf_color,
        },
        {
          key: "handle",
          ...along(leafW - 16, 100, 12, 4),
          material: "#D7DCDD",
        },
      ],
      regions: [
        {
          id: "passage",
          kind: "box",
          role: "passage_opening",
          positionCm: [clearX, 0, 0],
          sizeCm: [closed ? 1 : W - f - clearX, leafH, d],
        },
        faceRegion("leaf_face", face, leafMin, leafSize),
      ],
      effects: [
        paint("leaf_face", "#2D3A40", [
          Math.floor(leafW / 2) - 12,
          140,
          Math.floor(leafW / 2) + 12,
          184,
        ]),
        paint("leaf_face", "#9FC4CF", [
          Math.floor(leafW / 2) - 10,
          142,
          Math.floor(leafW / 2) + 10,
          182,
        ]),
        paint("leaf_face", "#B9BFC0", [4, 4, leafW - 4, 26]),
        ...(text + 4 <= leafW
          ? [
              lettering(
                "leaf_face",
                p.label,
                [Math.floor((leafW - text) / 2), 122],
                "#F2F0E6",
              ),
            ]
          : []),
      ],
    };
  },
);
