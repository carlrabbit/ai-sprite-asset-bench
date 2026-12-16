// The concrete representation limits of the runtimes this workbench runs on. These are not product
// quotas: nothing below them is refused for its size, and nothing above them can exist.

/**
 * Longest JavaScript string in V8, the engine inside the editor. A bridge frame, a manifest and
 * the base64 text of an appearance patch are each decoded into or built as one string there.
 */
export const MAX_STRING_LENGTH = 2 ** 29 - 24;

/** Largest ArrayBuffer the runtime allocates: voxel cells and raw image buffers. */
export const MAX_BUFFER_BYTES = 2 ** 32;

/** Whether `bytes` can be one buffer (also false for unsafe or non-finite arithmetic). */
export const fitsBuffer = (bytes: number): boolean =>
  Number.isSafeInteger(bytes) && bytes >= 0 && bytes <= MAX_BUFFER_BYTES;

/** Whether `bytes` of binary data can travel as one base64 string. */
export const fitsBase64 = (bytes: number): boolean =>
  Number.isSafeInteger(bytes) &&
  bytes >= 0 &&
  Math.ceil(bytes / 3) * 4 <= MAX_STRING_LENGTH;
