# Exterior model contracts — M0010

Manifest-schema seeds outside the active library; promote each into library/model/<name>/manifest.json with source.json, then regenerate the catalog. Fixed dimensions W×H×D in cm, local min [0,0,0], +Y up, +Z front. No added general operations. Physical details independently 1/10 cm; keep actual occupied bounds and any conservative envelope within promised extents. Geometry and model-local appearance are implementer-owned.

| Model | Size | Contract |
|---|---|---|
| bench | 160×85×55 | Timber slats, dark steel legs and back, front +Z, seat top Y=45; usable seated domain above seat. |
| planter | 80×55×50 | Rectangular gray concrete planter, open top, real soil surface at Y=45, outer walls 5 cm. |
| shrub | 30×55×30 | Compact multi-stem broadleaf shrub, three green shades in irregular canopy masses; no planter included. |
| waste_bin | 50×95×50 | Dark green rectangular street bin, recessed opening beneath rain cap, darker base. |
| pallet | 120×15×80 | Wooden delivery pallet with slats, runners and fork gaps; flat top Y=15, supported cargo region. |

Bench: seat surface Y=45, slats and backrest; seating_volume kind box, min [10,45,10], size [140,40,35] (ordinary XYZ, no support flag), keep unobstructed. Warm timber #B29A73 and dark metal #414B49. Planter: actual 5 cm concrete walls and soil to Y=45; expose soil kind box role growing_volume position [5,45,45], rotation [3,0,0], size [70,40,65], support true. Keep walls/rim outside the soil volume. Concrete #8D8D80, soil #665540. Shrub: independent root base touches Y=0, maximum 30×55×30, canopy colors #557047, #78935B, #3F593A; two specimens fit on the soil with spacing. Bin: #315C46 with dark opening and #414B49 trim, no person. Pallet: actual flat top at Y=15, expose cargo kind box role storage_volume, position [0,15,80], rotation [3,0,0], size [120,80,60], support true. Matching top face role support_face. Support each placed carton on actual slats; gaps must be smaller than the carton footprint and not cause unstable support. No embedded cargo.

Bench, planter with two separately placed shrubs, waste bin and pallet remain in site. Three reused merchandise-family shipping cartons are separately placed in stock. No props cross entrance/delivery access reservations; all are within existing pavement/apron. No street scene, vehicle or additional environment systems.
