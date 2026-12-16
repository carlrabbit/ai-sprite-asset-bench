# DSL grammar

**M0011 transition:** historical grammar for the M0008 baseline, not target authority or a compatibility requirement. See [TypeScript authoring contract](typescript-authoring.md). Retain domain capabilities, remove custom source grammar from current authoring at delivery.

**Status:** authoritative planning baseline, 2026-12-13. See [semantics](dsl-semantics.md). Implemented by `src/dsl` (M0002); see the [DSL guide](../DSL.md).

## Lexical and structural conventions

UTF-8 text. Accept LF and CRLF, including a final line without a newline. Four spaces per nesting level; tabs in indentation are invalid. Blank lines and comment-only lines do not change indentation. A nesting increase is exactly one level and occurs only after a block header. Dedents close blocks. Leading indentation is not voxel data. Trailing whitespace outside quoted strings is insignificant. Map rows are raw contiguous symbols after indentation; no embedded whitespace. A comment beginning with // outside a string ends a line; it cannot be part of a map symbol. Keywords are lowercase and case-sensitive. Identifiers are case-sensitive ASCII letters/underscore followed by letters/digits/underscore; keywords are contextual: identifier slots may use a keyword spelling when the surrounding production disambiguates it (the literal none is reserved as the parent sentinel). Palette symbols are separate: one ASCII letter or digit, or reserved empty symbol dot. Hex colors are # followed by exactly six hexadecimal digits (RGB). Strings are double-quoted, with JSON-style escapes. No multiline strings. Numbers are signed decimal integers or decimals (digits required before decimal point); finite only. No scientific notation, arithmetic expressions or implicit unit suffixes. Booleans are true/false. Ranges are inclusive. Paths are quoted strings with slash-separated relative paths.

## Grammar notation

EBNF below describes logical lines after scanning. NL is a logical newline, INDENT/DEDENT are structural tokens, EOF ends the document. Quoted tokens are literal; unquoted names are productions; parentheses group, brackets optional, braces repeat zero or more, pipe alternatives. A block always contains at least one child. The scanner preserves raw map rows in slice context. Whitespace separates tokens except qualified names, colors, parameter references and ranges. Terminal string/id/number/integer/color/symbol/maprow follow lexical conventions above. Contextual scalar substitutions are restricted to geometry as defined below. Structural grammar is intentionally line-oriented; no generated parser is needed.

