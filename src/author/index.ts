// The public authoring API: `import { ... } from "ai-sprite-asset-bench/author"`.
// Sources are ordinary trusted TypeScript evaluated by Bun; they never run in the editor.

export * from "./analysis";
export {
  bundleOf,
  definitionsIn,
  mergeBundles,
  physicalAssetsIn,
} from "./bundle";
export {
  bool,
  type ConfigInput,
  type ConfigOf,
  choice,
  type Descriptor,
  integer,
  list,
  number,
  object,
  reference,
  type Schema,
  seed,
  string,
} from "./config";
export * from "./motion";
export { generatedDefinitions } from "./origin";
export * from "./particles";
export * from "./physical";
export * from "./retarget";
export * from "./values";
