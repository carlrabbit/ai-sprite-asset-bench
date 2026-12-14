// Optional preview PNG artifacts: preflight for a clear early answer, exclusive creation as the
// actual safety boundary. Nothing another caller created is replaced unless overwrite is
// explicitly authorized, and nothing is ever rolled back or deleted.

import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export interface OutputTarget {
  readonly path: string;
  /** Base64 PNG bytes. */
  readonly data: string;
}

export type OutputResult =
  | { readonly ok: true; readonly files: string[] }
  | {
      readonly ok: false;
      readonly code: "preview.output-exists" | "preview.output-failed";
      readonly message: string;
      /** Files this call did create before the failure (never removed). */
      readonly written: string[];
    };

export async function writeOutputs(
  dir: string,
  targets: readonly OutputTarget[],
  overwrite: boolean,
): Promise<OutputResult> {
  const written: string[] = [];
  const failed = (
    code: "preview.output-exists" | "preview.output-failed",
    message: string,
  ): OutputResult => ({ ok: false, code, message, written });
  if (!overwrite)
    for (const t of targets) {
      try {
        await stat(t.path);
        return failed(
          "preview.output-exists",
          `'${t.path}' exists; pass overwrite:true to replace it (nothing was written)`,
        );
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT")
          return failed(
            "preview.output-failed",
            `cannot inspect '${t.path}': ${(e as Error).message} (nothing was written)`,
          );
      }
    }
  try {
    await mkdir(dir, { recursive: true });
  } catch (e) {
    return failed(
      "preview.output-failed",
      `could not create '${dir}': ${(e as Error).message}`,
    );
  }
  for (const t of targets) {
    try {
      await mkdir(dirname(t.path), { recursive: true });
      // "wx" creates exclusively: a destination another caller created after the preflight is
      // never replaced.
      await writeFile(t.path, Buffer.from(t.data, "base64"), {
        flag: overwrite ? "w" : "wx",
      });
      written.push(t.path);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      const partial = written.length
        ? ` Already created by this call: ${written.join(", ")}.`
        : " Nothing was created by this call.";
      return code === "EEXIST"
        ? failed(
            "preview.output-exists",
            `'${t.path}' already exists (created by another caller or process); it was left untouched. Pass overwrite:true to replace it.${partial}`,
          )
        : failed(
            "preview.output-failed",
            `could not write '${t.path}': ${(e as Error).message}.${partial}`,
          );
    }
  }
  return { ok: true, files: written };
}
