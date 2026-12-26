// Assembly of selected sources into one realizable scene: every physical asset the sources export
// or instance is authored on its own (same compiler, lowering and appearance preparation as a
// single model), then its declarations and its appearance extension are merged with the source
// declarations. Appearance layer ids are renamed per asset, so assets never share a layer.

import type { BundleOptions } from "../author/bundle";
import {
  mergeBundles,
  physicalAssetId,
  physicalAssetsIn,
  physicalSource,
} from "../author/bundle";
import type { PhysicalAssetDef } from "../author/values";
import { compileBundle } from "../domain";
import type { Bundle } from "../domain/declarations";
import { type Authored, author } from "./asset";
import type { ProductionOptions } from "./lower";
import type { LoadedRegistry } from "./registry";
import { AuthoringError, type Diagnostic } from "./types";
import type { AuthoringWire } from "./wire";

export interface SceneRequest {
  /** Declarations of the selected definition sources. */
  readonly bundles: readonly Bundle[];
  /** Physical assets the sources export or instance. */
  readonly physical: readonly PhysicalAssetDef[];
  readonly locate?: BundleOptions["locate"];
  readonly production?: Omit<ProductionOptions, "sources">;
}

export interface Scene {
  readonly bundle: Bundle;
  readonly wire: AuthoringWire | null;
  readonly assets: readonly Authored[];
  readonly diagnostics: readonly Diagnostic[];
}

/**
 * One entry per physical asset. An asset's identity is its source-qualified id, so modules may
 * reuse local keys; two different definitions with the same id cannot both be declared.
 */
export function distinctPhysical(
  defs: readonly PhysicalAssetDef[],
  locate?: BundleOptions["locate"],
): PhysicalAssetDef[] {
  const out = new Map<string, PhysicalAssetDef>();
  for (const d of defs) {
    const id = physicalAssetId(d, locate);
    const have = out.get(id);
    if (have && have !== d)
      throw new AuthoringError(
        "source.conflicting-key",
        `two different physical assets are both '${id}'; give the assets of one source distinct keys`,
      );
    out.set(id, d);
  }
  return [...out.values()];
}

export function authorPhysical(
  reg: LoadedRegistry,
  def: PhysicalAssetDef,
  options: Pick<SceneRequest, "locate" | "production"> = {},
): Authored {
  if (!def.rig && (def.bindings || def.anchors))
    throw new AuthoringError(
      "articulation.no-rig",
      `physical asset '${def.key}' binds components or anchors but names no rig`,
      def.key,
    );
  return author(reg, {
    use: def.model,
    name: def.key,
    source: physicalSource(def, options.locate),
    ...(options.locate ? { locate: options.locate } : {}),
    ...(def.parameters ? { parameters: def.parameters } : {}),
    ...(def.variant ? { variant: def.variant } : {}),
    ...(def.compatibility ? { compatibility: def.compatibility } : {}),
    ...(options.production ? { production: options.production } : {}),
    ...(def.rig
      ? {
          articulation: {
            rig: def.rig,
            ...(def.bindings ? { bindings: def.bindings } : {}),
            ...(def.anchors ? { anchors: def.anchors } : {}),
            ...(options.locate ? { locate: options.locate } : {}),
          },
        }
      : {}),
  });
}

/** One appearance extension for several assets; each asset's layer ids get their own prefix. */
export function mergeWires(
  wires: readonly (AuthoringWire | null)[],
): AuthoringWire | null {
  const present = wires.filter((w): w is AuthoringWire => w !== null);
  if (present.length === 0) return null;
  if (present.length === 1) return present[0] as AuthoringWire;
  return {
    version: (present[0] as AuthoringWire).version,
    layers: present.flatMap((w, n) =>
      w.layers.map((l) => ({ ...l, id: `a${n}_${l.id}` })),
    ),
    bindings: present.flatMap((w, n) =>
      w.bindings.map((b) => ({
        ...b,
        layers: b.layers.map((m) => ({ ...m, layer: `a${n}_${m.layer}` })),
      })),
    ),
  };
}

export function assembleScene(reg: LoadedRegistry, req: SceneRequest): Scene {
  const assets = distinctPhysical(req.physical, req.locate).map((d) =>
    authorPhysical(reg, d, req),
  );
  const bundle = mergeBundles([
    ...assets.map((a) => a.lowered.bundle),
    ...req.bundles,
  ]);
  const compiled = compileBundle(bundle);
  if (!compiled.ok)
    throw new AuthoringError(
      "scene.invalid",
      `the selected declarations were rejected: ${compiled.diagnostics
        .slice(0, 5)
        .map((d) => `${d.code}: ${d.message}`)
        .join("; ")}`,
    );
  return {
    bundle,
    wire: mergeWires(assets.map((a) => a.wire)),
    assets,
    diagnostics: assets.flatMap((a) => a.diagnostics),
  };
}

export { physicalAssetsIn };
