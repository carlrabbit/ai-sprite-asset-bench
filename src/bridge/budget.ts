/**
 * What bounds a response is its representation:
 *
 * - **Response bytes.** One bridge response is at most one frame. It is accumulated contribution
 *   by contribution and refused as soon as the running total (actual UTF-8 bytes, plus an
 *   envelope allowance) passes `RESPONSE_BUDGET`, so an oversized request never builds its whole
 *   result first.
 * - **Raw images.** Each image is one buffer; its size is checked from its dimensions before it
 *   is allocated. There is no total over a request.
 */
import { utf8Bytes } from "../realize/utf8";
import { MAX_FRAME_BYTES } from "./protocol";

export { utf8Bytes };

/** Allowance for the response envelope (result wrapper, ids, framing) around accumulated parts. */
export const ENVELOPE_BYTES = 1024 * 1024;
export const RESPONSE_BUDGET = MAX_FRAME_BYTES - ENVELOPE_BYTES;

/** Thrown when an accumulation passes its budget; carries the numbers for the advice. */
export class BudgetError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** A running total of response bytes against a limit. */
export class ByteBudget {
  used = 0;
  constructor(readonly limit: number) {}
  /** Add bytes; true while the total still fits. */
  add(bytes: number): boolean {
    this.used += bytes;
    return this.used <= this.limit;
  }
  /** Add the UTF-8 size of a value's JSON form (a comma separator is counted). */
  addJson(value: unknown): boolean {
    return this.add(utf8Bytes(JSON.stringify(value)) + 1);
  }
}

/** Raw RGBA bytes of a `width` x `height` image, as a double (never wraps or truncates). */
export const rgbaBytes = (width: number, height: number): number =>
  width * height * 4;

/** Whether a raw RGBA image of these dimensions fits one buffer of at most `limit` bytes. */
export const imageFits = (
  width: number,
  height: number,
  limit: number,
): boolean => {
  const bytes = rgbaBytes(width, height);
  return Number.isFinite(bytes) && bytes <= limit;
};

/** The largest per-call count that would still fit, for the refusal advice. */
export function fitCount(used: number, count: number, limit: number): number {
  if (count <= 0 || used <= 0) return 1;
  return Math.max(1, Math.floor((limit / used) * count));
}
