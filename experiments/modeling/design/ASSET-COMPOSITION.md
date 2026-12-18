# Experimental architectural decomposition

Think in physical components: foundation/floor; permanent shell and interior walls; openings and doors; facade/signage/awnings; roof/parapets; roof equipment; interior fixtures; independent exterior props; localized wear. Divide complex geometry into named, tightly bounded parts at suitable densities. Use reusable geometry or assets where beneficial.

Modeling groups and render partitions are distinct. Fixed parts can share a semantic layer; roof, doors and separately interactive/reusable objects may warrant independent layers or assets. The model owns the intended separation. Use compatible appearances (e.g. roof removed by an appearance variant) or compositions for preview configurations. Preserve the same root and footprint. Do not invent a runtime layer system or implement production features during this experiment.

Interior must actually exist behind removable roof; openings should be physically represented rather than painted onto a solid shell. Door pivots and anchors are useful only where the experiment benefits. Do not require animation for this static first shop.
