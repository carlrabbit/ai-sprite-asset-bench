import articulatedCharacter from "../../../docs/examples/articulated-character.md" with {
  type: "text",
};

/**
 * The five documents of the worked example, extracted from the documentation page itself
 * (the `## n. ... — file.voxel` headings followed by a text fence), so the documented example
 * and the executable example can never drift apart. Shared by unit and real-host tests.
 */
export function exampleDocuments(): Record<string, string> {
  const files: Record<string, string> = {};
  const re = /^## .* — (\S+\.voxel)[ \t]*\r?\n\r?\n```text\r?\n([\s\S]*?)```/gm;
  for (const m of articulatedCharacter.matchAll(re))
    files[m[1] as string] = m[2] as string;
  return files;
}
