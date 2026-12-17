import {
  bool,
  type ChildInput,
  defineModel,
  string,
} from "ai-sprite-asset-bench/author";
import { type Paint, SEGMENTS } from "./parts";

/** A dog of about 0.66 m shoulder height; ears, jaw, tail and legs are separate segments. */
export const quadrupedBody = defineModel(
  {
    coat: string({ default: "#9E744F" }),
    cream: string({ default: "#DBBE91" }),
    collar: bool({ default: true }),
    collar_color: string({ default: "#A33A32" }),
  },
  (p) => {
    const colors: Record<Paint, string> = {
      coat: p.coat,
      cream: p.cream,
      dark: "#302A26",
      collar: p.collar_color,
    };
    const children: ChildInput[] = SEGMENTS.filter(
      (s) => p.collar || s.partition !== "collar",
    ).map((s) => ({
      key: s.key,
      partition: s.partition,
      inline: {
        pieces: s.boxes.map(([paint, [x0, y0, z0, x1, y1, z1]], i) => ({
          key: `${paint}${i}`,
          minCm: [x0, y0, z0] as const,
          sizeCm: [x1 - x0, y1 - y0, z1 - z0] as const,
          material: colors[paint],
        })),
      },
    }));
    return {
      partitions: [
        { name: "body", priority: 0 },
        { name: "coating", priority: 1 },
        ...(p.collar ? [{ name: "collar", priority: 2 }] : []),
      ],
      children,
    };
  },
);
