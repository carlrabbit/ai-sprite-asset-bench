import type { Manifest } from "../manifest";
import { bindParams } from "../params";
import type { Json } from "../types";

/** Bind the caller's values to the selected operation's declared parameters (defaults, required, types, ranges, unknown names). */
export function bindOperation(
  manifest: Manifest,
  given: Record<string, Json> | undefined,
  at: string,
): Record<string, Json> {
  return bindParams(manifest.parameters ?? [], given, `${at} <${manifest.id}>`);
}
