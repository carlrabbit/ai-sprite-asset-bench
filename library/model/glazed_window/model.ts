import { defineModel, integer, string } from "ai-sprite-asset-bench/author";
import { faceRegion } from "../shared/faces";
import { windowFrame } from "../window_frame/model";

/**
 * Outer size as `model.window.frame`; the glass and `lights - 1` mullions fill its opening, so a
 * width change moves all of them together. Front +Z; the sill projects 4 cm in front.
 */
export const glazedWindow = defineModel(
  {
    width_cm: integer({ default: 180, min: 60, max: 300 }),
    height_cm: integer({ default: 120, min: 40, max: 300 }),
    lights: integer({ default: 2, min: 1, max: 4 }),
    frame_color: string({ default: "#28332F" }),
    glass_color: string({ default: "#86AEBC" }),
    sill_color: string({ default: "#CFC7B4" }),
  },
  (p) => {
    const W = p.width_cm;
    const H = p.height_cm;
    const f = 6;
    const d = 10;
    const iw = W - 2 * f;
    const ih = H - 2 * f;
    // diagonal reflection: offset dashes drawn once into a small patch of each face
    const dashes = Math.max(
      0,
      Math.min(
        6,
        Math.floor((iw - Math.floor(iw * 0.12) - 2) / 4),
        Math.floor((ih * 0.6) / 7),
      ),
    );
    const patch = [dashes * 4 + 2, dashes * 7] as const;
    const rows = Array.from({ length: patch[1] }, (_, row) => {
      const k = Math.floor((patch[1] - 1 - row) / 7);
      return Array.from({ length: patch[0] }, (_, x) =>
        x >= k * 4 && x < k * 4 + 6 ? "g" : ".",
      ).join("");
    });
    const u0 = f + Math.floor(iw * 0.12);
    const v0 = f + Math.floor(ih * 0.4);
    const glints = dashes > 0 ? (["front", "back"] as const) : [];
    return {
      children: [
        {
          key: "frame",
          use: windowFrame,
          parameters: {
            width_cm: W,
            height_cm: H,
            frame_cm: f,
            depth_cm: d,
            material: p.frame_color,
          },
        },
      ],
      pieces: [
        {
          key: "glass",
          minCm: [f, f, 4],
          sizeCm: [iw, ih, 2],
          material: p.glass_color,
        },
        ...Array.from({ length: p.lights - 1 }, (_, i) => ({
          key: `mullion_${i}`,
          minCm: [f + Math.round(((i + 1) * iw) / p.lights) - 2, f, 3] as const,
          sizeCm: [4, ih, 4] as const,
          material: p.frame_color,
        })),
        {
          key: "sill",
          minCm: [0, -4, 0],
          sizeCm: [W, 4, d + 4],
          material: p.sill_color,
        },
      ],
      regions: glints.map((face) =>
        faceRegion(
          face,
          face,
          [face === "front" ? u0 : W - u0 - patch[0], v0, 4],
          [patch[0], patch[1], 2],
        ),
      ),
      effects: glints.map((region) => ({
        region,
        use: "detailing.pattern",
        parameters: { kind: "rows", rows, symbols: { g: "#C5E0E6" } },
      })),
    };
  },
);
