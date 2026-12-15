# FRESH appearance intent

Authoritative settings are the actual effects in model.json. This explains visual rationale, not a second parameter authority. Use existing operations and preserve seeds unless a verified correction requires a change.

- Interior floor: 60 cm muted alternating commercial tiles, localized mild foot-traffic wear; stockroom distinct concrete-like finish. Floor pattern is a coarse tonal representation, not physically raised grout.
- Front paving: 50 cm alternating tonal blocks with modest deterministic variation and entrance wear. Rear apron slightly more worn. Two local 1 cm planar regions contain 3 cm-wide seeded branching cracks; no physical cutting or depth changes. Broad surfaces use 10 cm appearance grids to avoid dense centimeter work.
- Exterior: 50 cm dark plinth retained; separate coarse plaster finish above with slight tonal variation and subtle base-corner wear. Maintained, not derelict. Openings never filled by appearance.
- Roof: subdued gray-green membrane, restrained recurring seam bands and localized wear, with real skylight and drainage openings.
- Branding: green fascia, cream FRESH wordmark, red/green produce emblem, small cream notice with simple graphic lines (not actual hours). Existing text/pattern operations; no bitmap assets.
- Merchandise: vivid but grouped label colors, independently stockable geometry. Do not scatter dirt or damage over packaging.

Surface effects are appearance-only and must preserve underlying geometry, alpha and depth. Coarse tile/seam bands are stylized at 32 px/m; do not inflate appearance into thick added geometry. Validate actual application, ordering and non-clipping using the existing pipeline; if overlapping finish regions or coarse/fine interaction does not yield intended result, correct specific authored regions or operations, not framework. Inspect native output via supported repository publication, not GUI automation or screenshots.

## Patch economy

The existing appearance implementation chooses the finest touching effect step for an entire cuboid face. The two paving slabs are each divided into five disjoint flush pieces; only the 140×120 cm front crack and 120×120 cm delivery crack pieces receive centimeter-resolution effects. The same coarse finish region targets all pieces in its original domain, preserving phase across boundaries. Plinth regions explicitly use 10 cm steps rather than the wall operation's default 1 cm exterior region. This is a source-level economy decision, not a framework modification or measured performance result. Verify seams, appearance and actual bounds in the ordinary resolve/publication run.
