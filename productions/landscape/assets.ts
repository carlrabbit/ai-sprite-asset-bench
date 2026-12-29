// Every delivered asset as a physical asset definition, selected with
// `--source productions/landscape/assets.ts --asset <id> --workspace productions`.

import { ENTRIES } from "./catalogue";

export const ASSETS = ENTRIES.map((e) => e.build());
