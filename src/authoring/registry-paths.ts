import { resolveImportPath } from "../dsl";
import { AuthoringError } from "./types";

/** The DSL's own relative-path syntax rules (workspace.ts): no empty, backslash, absolute or drive-qualified paths. */
const badSyntax = (p: string): boolean =>
  p === "" || p.includes("\\") || p.startsWith("/") || /^[A-Za-z]:/.test(p);

/**
 * Join directory `base` and `rel` using the DSL's path validation (`resolveImportPath`), confined to
 * the root `rootName`. Invalid syntax (backslashes, absolute, drive-qualified, empty) and any path that
 * would leave the root are errors raised before any file is read.
 */
export function joinConfined(
  base: string,
  rel: string,
  rootName = "library root",
): string {
  if (badSyntax(rel) || base.includes("\\"))
    throw new AuthoringError(
      "registry.bad-path",
      `'${rel}' is not a valid relative path: use forward slashes, no absolute or drive-qualified paths`,
    );
  const dir = base === "" || base.endsWith("/") ? base : `${base}/`;
  const out = resolveImportPath(dir, rel);
  if (out === null)
    throw new AuthoringError(
      "registry.escape",
      `'${rel}' (relative to '${base || "."}') leaves the ${rootName} or names no file`,
    );
  return out;
}
