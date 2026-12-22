# Modeling guidance

Use the workbench to describe physical intent, not to simulate a manual editor. This guide applies equally to implementer-only and planner-led production; select the appropriate [task prompt](prompts/README.md). [Physical semantics](specs/physical-authoring.md) and [API](API.md) define the supported contract. Ordinary TypeScript, including asset-local code, is allowed. The following choices are about lifetime quality, not syntactic compliance.

## Start with the object and its interfaces

Work from large to small: identify function, physical dimensions, canonical +Z front/+Y up, occupied geometry, allocated envelope, important openings, clearances, support surfaces, attachment frames and independent render groups. Then choose components, materials and meaningful finer details. Distinguish an empty volume reserved for goods from the actual occupied goods; a wall opening alone does not establish a traversable doorway. Verify actual authored constraints, not a generalized collision or physics policy.

Before inventing a model or algorithm, use the [library discovery and contribution guide](../library/README.md): look at the catalog, relevant manifest and source, using `discover`, `describe`, `compatible` or repository equivalents. Check actual region roles, dimensions and parameters rather than assuming a category guarantees compatibility. Reuse construction, selection, placement and detailing operations where they express the intent; ordinary custom code is appropriate when no suitable capability exists or the alternative is materially clearer. Capture consequential reasons for a new approach, not a comparison essay for every component. Repeated genuine gaps can inform later framework planning; a production task does not authorize framework redesign.

## Choose a representation that communicates the shape

| Physical intent | Preferred starting point |
|---|---|
| Fixed stepped or irregular outline | Direct spatial slice map with meaningful material tokens |
| Regular solid or repeated pattern | Box pieces, fill/remove/mirror/repeat, existing construction |
| Configurable geometry with derived positions | Local typed function, explicit dimensions and arithmetic |
| Repeated items on a defined surface | Named region, candidate selection and supported placement |
| Printed color, fading, wear, surface motif | Ordered planar effects, independent of geometry |

These are starting points, not mandates. For example, a rectangular carton does not need a large text map; a stepped can outline should not require reverse-engineering a generic family-specific cuboid generator when a readable map conveys the shape. Give stable logical keys, choose meaningful 100/10/1 cm cells per geometry, and mix resolutions deliberately. Place model-local constants where a subsequent author can find them. Avoid generated repetitive source or incidental shared builders solely because writing them once is convenient.

## Fidelity belongs to the reusable, not the camera

Choose the physical and appearance fidelity from the object and intended design. At 32 px/m a 9 cm can is only about 2.9 pixels wide before projection. That does not justify removing its meaningful printed label from a general reusable. Another consumer can render the same can individually at a higher density or different angle. It also does not require microscopic text, maximal detail or every possible future feature. Explain meaningful simplifications by intrinsic design or an explicit production-local choice, not today's output scale. Profiles own views, pixels/meter, lighting, sampling and channels.

Keep geometry, base materials and surface effects separate. Slots identify actual material roles even when colors coincide. Use regions and effects for labels, patterns, cracks and wear; do not subdivide a solid merely to print a color motif. A raised handle, embossed ridge or real material boundary may legitimately require geometry. Check actual effect targeting, cell scale, orientation and authored overlap order. Configure two instances independently where reuse requires it. Native viewport and .bbmodel show base materials only; inspect full appearance through source-based preview or production.

## Configuration and dependency ownership

A reusable has one authoritative typed parameter contract. Parameterize genuinely intended variation, not every dimension just because it is possible. Fixed model dimensions and derived bounds need not be parameters. Keep classification, descriptive properties, invocation-local design intent, technical interface promises and derived facts distinct.

Place an asset's manifest, model, geometry, appearance and local helpers together as appropriate. Start with one local configuration type; promote it to the narrowest meaningful parent only when several definitions genuinely share it. A fixed window and an opening window may have different contracts; do not force a universal schema. Intentional shared material/algorithm/library dependencies are valuable. Portability means moving the selected asset or group plus its intentional dependency closure, not a requirement to duplicate common code or eliminate imports. Avoid one multi-family source that must be dissected to transfer a can or that changes unrelated fixtures when a label changes. Historical [FRESH retrospectives](research/fresh-production-authoring-retrospectives.md) document this problem.

## Compose rather than repeat

Compose component uses and exact descriptive frames. Attach to named regions/anchors instead of reproducing their coordinates. On designated support, omitted candidate orientations stand on the support facing its front; walls and ceilings follow their support normal. Use explicit orientations when genuinely intended, including arbitrary Euler rotations. Resolve shared detail on locally aligned faces before rotating the assembly; independently tilted faces need their own aligned detail regions. Use selection/placement with explicit seeds for repeatable populations. Inspect actual resolved fit and placement explanations before changing dimensions; a failed heuristic search does not prove that no arrangement fits.

Name partitions for local meaning (`structure`, `contents`); parent mappings/collapse express desired independent sprite groups. Locally structured children expose their effective default (`main` when unnamed); unstructured children's unassigned geometry inherits the containing default. Population groups are per declaration and configured candidate, not per item. Inspect final group names and priority, not raw global name conventions.

## Representative workflows and counterexamples

- [Drink can geometry](../library/model/drink_can/geometry.ts) is a 9×12×9 cm stepped slice map with 1 cm cells. The [model](../library/model/drink_can/model.ts) binds separate body and metal slots, a label panel and maker's mark through independent surface regions. Good: the outline and print can change independently. Bad: the historical FRESH can uses physical label pieces/subdivision and shared family logic for a surface motif; the initial low-resolution preview was treated as justification for omitting meaningful detail. This is a choice to scrutinize, not a claim that every colored cuboid is wrong.
- [Window frame](../library/model/window_frame/model.ts) uses meaningful width/height/profile dimensions to calculate the pieces and exposed opening; a local typed function is appropriate. Good: changing width updates the opening. Bad: requiring every fixed neighboring model to share a generic parametric builder or keeping opening coordinates independent of the configured frame.
- [Shelf display](../examples/shelf_display/display.ts) places two configured cans on a 20×10×15 cm support volume with a named frame, selected candidates and gap, without authoring each item position. Good: composition relies on real interfaces and actual fit. Bad: shrinking a too-tall candidate silently or assuming it fits because its category is correct.

```sh
bun run asset -- describe model.container.drink_can
bun run asset -- resolve --use model.window.frame --param width_cm=240
bun run asset -- resolve --spec examples/shelf_display/display.ts --detail
```

These are existing runnable sources, not new example implementations. Use targeted resolution/inspection and representative detail/assembly output according to [review guidance](REVIEW.md); no exhaustive visual-analysis or repeated test suite requirement.

## Rigged and animated assets

+Z front, +Y up, anatomical left +X. Joint positions belong to the rig; a geometry replacement should not inadvertently move a joint. Author reusable motion against the rig contract; re-check actual reach and important poses across intended proportions. Native Blockbench evaluates transforms and IK; use the existing time evaluator and offscreen preview/production, not manual native edits.

## Articulated assets and motion

Keep physical geometry, concrete rig, exact rig contract and reusable motion distinct. Bind component subtrees explicitly and expose meaningful frame anchors; use ordinary TypeScript motion helpers for phase, easing and trajectories. Verify actual evaluated joint/anchor samples before rendering; use compact APNGs for qualitative review. See [API](API.md#motion), [reference sources](../productions/motion_reference/) and [review guidance](REVIEW.md).

For motion design, locomotion, mechanical articulation, oriented interactions and retargeting, use [Animation authoring](ANIMATION.md).
