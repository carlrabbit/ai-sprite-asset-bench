// The representation limits of the runtimes this workbench runs on. These are not product quotas.
// Three different things are measured, and they are not interchangeable: the length of a string
// (UTF-16 code units), the size of its UTF-8 encoding (bytes), and the size of a binary buffer.

/**
 * Longest string the editor can hold, in UTF-16 code units: V8's `String::kMaxLength` on 64-bit,
 * checked against the installed Blockbench by a native scenario. A request or reply is decoded
 * into one string there, a package manifest is built as one, and an appearance patch arrives as
 * one base64 string. Bun, which runs the CLI and the MCP server, holds longer strings, so this
 * applies only to data the editor receives or builds.
 */
export const EDITOR_MAX_STRING_LENGTH = 2 ** 29 - 24;

/**
 * Largest buffer in the Bun runtime that evaluates sources (`node:buffer` `constants.MAX_LENGTH`):
 * the most voxel cells or image pixels can occupy. The editor may refuse an allocation sooner,
 * depending on the machine; such a refusal is reported when it happens, not predicted.
 */
export const MAX_BUFFER_BYTES = 2 ** 32;

/** Whether `bytes` can be one buffer (also false for unsafe or non-finite arithmetic). */
export const fitsBuffer = (bytes: number): boolean =>
  Number.isSafeInteger(bytes) && bytes >= 0 && bytes <= MAX_BUFFER_BYTES;

/** Whether `bytes` of binary data can reach the editor as one base64 string (ASCII). */
export const fitsBase64 = (bytes: number): boolean =>
  Number.isSafeInteger(bytes) &&
  bytes >= 0 &&
  Math.ceil(bytes / 3) * 4 <= EDITOR_MAX_STRING_LENGTH;
