import { AuthoringError } from "./types";

export function joinConfined(base: string, rel: string): string {
  const out: string[] = [];
  for (const s of (base + rel).split("/")) {
    if (s === "" || s === ".") continue;
    if (s === "..") {
      if (out.length === 0)
        throw new AuthoringError(
          "registry.escape",
          `'${rel}' leaves the library root`,
        );
      out.pop();
    } else out.push(s);
  }
  return out.join("/");
}
