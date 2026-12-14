// Native names that carry source identity. Blockbench keeps names through save/reopen, so these
// make source-to-native identity inspectable on a reopened file. `/`, `@`, `:` and `#` cannot occur
// in DSL identifiers, so the encodings are unambiguous: the instance is everything before the
// first `/`.

export const names = {
  /** Instance frame group. */
  frame: (instance: string): string => instance,
  bone: (instance: string, bone: string): string => `${instance}/${bone}`,
  anchor: (instance: string, anchor: string): string =>
    `${instance}/@${anchor}`,
  controller: (instance: string, chain: string): string =>
    `${instance}/ik:${chain}`,
  pole: (instance: string, chain: string): string =>
    `${instance}/pole:${chain}`,
  /** `<instance>/<partition id>:<part>#<box index>`; the partition id is `layer` or `layer/sublayer`. */
  cube: (
    instance: string,
    partition: string,
    part: string,
    index: number,
  ): string => `${instance}/${partition}:${part}#${index}`,
  /** Native collection for one instance-qualified render partition: `<instance>:<partition id>@<priority>`. */
  collection: (instance: string, partition: string, priority: number): string =>
    `${instance}:${partition}@${priority}`,
  material: (id: string): string => `mat:${id}`,
};
