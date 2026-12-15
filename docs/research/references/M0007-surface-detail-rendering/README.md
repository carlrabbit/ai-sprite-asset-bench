# M0007 — Surface-detail rendering investigation (accepted)

**Status:** complete / accepted by owner, 2026-12-15. **Decision:** candidate B is the initial production rendering mechanism, including generated native Blockbench textures. The spike implementation is disposable; this is durable research, not a production specification or a code merge.

## Provenance

Original investigation and A1 native-editor extension: [PR #11](https://github.com/carlrabbit/ai-sprite-asset-bench/pull/11), original planning baseline `bcff0c6`, original executed result `e2e1fa7`, A1 accepted evidence at `31d07e24ca0fb871fde3ef5bd75c246cd8b6b444`. Host: Windows 11, Blockbench 5.2.4, THREE r129, Intel UHD 620 / ANGLE D3D11. Planner reviewed actual code, structured evidence, screenshots and native model; did not independently rerun the host.

All six original and three A1 obligations were accepted. Preserve the data and artifacts below independently of the disposable branch. The historical reports describe executable experiments on that branch, not commands runnable from this research archive. Experimental implementation, runner, seams and tests are intentionally not promoted. Commit links are provenance only; the retained evidence does not depend on retaining the branch.

## Results and retained evidence

- [Offscreen comparative report](RESULTS.md), [structured results](results.json), [actual native-host offscreen previews](previews/).
- [Native interactive editor report](native-viewport/RESULTS.md), [structured results](native-viewport/viewport-results.json), [baseline](native-viewport/baseline-front.png), [front](native-viewport/detailed-front.png), [back](native-viewport/detailed-back.png), [oblique](native-viewport/detailed-oblique.png).
- [Self-contained inspection model](native-viewport/detailed-wall.bbmodel): 5 cuboids, three embedded PNG textures, no external paths. Detailed screenshots were captured after reopening this actual model.
- [Original planner experiment seed](planning/original-seed.md), [A1 seed](planning/A1-viewport-seed.md). Historical planning context; the follow-up production milestones must derive their own implementation contracts.

The 4 × 3 m test wall consists of four merged wall cuboids plus a foreground sign (five cuboids total); a real opening and 400 × 300 centimeter appearance cells discriminate placement, seam continuity and occlusion. All three candidates (A procedural fragment evaluation, B CPU-generated data texture, C ordered exact-depth passes) matched the analytic color/depth oracle in the prescribed cases with unchanged depth, coverage, crop, physical geometry and publication partitions. Reverse order changed 1,000 overlap pixels; the intentionally depth-disabled C control corrupted 10,000 foreground pixels. Actual low-resolution sampling of the stepped 1 cm crack hit 9/36/360 pixels at 16/32/100 px/m; no filter was tested. The experiment is small, not a performance benchmark.

A1 mapped one generated opaque 400 × 300 native texture onto the four front faces with UV intervals derived from actual cuboid bounds in the 16 × 16 project UV domain. It retained the original base material in untouched cells and other faces, used no geometry overlays, and needed no orientation reversal for the tested front plane. Native save/reopen preserved texture, samples, physical bounds and face assignments (small UV JSON rounding); the model is 11,944 bytes. Native viewport captures show a continuous pattern, preserved opening and correct sign occlusion. Native lighting differs from offscreen lighting; absolute color parity is not established.

## Accepted initial approach

Use TypeScript to compose deterministic, ordered metric appearance cells. The logical representation is independent of geometry, textures and output resolution. Materialize renderer-owned derived data where needed; use an in-memory generated texture and the existing shared color shader for offscreen preview/production before lighting. For ordinary native-editor inspection, derive an opaque appearance texture (flatten inherit against the owning base material) and map it to the relevant native faces by physical surface coordinates. The two consumers share logical appearance data, not necessarily the same texture bytes or lighting implementation. No maintained bitmap source files, general cross-resolution editing, extra physical skin, dedicated detail geometry or depth channel changes.

A remains a potential future optimization; C is not selected (extra passes and exact-depth tie/ownership risk). B is selected for authoring/reuse and integration simplicity, not a demonstrated speed advantage. Preserve the existing depth/coverage and partition publication contract. No assumption of generic mapping across all orientations, arbitrary animated surfaces or multiple simultaneous owners from this one fixture.

Production planning must resolve region ownership, effect/cell contracts, preparation versus render evaluation, texture budgets, lifetime and caching across views/frames/instances, generated native UV mapping and sampling/filtering. In particular allocate/upload resources inside guaranteed cleanup scopes; first-use shader overhead was not independently isolated as compilation time, and the spike regenerated identical texture data per view. No new spike is required solely for these known production design tasks. Wider GPU/driver compatibility and scale remain unverified. The approved research direction must be promoted into operative specifications during implementation planning.

**Closeout:** M0007 is complete as a research investigation. Do not merge the spike branch. The historical milestone index on the spike is marked done; when integrating the research and planning the next milestones on main, reconcile the official milestone history to record M0007 as completed research, not delivered production functionality.
