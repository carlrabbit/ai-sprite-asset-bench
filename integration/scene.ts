// Scenes of the tracked reference sources, assembled by the same selection and authoring code the
// CLI and the MCP server use.

import { join } from "node:path";
import {
  type ResolvedParticles,
  resolveParticles,
} from "../src/author/particle-resolve";
import { selectDefinitions } from "../src/author/select";
import { loadRegistry } from "../src/authoring/registry";
import { assembleScene, type Scene } from "../src/authoring/scene";
import { DiskSource, diskImporter } from "../src/cli/disk";
import { ROOT } from "./host";

const LIBRARY = join(ROOT, "library");

export function sceneOf(sources: readonly string[]): Scene {
  const registry = loadRegistry(new DiskSource(LIBRARY), diskImporter(LIBRARY));
  const selected = selectDefinitions(
    ROOT,
    sources.map((s) => join(ROOT, s)),
    ROOT,
    "workspace/",
    LIBRARY,
  );
  return assembleScene(registry, {
    bundles: selected.bundles,
    physical: selected.physical,
    locate: selected.locate,
  });
}

/** A tracked particle source resolved as the CLI would, with the scene of its physical context. */
export function particlesOf(
  source: string,
  profile: string,
): ResolvedParticles & { readonly scene: Scene | null } {
  const resolved = resolveParticles({
    workspace: ROOT,
    source,
    profile,
    cwd: ROOT,
    library: LIBRARY,
  });
  const context = resolved.context;
  if (!context) return { ...resolved, scene: null };
  const registry = loadRegistry(new DiskSource(LIBRARY), diskImporter(LIBRARY));
  return {
    ...resolved,
    scene: assembleScene(registry, {
      bundles: [...context.bundles],
      physical: [...context.physical],
      locate: context.locate,
    }),
  };
}
