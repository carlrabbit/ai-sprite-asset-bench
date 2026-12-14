/**
 * Response and allocation budgets. The only technical bounds on a request's size are physical:
 *
 * - **Response bytes.** One bridge response is at most `MAX_FRAME_BYTES` of UTF-8. A response is
 *   accumulated contribution by contribution and refused as soon as the running total (actual
 *   UTF-8 bytes, plus an envelope allowance) passes `RESPONSE_BUDGET`, so an oversized request
 *   never builds its whole result first.
 * - **Raw image bytes.** A rendered view is raw RGBA (4 bytes per pixel) before it is PNG
 *   encoded; the compressed size says nothing about the memory needed to produce it. The raw
 *   total (all retained views, plus the contact sheet and the one transient copy its encoder
 *   makes) is held to `RAW_IMAGE_BUDGET` = 4 x the frame, i.e. images are allowed to compress at
 *   least 4:1 on average, which flat-shaded voxel renders exceed by a wide margin, while a
 *   request whose raw pixels dwarf anything the response could ever carry is refused before the
 *   buffers exist.
 */
import { utf8Bytes } from "../realize/utf8";
import { MAX_FRAME_BYTES } from "./protocol";

export { utf8Bytes };

/** Allowance for the response envelope (result wrapper, ids, framing) around accumulated parts. */
export const ENVELOPE_BYTES = 1024 * 1024;
export const RESPONSE_BUDGET = MAX_FRAME_BYTES - ENVELOPE_BYTES;
export const RAW_IMAGE_BUDGET = 4 * MAX_FRAME_BYTES;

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

/**
 * Whether the raw memory for the views retained so far, the contact sheet and the encoder's one
 * transient copy of it fits the raw budget. Pure arithmetic on dimensions: nothing is allocated.
 */
export function sheetFits(
  viewsRaw: number,
  sheetWidth: number,
  sheetHeight: number,
  limit: number,
): boolean {
  const sheet = rgbaBytes(sheetWidth, sheetHeight);
  return Number.isFinite(sheet) && viewsRaw + 2 * sheet <= limit;
}

/** The largest per-call count that would still fit, for the refusal advice. */
export function fitCount(used: number, count: number, limit: number): number {
  if (count <= 0 || used <= 0) return 1;
  return Math.max(1, Math.floor((limit / used) * count));
}
