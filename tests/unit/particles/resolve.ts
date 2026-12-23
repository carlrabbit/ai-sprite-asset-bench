// Resolution of tracked and inline particle sources for the pure tests.
import { join } from "node:path";
import {
  type ResolvedParticles,
  resolveParticleDefinitions,
  resolveParticles,
} from "../../../src/author/particle-resolve";
import type {
  ParticleEffectRef,
  ParticleProfileDef,
  ParticleVisualRef,
} from "../../../src/author/particles";

export const ROOT = join(import.meta.dir, "..", "..", "..");

export const inline = (
  target: ParticleEffectRef | ParticleVisualRef,
  profile: ParticleProfileDef,
): ResolvedParticles =>
  resolveParticleDefinitions(target, profile, {
    locate: () => "workspace/inline.ts",
    generated: "workspace/inline.ts",
  });

export const tracked = (source: string, profile?: string): ResolvedParticles =>
  resolveParticles({
    workspace: ROOT,
    source,
    ...(profile ? { profile } : {}),
    cwd: ROOT,
    library: join(ROOT, "library"),
  });
