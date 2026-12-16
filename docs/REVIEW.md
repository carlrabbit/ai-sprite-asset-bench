# Reviewing an asset

Review the source and the rendered result together. Do the cheap checks first.

## Source

1. Can you tell from the module what the object is, and where to change its main dimensions and materials?
2. Is each component defined once, with a logical key?
3. Are resolution, views and lighting only in production profiles?
4. Would the asset folder still work if copied to another production?

## Checks without the editor

- `resolve` (physical models) or `validate` (MCP): no errors, and read the warnings. Look at occupied size, components, partitions (name, priority, contributing components) and any placement `explanation`. Check whether default groups and preserved child groups are deliberate; when reviewing placement, distinguish proven extent/lattice limits from observed rejection events and seeded exhaustion.
- `inspect --region` / `--profile`: regions, anchors and support faces are where you expect them.
- `describe` / `compatible`: parameters and defaults read as intended.

## Rendered result

Judge surface appearance from `preview` or produced images only: the editor viewport and `.bbmodel` files show base materials.

- Preview `mode: "orientation"` first (front, left, back, right) and check the silhouette, proportions, which side faces +Z and that nothing floats or interpenetrates unintentionally.
- Then preview the production profile you will ship. Check that small features survive at that scale, that colors separate adjacent parts and that layer priorities are right.
- For motion, preview several times across the clip (`times`), and `evaluate` to read warnings for unreachable targets.
- Produce a package only after the previews look right; inspect the manifest layers.

Fix the source and repeat. Do not edit generated `.bbmodel` files: they are derived artifacts.
