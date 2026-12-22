// Order-independent deterministic draws: each value is a hash of (seed, birth identity, property,
// component), so no stream is advanced by queries, views or unrelated definitions. The identity is
// a JSON tuple (unambiguous for any names) and safe integer ordinals enter it in full.

export const RANDOM_ALGORITHM =
  "murmur3-32(utf8(json[seed,id,tag,component]))/2^32";

/** UTF-8 bytes (no encoder global exists in every place this pure code is checked for). */
function utf8(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text) {
    const c = ch.codePointAt(0) as number;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000)
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else
      out.push(
        0xf0 | (c >> 18),
        0x80 | ((c >> 12) & 63),
        0x80 | ((c >> 6) & 63),
        0x80 | (c & 63),
      );
  }
  return Uint8Array.from(out);
}

/** MurmurHash3 x86 32-bit. */
export function murmur3(data: Uint8Array, seed = 0): number {
  const c1 = 0xcc9e2d51;
  const c2 = 0x1b873593;
  let h = seed >>> 0;
  const blocks = data.length & ~3;
  for (let i = 0; i < blocks; i += 4) {
    let k =
      (data[i] as number) |
      ((data[i + 1] as number) << 8) |
      ((data[i + 2] as number) << 16) |
      ((data[i + 3] as number) << 24);
    k = Math.imul(k, c1);
    k = (k << 15) | (k >>> 17);
    h ^= Math.imul(k, c2);
    h = (h << 13) | (h >>> 19);
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }
  let k = 0;
  const rest = data.length - blocks;
  if (rest > 2) k ^= (data[blocks + 2] as number) << 16;
  if (rest > 1) k ^= (data[blocks + 1] as number) << 8;
  if (rest > 0) {
    k ^= data[blocks] as number;
    k = Math.imul(k, c1);
    k = (k << 15) | (k >>> 17);
    h ^= Math.imul(k, c2);
  }
  h ^= data.length;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Uniform [0, 1). */
export const draw = (
  seed: number,
  id: string,
  tag: string,
  component = 0,
): number =>
  murmur3(utf8(JSON.stringify([seed, id, tag, component]))) / 4294967296;

/** Uniform between min and max; a fixed value needs no draw. */
export const between = (min: number, max: number, u: () => number): number => {
  if (min === max) return min;
  const span = max - min;
  const x = u();
  // a span beyond the double range is interpolated from both ends instead
  return Number.isFinite(span) ? min + span * x : min * (1 - x) + max * x;
};
