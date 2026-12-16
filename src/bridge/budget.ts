/**
 * What bounds a response is its representation:
 *
 * - **Response length.** The editor serializes one response into one string and one frame. Its
 *   size is accumulated contribution by contribution, in the units of that limit (UTF-16 code
 *   units, not UTF-8 bytes), and refused as soon as the running total plus an envelope allowance
 *   passes `RESPONSE_BUDGET`, so an oversized request never builds its whole result first.
 * - **Raw images.** Each image is one buffer; its size is checked from its dimensions before it
 *   is allocated. There is no total over a request.
 */
import { EDITOR_MAX_STRING_LENGTH } from "../domain/representation";

/** Allowance for the response envelope (result wrapper and ids) around accumulated parts. */
export const ENVELOPE_CHARS = 1024 * 1024;
export const RESPONSE_BUDGET = EDITOR_MAX_STRING_LENGTH - ENVELOPE_CHARS;

/** Thrown when an accumulation passes its budget; carries the numbers for the advice. */
export class BudgetError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** A running total of serialized response length against a limit. */
export class LengthBudget {
  used = 0;
  constructor(readonly limit: number) {}
  /** Add characters; true while the total still fits. */
  add(chars: number): boolean {
    this.used += chars;
    return this.used <= this.limit;
  }
  /** Add the length of a value's JSON form (a comma separator is counted). */
  addJson(value: unknown): boolean {
    return this.add(JSON.stringify(value).length + 1);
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
