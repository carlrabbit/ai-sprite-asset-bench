// Scalar pattern formulas of the M0025 reference surfaces, written from the design seed and not
// from the product code: pattern coordinates (whole cm) -> "r,g,b". The variation hash is
// reimplemented here in unbounded integer arithmetic.

const rgb = (hex: string): string =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(",");
const euclid = (a: number, b: number): number => ((a % b) + b) % b;

/** 20 x 10 bricks, 2 cm joints, every second course shifted by half a brick. */
export function brickColor(u: number, v: number): string {
  const shift = euclid(Math.floor(v / 10), 2) === 1 ? 10 : 0;
  return rgb(
    euclid(u - shift, 20) < 2 || euclid(v, 10) < 2 ? "#D8C7AD" : "#A65B42",
  );
}

/** 7 x 11 checker. */
export function pavingColor(u: number, v: number): string {
  return rgb(
    euclid(Math.floor(u / 7) + Math.floor(v / 11), 2) === 0
      ? "#A39B8C"
      : "#77736B",
  );
}

const word = (x: bigint): bigint => BigInt.asUintN(32, x);
function hash(seed: number, x: number, y: number): number {
  let h =
    word(BigInt(seed)) ^
    word(word(BigInt(x)) * 0x9e3779b1n) ^
    word(word(BigInt(y)) * 0x85ebca77n);
  h ^= h >> 16n;
  h = word(h * 0x7feb352dn);
  h ^= h >> 15n;
  h = word(h * 0x846ca68bn);
  return Number(h ^ (h >> 16n));
}
const GRASS = ["#70834B", "#788B51", "#82935A", "#687C45"];
/** Seed 73, 9 x 7 cm features, one of four greens. */
export function grassColor(u: number, v: number): string {
  return rgb(
    GRASS[hash(73, Math.floor(u / 9), Math.floor(v / 7)) % 4] as string,
  );
}
