/**
 * M0001 technical lifecycle fixture. TEST ONLY: it exposes no product operation.
 *
 * Blockbench derives the plugin id from the file basename, so this file must be
 * built as `m0001_fixture.js` and register under the same id.
 */

const PLUGIN_ID = "m0001_fixture";
const ACTION_ID = "m0001_fixture_probe";

interface FixtureState {
  /** Times onload ran. */
  loads: number;
  /** Times onunload ran. */
  unloads: number;
  /** Times onuninstall ran. */
  uninstalls: number;
  /** Probe actions currently registered by this fixture (must never exceed 1). */
  activeActions: number;
  /** Selection listeners currently attached by this fixture (must never exceed 1). */
  activeListeners: number;
  /** Selection events observed by the listener(s). */
  selectionEvents: number;
}

type FixtureHost = typeof globalThis & { __m0001Fixture?: FixtureState };

const host = globalThis as FixtureHost;
host.__m0001Fixture ??= {
  loads: 0,
  unloads: 0,
  uninstalls: 0,
  activeActions: 0,
  activeListeners: 0,
  selectionEvents: 0,
};
const state: FixtureState = host.__m0001Fixture;

let probe: Action | undefined;
const onSelection = () => {
  state.selectionEvents += 1;
};

BBPlugin.register(PLUGIN_ID, {
  title: "M0001 technical fixture",
  author: "ai-sprite-asset-bench",
  description: "Test-only lifecycle fixture. Exposes no product operation.",
  icon: "bug_report",
  version: "0.0.0",
  variant: "desktop",
  onload() {
    state.loads += 1;
    probe = new Action(ACTION_ID, {
      name: "M0001 fixture probe",
      icon: "bug_report",
      click() {},
    });
    state.activeActions += 1;
    Blockbench.on("update_selection", onSelection);
    state.activeListeners += 1;
  },
  onunload() {
    state.unloads += 1;
    if (probe) {
      probe.delete();
      probe = undefined;
      state.activeActions -= 1;
    }
    Blockbench.removeListener("update_selection", onSelection);
    state.activeListeners -= 1;
  },
  onuninstall() {
    state.uninstalls += 1;
  },
});