```ebnf
document      = { import | declaration } EOF ;
import        = "import" string "as" id NL ;
declaration   = material | palette | geometry | contract | rig
              | appearance | asset | pose | animation | composition | production ;
ref           = id [ "." id ] ;
anchorRef     = id "." id ;
integerRange  = integer [ ".." integer ] ;
timeRange     = number ".." number ;
vec           = number number number ;
bool          = "true" | "false" ;
axis          = "x" | "y" | "z" ;
space         = "local" | "asset" | "composition" ;
interp        = "linear" | "step" ;
material      = "material" id NL INDENT "color" color NL DEDENT ;
palette       = "palette" id NL INDENT paletteEntry { paletteEntry } DEDENT ;
paletteEntry  = symbol (ref | color) NL ;

geometry      = "geometry" id NL INDENT geomField { geomField } DEDENT ;
geomField     = "size" ivec NL | "density" nval NL | "origin" gvec NL
              | parameters | "palette" ref NL | inlinePalette
              | geometryUse | operation ;
parameters    = "parameters" NL INDENT parameter { parameter } DEDENT ;
parameter     = id ("integer" | "number" | "material") NL ;
param         = "$" id ;
ival          = integer | param ;
nval          = number | param ;
mval          = ref | param ;
ivec          = ival ival ival ;
gvec          = nval nval nval ;
region        = "from" ivec "to" ivec ;
inlinePalette = "palette" NL INDENT localEntry { localEntry } DEDENT ;
localEntry    = symbol (mval | color) NL ;
geometryUse   = "use" ref NL [ INDENT binding { binding } DEDENT ] ;
binding       = id (number | ref) NL ;
operation     = "fill" mval ("all" | region) NL
              | "point" mval "at" ivec NL
              | "remove" ("all" | region) NL
              | "replace" mval "with" mval ("all" | region) NL
              | "include" ref "at" ivec NL
              | "repeat" region "offset" ivec "count" ival NL
              | "mirror" region "across" axis "at" nval NL
              | slices ;
slices        = "slices" axis NL INDENT slice { slice } DEDENT ;
slice         = integerRange NL INDENT maprow NL { maprow NL } DEDENT ;

contract      = "rig_contract" id NL INDENT contractItem { contractItem } DEDENT ;
contractItem  = "bone" id "parent" (id | "none") NL
              | "anchor" id "on" id NL
              | "ik" id "root" id "end" id NL ;
rig           = "rig" id NL INDENT "contract" ref NL rigItem { rigItem } DEDENT ;
rigItem       = "bone" id NL INDENT transform { transform } DEDENT
              | "anchor" id NL INDENT transform { transform } DEDENT
              | "ik" id NL INDENT "pole" vec NL DEDENT ;
transform     = "position" vec NL | "rotation" vec NL ;

appearance    = "appearance" id NL INDENT appearanceItem { appearanceItem } DEDENT ;
appearanceItem= "rig" ref NL | "based_on" ref NL
              | layer | "replace" layer | "remove" "layer" id NL ;
layer         = "layer" id NL INDENT "priority" integer NL
                layerItem { layerItem } DEDENT ;
layerItem     = part | sublayer ;
sublayer      = "sublayer" id NL INDENT part { part } DEDENT ;
part          = "part" id NL INDENT "geometry" ref NL "attach" id NL
                { transform } DEDENT ;
asset         = "asset" id NL INDENT "appearance" ref NL { bounds } DEDENT ;
bounds        = ("bounds" | "footprint") "from" vec "to" vec NL ;

pose          = "pose" id NL INDENT "contract" ref NL poseItem { poseItem } DEDENT ;
poseItem      = "rotate" id vec NL | "translate" id vec NL
              | "target" id "space" space "position" vec NL ;
animation     = "animation" id NL INDENT "contract" ref NL
                "duration" number NL "loop" bool NL { animationItem } DEDENT ;
animationItem = "pose" ref NL | vectorTrack | targetTrack
              | "event" "at" number id [ string ] NL ;
vectorTrack   = ("rotate" | "translate") id NL INDENT
                [ "interpolation" interp NL ] key { key } DEDENT ;
targetTrack   = "target" id "space" space NL INDENT
                [ "interpolation" interp NL ] key { key } DEDENT ;
key           = "at" number vec NL ;

composition   = "composition" id NL INDENT { compositionField }
                instance { instance | constraint } DEDENT ;
compositionField = "duration" number NL ;
instance      = "instance" id NL INDENT "asset" ref NL
                { transform | "pose" ref NL | "play" ref "at" number NL
                | "align" id "to" anchorRef NL } DEDENT ;
constraint    = "follow" anchorRef "to" anchorRef "during" timeRange NL
              | "plant" anchorRef "during" timeRange NL ;

production    = "production" id NL INDENT productionField
                { productionField } DEDENT ;
productionField = "projection" "orthographic" NL | "elevation" number NL
                | "directions" integer NL | views | "pixels_per_unit" number NL
                | "fps" number NL | "depth_range" number number NL
                | "ambient" number NL | "lighting_space" lightingSpace NL
                | "light" "direction" vec "intensity" number NL
                | "channels" NL INDENT channel NL { channel NL } DEDENT ;
views         = "views" NL INDENT view { view } DEDENT ;
view          = id number NL ;
lightingSpace = "world" | "asset" | "camera" ;
channel       = "color" | "depth" ;
```

In follow/plant the first anchorRef is an instance-qualified **IK chain name**, not an anchor; the second (follow only) is an instance-qualified anchor. Their shared lexical shape does not imply the same semantic type.

## Declaration cardinality and defaults

The grammar intentionally admits repeated field lines where the semantic rules give clearer diagnostics than a positional grammar. Required fields must occur exactly once; optional singleton fields at most once. Except where order is explicitly in the grammar, singleton fields may appear in any order. Distinct named members and tracks are unique in their scope.

- Concrete geometry: size and density required, origin optional (zero), one optional shared or inline palette; operations in source order. Template geometry has parameters; an instantiated geometry has one use block with bindings, and no competing size/density/palette/origin/operations. Parameters and use are mutually exclusive. Geometry definitions may contain no operations (empty volume). Includes reference concrete geometry, not an unbound template.
- Contract: one root, unique bones/anchors/chains; rig supplies each contract bone, anchor and chain exactly once. Bone and anchor position required, rotation optional (zero); pole required for each chain.
- Appearance: exactly one rig for a base; a variant has based_on instead and inherits rig. Layer priority required. A layer has at least one part or sublayer. Part names unique within their layer/sublayer. Variant replacement replaces the whole named layer. Asset has one appearance and optional bounds and footprint.
- Pose: contract required. Animation: contract, positive duration and loop required; optional base pose; one track per property/target; events may repeat at different times. Interpolation defaults to linear.
- Composition: at least one instance. Optional duration (zero for static, inferred from clips/constraints otherwise). Instance may have one pose and one clip; optional start transform and alignment. Constraints may repeat if nonconflicting.
- Production: projection, elevation, pixels_per_unit, fps, depth_range and channels required, plus exactly one of directions or views. The views block has unique names and azimuths. Ambient defaults to 1; lighting_space defaults to world; light entries optional. Ambient 1 with no lights specifies flat/unlit output. See [production contract](sprite-production.md) for view identity, angle ranges and lighting semantics. Color required; depth required for modular depth-compatible output. A color-only profile is useful for a standalone sprite/preview but does not satisfy layered depth output.

Imports and declarations may be interleaved but resolve independent of source order. Geometry operations and appearance modifications retain source order. Semantic reference types, coordinate rules, conflict behavior and errors are specified separately. The [worked example](../examples/articulated-character.md) shows a complete multi-document bundle.
