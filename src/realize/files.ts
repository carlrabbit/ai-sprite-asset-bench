// Turn picked workspace files into a source snapshot whose keys are paths relative to the folder
// the files share, so explicit relative imports between them resolve. Pure.

export interface PickedFile {
  readonly name: string;
  readonly path?: string;
  readonly content: unknown;
}

export function snapshotFromFiles(
  files: readonly PickedFile[],
): Record<string, string> {
  const paths = files.map((f) => (f.path ?? f.name).replace(/\\/g, "/"));
  const dirs = paths.map((p) => p.slice(0, p.lastIndexOf("/") + 1));
  let common = dirs[0] ?? "";
  for (const d of dirs) {
    while (common && !d.startsWith(common))
      common = common.slice(0, common.lastIndexOf("/", common.length - 2) + 1);
  }
  const snapshot: Record<string, string> = {};
  files.forEach((f, i) => {
    snapshot[(paths[i] as string).slice(common.length)] = String(f.content);
  });
  return snapshot;
}
