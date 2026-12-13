# MCP integration

**Captured:** 2026-12-13. **Evidence:** earlier upstream documentation review; no executed MCP sessions or pinned dependency revisions. Recheck exact tools, licenses and versions before adoption.

References:
- [RenasDemirbas/BlockBenchMCP](https://github.com/RenasDemirbas/BlockBenchMCP): documented geometry, animation, image capture, sprite-sheet export, custom tools and Windows hidden-window route.
- [jasonjgardner/blockbench-mcp-plugin](https://github.com/jasonjgardner/blockbench-mcp-plugin): documented extension API, offscreen rendering and separate headless capabilities.
- [sosadly/blockbench-mcp](https://github.com/sosadly/blockbench-mcp): documented editor bridge, modeling operations and plugin management.
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk): protocol and transport library; consult exact version and runtime compatibility.

Prior reasoning: existing MCP plugins provide working reference designs and broad editor operations, but coupling to one may be unnecessary for a dedicated voxel pipeline. The owner questioned the benefit of reuse; the planner prefers an independent integration using standard MCP libraries where appropriate. This is not an adopted dependency or architecture decision. Implementing actual editor operations is likely the more significant work than protocol registration.

Open: server placement, stdio vs Streamable HTTP/bridge, agent operations, tool schema, image response behavior, editor lifecycle, permission/security boundary, and dependency licenses. A thin transport process could be compatible with editor-contained asset processing, but has not been selected. No product MCP implementation or design belongs to M0001.
