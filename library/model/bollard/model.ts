import {
  model,
  type PieceInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const b = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });

/** Kerbside bollard, 88 cm: graphite foot, ochre shaft with a dark band and a cap. */
export const bollard = model({
  key: "bollard",
  pieces: [
    b("foot", [0, 0, 0], [18, 4, 18], "#303B3B"),
    b("post_lower", [4, 4, 4], [10, 51, 10], "#DDA34D"),
    b("stripe", [4, 55, 4], [10, 10, 10], "#303B3B"),
    b("post_upper", [4, 65, 4], [10, 19, 10], "#DDA34D"),
    b("cap", [3, 84, 3], [12, 4, 12], "#303B3B"),
  ],
});
