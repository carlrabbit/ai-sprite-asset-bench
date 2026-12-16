import {
  bool,
  definePlacement,
  integer,
  list,
} from "ai-sprite-asset-bench/author";
import { boundaryPlacement } from "ai-sprite-asset-bench/author/operations";

export const boundary = definePlacement(
  {
    edges: list({
      required: true,
      description: "Edges to populate: any of south, east, north, west.",
    }),
    inset_cm: integer({
      default: 0,
      min: 0,
      description: "Inset from the region boundary.",
    }),
    gap_cm: integer({
      default: 0,
      min: 0,
      description: "Spacing between neighbors in cm.",
    }),
    face_inward: bool({
      default: false,
      description:
        "Turn each edge's items about W so their front (+Z) points into the region.",
    }),
  },
  boundaryPlacement,
);
