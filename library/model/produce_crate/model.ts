import { bool, defineModel, string } from "ai-sprite-asset-bench/author";

/**
 * Open slatted produce crate, 60x40x18 cm: 2 cm slat deck, four corner posts, two slat courses per side.
 * The optional raised insert is a physical floor that lifts the contents above the slatted rim.
 */
export const produceCrate = defineModel(
  {
    wood_color: string({ default: "#B98C52", description: "Slat timber." }),
    frame_color: string({
      default: "#71593C",
      description: "Corner posts and insert frame.",
    }),
    display_insert: bool({
      default: false,
      description: "Raised display floor inside the crate.",
    }),
  },
  (p) => {
    const insert = p.display_insert;
    const pieces = [
      {
        key: "bottom",
        minCm: [0, 0, 0] as [number, number, number],
        sizeCm: [60, 2, 40] as [number, number, number],
        material: p.wood_color,
      },
      ...(
        [
          [0, 0],
          [56, 0],
          [0, 36],
          [56, 36],
        ] as const
      ).map(([x, z], i) => ({
        key: `post_${i}`,
        minCm: [x, 2, z] as [number, number, number],
        sizeCm: [4, 16, 4] as [number, number, number],
        material: p.frame_color,
      })),
      ...[3, 11].flatMap((y, i) => [
        {
          key: `front_${i}`,
          minCm: [4, y, 38] as [number, number, number],
          sizeCm: [52, 5, 2] as [number, number, number],
          material: p.wood_color,
        },
        {
          key: `back_${i}`,
          minCm: [4, y, 0] as [number, number, number],
          sizeCm: [52, 5, 2] as [number, number, number],
          material: p.wood_color,
        },
        {
          key: `left_${i}`,
          minCm: [0, y, 4] as [number, number, number],
          sizeCm: [2, 5, 32] as [number, number, number],
          material: p.wood_color,
        },
        {
          key: `right_${i}`,
          minCm: [58, y, 4] as [number, number, number],
          sizeCm: [2, 5, 32] as [number, number, number],
          material: p.wood_color,
        },
      ]),
      ...(insert
        ? [
            {
              key: "raised_insert",
              minCm: [4, 6, 4] as [number, number, number],
              sizeCm: [52, 2, 32] as [number, number, number],
              material: p.frame_color,
            },
            {
              key: "insert_support_l",
              minCm: [4, 2, 4] as [number, number, number],
              sizeCm: [4, 4, 32] as [number, number, number],
              material: p.frame_color,
            },
            {
              key: "insert_support_r",
              minCm: [52, 2, 4] as [number, number, number],
              sizeCm: [4, 4, 32] as [number, number, number],
              material: p.frame_color,
            },
          ]
        : []),
    ];
    return {
      pieces,
      regions: [
        {
          id: "contents",
          kind: "box",
          role: "storage_volume",
          positionCm: [4, insert ? 8 : 2, 36],
          sizeCm: [52, 32, insert ? 17 : 14],
          support: true,
          frame: { up: "+y", front: "+z" },
        },
      ],
    };
  },
);
