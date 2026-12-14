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

/** A build identity that can establish equivalence: a clean, known commit. */
const isCleanCommit = (commit: string | undefined): commit is string =>
  typeof commit === "string" &&
  commit !== "" &&
  commit !== DEVELOPMENT &&
  commit !== "unknown" &&
  !commit.includes("+dirty");

/**
 * Compare the server's identity with the editor plugin's. Protocol agreement is checked by hello.
 * Only equal versions with equal clean commits are `matched`; dirty, development, unknown or
 * missing build identities cannot prove two builds are the same sources (two different uncommitted
 * states share one `+dirty` string), so they are `unverified`.
 */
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
  if (isCleanCommit(server.commit) && isCleanCommit(plugin.commit))
    return server.commit === plugin.commit
      ? { status: "matched", message: `server and plugin are ${at(server)}` }
      : {
          status: "mismatch",
          message: `the MCP server is build ${server.commit} but the editor plugin is build ${plugin.commit}; reference documents and behavior may not match. Install the plugin and server from the same build`,
        };
  return {
    status: "unverified",
    message: `same version ${server.version}, but the build identity cannot establish that server (${server.commit}) and plugin (${plugin.commit ?? "unknown build"}) come from the same sources (dirty, development or unknown builds are not comparable); rebuild both from one clean commit for a verified match`,
  };
}
