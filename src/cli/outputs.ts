// Published output files: preflight for a clear early answer, exclusive creation as the actual
// safety boundary. Nothing another caller created is replaced unless overwrite is explicitly
// authorized, and nothing is ever rolled back or deleted.

import { constants } from "node:fs";
import { copyFile, mkdir, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export interface OutputTarget {
  readonly path: string;
  /** Staged file holding the bytes to publish. */
  readonly source: string;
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
          `'${t.path}' already exists; pass --overwrite to replace it (nothing was written)`,
        );
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT")
          return failed(
            "preview.output-failed",
            `cannot inspect '${t.path}': ${(e as Error).message} (nothing was written)`,
          );
      }
    }
  for (const t of targets) {
    try {
      await mkdir(dirname(t.path), { recursive: true });
      // exclusive: a destination another caller created after the preflight is never replaced
      await copyFile(t.source, t.path, overwrite ? 0 : constants.COPYFILE_EXCL);
      written.push(t.path);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      const partial = written.length
        ? ` Already created by this call: ${written.join(", ")}.`
        : " Nothing was created by this call.";
      return code === "EEXIST"
        ? failed(
            "preview.output-exists",
            `'${t.path}' already exists (created by another caller or process); it was left untouched. Pass --overwrite to replace it.${partial}`,
          )
        : failed(
            "preview.output-failed",
            `could not write '${t.path}': ${(e as Error).message}.${partial}`,
          );
    }
  }
  return { ok: true, files: written };
}

export type NewFileResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: "evaluate.output-exists" | "evaluate.output-failed";
      readonly message: string;
    };

/** Create a new file (and its folders); an existing one is never touched. */
export async function writeNewFile(
  path: string,
  text: string,
): Promise<NewFileResult> {
  const failed = (e: unknown): NewFileResult => ({
    ok: false,
    code: "evaluate.output-failed",
    message: `could not write '${path}': ${(e as Error).message}`,
  });
  try {
    // a file in the way of a folder is a failure, not an existing result
    await mkdir(dirname(path), { recursive: true });
  } catch (e) {
    return failed(e);
  }
  try {
    await writeFile(path, text, { flag: "wx" });
    return { ok: true };
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EEXIST"
      ? {
          ok: false,
          code: "evaluate.output-exists",
          message: `'${path}' already exists; it was left untouched`,
        }
      : failed(e);
  }
}
