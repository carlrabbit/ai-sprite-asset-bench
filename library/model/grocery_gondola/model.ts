import { defineModel, integer, string } from "ai-sprite-asset-bench/author";

/** Double sided retail gondola with real boards, a central spine and two independent access faces. */
export const groceryGondola = defineModel(
  {
    width_cm: integer({
      default: 220,
      min: 90,
      max: 400,
      description: "Length of the retail bay.",
    }),
    height_cm: integer({
      default: 155,
      min: 120,
      max: 200,
      description: "Overall fixture height.",
    }),
    steel_color: string({
      default: "#46534D",
      description: "Painted steel structure.",
    }),
    shelf_color: string({
      default: "#A98D68",
      description: "Shelf boards and edge.",
    }),
  },
  ({ width_cm: w, height_cm: h, steel_color: steel, shelf_color: wood }) => {
    const shelfYs = [15, 50, 85, 120, h - 8];
    const pieces = [
      {
        key: "base",
        minCm: [0, 0, 0] as [number, number, number],
        sizeCm: [w, 8, 90] as [number, number, number],
        material: steel,
      },
      {
        key: "spine",
        minCm: [0, 8, 43] as [number, number, number],
        sizeCm: [w, h - 8, 4] as [number, number, number],
        material: steel,
      },
      {
        key: "end_left",
        minCm: [0, 8, 0] as [number, number, number],
        sizeCm: [4, h - 8, 90] as [number, number, number],
        material: steel,
      },
      {
        key: "end_right",
        minCm: [w - 4, 8, 0] as [number, number, number],
        sizeCm: [4, h - 8, 90] as [number, number, number],
        material: steel,
      },
      ...shelfYs.flatMap((y, i) => [
        {
          key: `shelf_west_${i}`,
          minCm: [4, y, 4] as [number, number, number],
          sizeCm: [w - 8, 3, 39] as [number, number, number],
          material: wood,
        },
        {
          key: `shelf_east_${i}`,
          minCm: [4, y, 47] as [number, number, number],
          sizeCm: [w - 8, 3, 39] as [number, number, number],
          material: wood,
        },
        {
          key: `lip_west_${i}`,
          minCm: [4, y, 3] as [number, number, number],
          sizeCm: [w - 8, 6, 2] as [number, number, number],
          material: steel,
        },
        {
          key: `lip_east_${i}`,
          minCm: [4, y, 85] as [number, number, number],
          sizeCm: [w - 8, 6, 2] as [number, number, number],
          material: steel,
        },
      ]),
      ...Array.from({ length: Math.floor((w - 20) / 50) }, (_, i) => ({
        key: `upright_${i}`,
        minCm: [10 + i * 50, 8, 42] as [number, number, number],
        sizeCm: [3, h - 8, 6] as [number, number, number],
        material: steel,
      })),
    ];
    const regions = shelfYs.slice(0, 4).flatMap((y, i) => [
      {
        id: `west_shelf_${i}`,
        kind: "box" as const,
        role: "storage_volume",
        positionCm: [4, y + 3, 43] as [number, number, number],
        frame: { up: "+y" as const, front: "+z" as const },
        sizeCm: [w - 8, 38, 30] as [number, number, number],
        support: true,
      },
      {
        id: `east_shelf_${i}`,
        kind: "box" as const,
        role: "storage_volume",
        positionCm: [w - 4, y + 3, 47] as [number, number, number],
        frame: { up: "+y" as const, front: "-z" as const },
        sizeCm: [w - 8, 38, 30] as [number, number, number],
        support: true,
      },
    ]);
    return {
      pieces,
      regions,
      intent: {
        purpose: "double-sided retail gondola with usable opposing shelf faces",
      },
    };
  },
);
