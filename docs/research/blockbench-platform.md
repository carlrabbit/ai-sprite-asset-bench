# Blockbench platform

**Captured:** 2026-12-13. **Evidence:** earlier documentation/source review in planning; no local execution. Revalidate exact host/version and API when designing integration.

Sources: [Blockbench source](https://github.com/JannisX11/blockbench), [plugin development guide](https://www.blockbench.net/wiki/docs/plugin/), [API reference](https://web.blockbench.net/docs/), [plugin repository](https://github.com/JannisX11/blockbench-plugins).

Documented platform capabilities: desktop Electron application, JavaScript/TypeScript plugin ecosystem, Three.js rendering, geometry, textures, hierarchy and keyframe animation. Plugins are loaded as JavaScript; TypeScript build tooling and official definitions are available. The previously discussed Cube, Mesh, Group, Texture, Animation, Keyframe, Codec and Action APIs are potential entrypoints; exact signatures and version compatibility are not verified in the target environment.

Native .bbmodel is JSON, containing geometry, group hierarchy, UVs/textures, animations and editor metadata. Earlier source review identified version 5.0's separation of group definitions and outliner hierarchy. Native format is editor-oriented and not an AI authoring contract. Avoid treating the earlier illustrative JSON fragments as valid import fixtures. A direct plugin API integration may avoid relying on internal document format.

Inferred: colored voxels can map to cuboids or surface geometry, potentially coalescing adjacent equal material voxels, and named groups can represent articulated parts. No optimization algorithm or geometry strategy is selected.

Open: version pin, plugin packaging and reload route, API lifecycle, texture/color representation, persistent model ownership and whether .bbmodel is needed at all. No manual editor-to-text round trip is required. M0001 establishes technical host access only.
