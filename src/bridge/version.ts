// One product identity shared by the editor plugin, the MCP server, the embedded references and the
// distribution manifest: the package version plus the build commit injected by `build:dist`
// (`__BUILD_INFO__`). Plain development builds report the commit as "development". The bridge
// protocol number (protocol.ts) is a separate compatibility identity.

import pkg from "../../package.json" with { type: "json" };

declare const __BUILD_INFO__: { commit: string } | undefined;

export interface ProductIdentity {
  readonly version: string;
  readonly commit: string;
}

export const PRODUCT_VERSION: string = (pkg as { version: string }).version;
export const DEVELOPMENT = "development";
export const PRODUCT_COMMIT: string =
  typeof __BUILD_INFO__ !== "undefined" && __BUILD_INFO__
    ? __BUILD_INFO__.commit
    : DEVELOPMENT;
export const PRODUCT: ProductIdentity = {
  version: PRODUCT_VERSION,
  commit: PRODUCT_COMMIT,
};

export interface Compatibility {
  /** matched: same version and build; unverified: a development build is involved; mismatch: differ. */
  readonly status: "matched" | "unverified" | "mismatch";
  readonly message: string;
}

/** Compare the server's identity with the editor plugin's. Protocol agreement is checked by hello. */
export function compatibility(
  server: ProductIdentity,
  plugin: Partial<ProductIdentity>,
): Compatibility {
  const at = (i: Partial<ProductIdentity>): string =>
    `${i.version ?? "?"} (${i.commit ?? "unknown build"})`;
  if (plugin.version !== server.version)
    return {
      status: "mismatch",
      message: `the MCP server is ${at(server)} but the editor plugin is ${at(plugin)}; reference documents and behavior may not match. Install the plugin and server from the same build`,
    };
  if (server.commit === DEVELOPMENT || plugin.commit === DEVELOPMENT)
    return {
      status: "unverified",
      message: `same version ${server.version}, but a development build is involved (server ${server.commit}, plugin ${plugin.commit ?? "unknown build"}), so the build cannot be confirmed identical`,
    };
  if (plugin.commit !== server.commit)
    return {
      status: "mismatch",
      message: `the MCP server is build ${server.commit} but the editor plugin is build ${plugin.commit ?? "unknown"}; reference documents and behavior may not match. Install the plugin and server from the same build`,
    };
  return { status: "matched", message: `server and plugin are ${at(server)}` };
}
