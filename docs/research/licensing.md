# Licensing

**Captured:** 2026-12-13. **Evidence:** prior repository license/documentation review, no legal audit. Exact third-party revisions were not retained; check licenses at the selected revision, including dependencies, before adoption.

| Project | Prior finding | Source |
|---|---|---|
| Blockbench | GPL-3.0-or-later; explicit independent plugin/theme exception | [repository](https://github.com/JannisX11/blockbench) |
| RenasDemirbas BlockBenchMCP | GPL-3.0-or-later | [repository](https://github.com/RenasDemirbas/BlockBenchMCP) |
| Jason Gardner MCP | GPL-3.0 | [repository](https://github.com/jasonjgardner/blockbench-mcp-plugin) |
| sosadly MCP | MIT | [repository](https://github.com/sosadly/blockbench-mcp) |

The independent plugin exception was identified in Blockbench's upstream licensing guidance. It permits independently authored plugins under their own license; it does not grant blanket permission to copy GPL code from other plugins into a distributed MIT-only work. Individual plugins may have different licenses; public source is not itself a license. Cross-plugin linking/integration and redistribution implications require review against actual dependency choices.

Blockbench's FAQ indicates that output assets may be used commercially; GPL generally does not impose its terms on ordinary program output absent incorporated GPL material. Third-party asset rights and applicable AI output rights remain separate. See [Blockbench](https://www.blockbench.net/) and [GNU GPL FAQ](https://www.gnu.org/licenses/gpl-faq.html).

Operative project constraint: own code MIT (existing repository LICENSE). Retain notices for dependencies and the unmodified pinned guide snapshot. No third-party plugin dependency selected. Revisit at concrete code reuse, dependency selection or redistribution; do not treat this note as legal advice.

M0001 note (2026-12-13): `blockbench-types` is a development-only dependency used for type checking; it declares no license in its package metadata and is generated from the GPL-3.0 Blockbench source. Nothing from it is bundled into the plugin output or redistributed. Confirm the licensing position before any release or if types are ever copied into the repository. `playwright-core` (Apache-2.0), TypeScript (Apache-2.0) and Biome (MIT OR Apache-2.0) are development-only dependencies.
