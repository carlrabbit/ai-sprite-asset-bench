/**
 * Named real-host scenario groups and their selection. Names are engineering selections for
 * running part of the host suite, not product commands. Pure: no editor, no filesystem.
 */
export const GROUP_NAMES = [
  "geometry",
  "rig",
  "pose",
  "appearance",
  "composition",
  "persistence",
  "lifecycle",
  "example",
  "preview",
  "cli",
  "motion",
  "production",
  "authoring",
  "articulation",
  "oriented",
  "rotation",
  "particles",
  "spatial",
  "continuity",
  "terrain",
  "compatibility",
] as const;
export type GroupName = (typeof GROUP_NAMES)[number];

/**
 * Selected groups from command-line words and/or a comma/space separated list (environment).
 * No selector means every group. An unknown name, or a selector that selects nothing, is an
 * error so a typo can never produce a vacuous pass.
 */
export function parseSelection(
  words: readonly string[],
  env?: string,
): GroupName[] {
  const requested = [...words, ...(env ?? "").split(/[\s,]+/)]
    .map((w) => w.trim())
    .filter((w) => w.length > 0);
  if (requested.length === 0) return [...GROUP_NAMES];
  const unknown = requested.filter(
    (w) => !(GROUP_NAMES as readonly string[]).includes(w),
  );
  if (unknown.length > 0) {
    throw new Error(
      `unknown Blockbench scenario group(s): ${unknown.join(", ")}. Available: ${GROUP_NAMES.join(", ")}`,
    );
  }
  // Keep the canonical order and drop duplicates.
  return GROUP_NAMES.filter((g) => requested.includes(g));
}
