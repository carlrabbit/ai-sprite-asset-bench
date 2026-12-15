import { AuthoringError } from "./types";

/**
 * Join `base` (a directory, with or without a trailing slash) and `rel`, confined to the root
 * `rootName`: a path that would leave the root is an error naming both.
 */
export function joinConfined(
  base: string,
  rel: string,
  rootName = "library root",
): string {
  const out: string[] = [];
  const dir = base === "" || base.endsWith("/") ? base : `${base}/`;
  for (const s of (dir + rel).split("/")) {
    if (s === "" || s === ".") continue;
    if (s === "..") {
      if (out.length === 0)
        throw new AuthoringError(
          "registry.escape",
          `'${rel}' (relative to '${base || "."}') leaves the ${rootName}`,
        );
      out.pop();
    } else out.push(s);
  }
  return out.join("/");
}
