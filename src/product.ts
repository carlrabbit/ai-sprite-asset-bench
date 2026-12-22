// The product identity the CLI and the plugin it builds must share.

import pkg from "../package.json" with { type: "json" };

export const PRODUCT_VERSION: string = (pkg as { version: string }).version;
