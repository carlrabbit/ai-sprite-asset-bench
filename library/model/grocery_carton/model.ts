import { defineModel, integer, string } from "ai-sprite-asset-bench/author";

/** A closed retail carton; body dimensions and surface printing are independent. */
export const groceryCarton = defineModel(
  {
    width_cm: integer({
      default: 20,
      min: 12,
      max: 42,
      description: "Carton width.",
    }),
    height_cm: integer({
      default: 24,
      min: 16,
      max: 44,
      description: "Carton height.",
    }),
    depth_cm: integer({
      default: 14,
      min: 10,
      max: 36,
      description: "Carton depth.",
    }),
    body_color: string({
      default: "#C9A96E",
      description: "Printed carton stock.",
    }),
    label_color: string({
      default: "#E8DEC7",
      description: "Front label panel.",
    }),
    mark: string({ default: "G", description: "Single-letter product mark." }),
  },
  ({
    width_cm: w,
    height_cm: h,
    depth_cm: d,
    body_color,
    label_color,
    mark,
  }) => {
    const half = Math.floor(w / 2);
    return {
      pieces: [
        { key: "body", sizeCm: [w, h - 2, d], material: body_color },
        {
          key: "top_flap_left",
          minCm: [0, h - 2, 0],
          sizeCm: [half, 2, d],
          material: body_color,
        },
        {
          key: "top_flap_right",
          minCm: [half, h - 2, 0],
          sizeCm: [w - half, 2, d],
          material: body_color,
        },
      ],
      regions: [
        {
          id: "front_label",
          kind: "planar_region",
          role: "exterior_surface",
          positionCm: [0, 0, d],
          sizeCm: [w, h],
          stepCm: 1,
        },
        {
          id: "top_flaps",
          kind: "planar_region",
          role: "exterior_surface",
          positionCm: [0, h, d],
          frame: { up: "+y", front: "+z" },
          sizeCm: [w, d],
          stepCm: 1,
        },
      ],
      effects: [
        {
          region: "front_label",
          use: "detailing.pattern",
          parameters: {
            kind: "fill",
            rect_cm: [1, 2, w - 1, h - 2],
            color: label_color,
          },
        },
        {
          region: "front_label",
          use: "detailing.text",
          parameters: {
            text: mark,
            origin_cm: [Math.floor((w - 5) / 2), Math.floor((h - 7) / 2)],
            scale: 1,
            color: body_color,
          },
        },
        {
          region: "top_flaps",
          use: "detailing.pattern",
          parameters: {
            kind: "stripes",
            axis: "u",
            period_cm: 4,
            width_cm: 1,
            color: label_color,
          },
        },
      ],
      intent: {
        purpose:
          "closed retail carton with two top flaps and independent front label",
      },
    };
  },
);
