// A production-local composition of library assets: run with
//   bun run asset -- resolve --spec examples/shelf_display/display.ts --detail
import { model } from "ai-sprite-asset-bench/author";

/**
 * A 20 cm wide display ledge. The "display" volume has its local x along +X, y toward -Z and z up;
 * supported_population puts two differently labelled cans on it, without item coordinates here.
 */
export default model({
  key: "can_display",
  pieces: [{ key: "board", sizeCm: [20, 2, 10], material: "material.oak" }],
  regions: [
    {
      id: "display",
      kind: "box",
      role: "storage_volume",
      positionCm: [0, 2, 10],
      quarterTurns: [3, 0, 0],
      sizeCm: [20, 10, 15],
      support: true,
    },
  ],
  children: [
    {
      key: "cans",
      place: {
        use: "placement.supported_population",
        region: "display",
        candidates: [
          { use: "model.container.drink_can" },
          {
            use: "model.container.drink_can",
            parameters: { label_color: "#20A040" },
          },
        ],
        count: 2,
        orientations: [[1, 0, 0]],
        options: { gap_cm: 1 },
        select: { use: "selection.uniform", options: { seed: 32 } },
      },
    },
  ],
});
