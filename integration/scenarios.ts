/**
 * Shared observable host scenarios, executed identically by both candidate routes
 * against a Playwright Page that is the real Blockbench editor renderer.
 * Disposable comparison code; no product behavior.
 */
import { expect } from "bun:test";
import type { Page } from "playwright-core";
import { FIXTURE_BUNDLE, FIXTURE_ID, type Timings, waitFor } from "./common";

export interface HostIdentity {
  version: string;
  isApp: boolean;
  pluginsPath: string;
  userAgent: string;
}

export interface ScenarioResult {
  host: HostIdentity;
  timings: Timings;
}

/** Wait until the actual editor (not a blank Chromium page) is ready; return its identity. */
export async function awaitEditor(
  page: Page,
  timeoutMs: number,
): Promise<HostIdentity> {
  await waitFor(
    "Blockbench editor globals",
    () =>
      page.evaluate(
        () =>
          typeof Blockbench !== "undefined" &&
          typeof Plugins !== "undefined" &&
          typeof Formats !== "undefined" &&
          Boolean(
            document.querySelector(
              "#start_screen, #main_toolbar, #work_screen, .tab",
            ),
          ),
      ),
    timeoutMs,
  );
  return await page.evaluate(() => ({
    version: Blockbench.version,
    isApp: isApp,
    pluginsPath: Plugins.path,
    userAgent: navigator.userAgent,
  }));
}

const state = (page: Page) =>
  page.evaluate(() => {
    const s = (
      globalThis as unknown as { __m0001Fixture?: Record<string, number> }
    ).__m0001Fixture;
    return {
      fixture: s ? { ...s } : null,
      registered: Boolean(Plugins.registered.m0001_fixture),
      pluginCount: Plugins.all.filter((p) => p.id === "m0001_fixture").length,
      actionRegistered: "m0001_fixture_probe" in BarItems,
      actionCount: Object.keys(BarItems).filter(
        (k) => k === "m0001_fixture_probe",
      ).length,
    };
  });

/**
 * Scenario run. `injectFailure` appends a deliberately false assertion so the
 * failure-propagation / cleanup path can be exercised.
 */
export async function runScenarios(
  page: Page,
  opts: { expectedProfile: string; injectFailure?: boolean; timings: Timings },
): Promise<ScenarioResult> {
  let t = performance.now();
  const lap = (name: string) => {
    const now = performance.now();
    opts.timings[name] = now - t;
    t = now;
  };

  // 1. Editor readiness and isolation.
  const host = await awaitEditor(page, 30_000);
  lap("editorReady");
  expect(host.isApp).toBe(true);
  expect(
    host.pluginsPath
      .toLowerCase()
      .startsWith(opts.expectedProfile.toLowerCase()),
  ).toBe(true);
  expect(await state(page)).toMatchObject({ registered: false, fixture: null });

  // 2. Load the real bundle through the actual editor plugin mechanism (Plugin#loadFromFile).
  await page.evaluate(async (path) => {
    const plugin = new BBPlugin();
    await plugin.loadFromFile({ path, name: path, content: "" }, false);
  }, FIXTURE_BUNDLE);
  const loaded = await waitFor(
    "fixture onload",
    async () => {
      const s = await state(page);
      return s.fixture?.loads === 1 ? s : undefined;
    },
    10_000,
  );
  lap("pluginLoad");
  expect(loaded).toMatchObject({
    registered: true,
    pluginCount: 1,
    actionRegistered: true,
    actionCount: 1,
    fixture: { loads: 1, unloads: 0, activeActions: 1, activeListeners: 1 },
  });
  const pluginInfo = await page.evaluate(() => {
    const p = Plugins.registered.m0001_fixture;
    return {
      id: p?.id,
      installed: p?.installed,
      source: p?.source,
      title: p?.title,
    };
  });
  expect(pluginInfo).toMatchObject({
    id: FIXTURE_ID,
    installed: true,
    source: "file",
  });

  // 3. Real API operation: disposable Generic Model project + cube; observe state.
  const api = await page.evaluate(() => {
    newProject(Formats.free as ModelFormat);
    const cube = new Cube({
      name: "m0001_probe",
      from: [0, 0, 0],
      to: [1, 1, 1],
    }).init();
    cube.select();
    return {
      format: Format?.id,
      cubes: Cube.all.length,
      selected: Cube.selected.length,
      projectCount: ModelProject.all.length,
    };
  });
  lap("apiOperation");
  expect(api).toEqual({
    format: "free",
    cubes: 1,
    selected: 1,
    projectCount: 1,
  });
  const afterSelect = await state(page);
  expect(afterSelect.fixture?.selectionEvents).toBeGreaterThan(0);

  // 4. Reload (documented Plugin#reload): no duplicate registration, listener fires once per event.
  await page.evaluate(() => Plugins.registered.m0001_fixture?.reload());
  const reloaded = await waitFor(
    "fixture reload",
    async () => {
      const s = await state(page);
      return s.fixture?.loads === 2 && s.pluginCount === 1 && s.actionRegistered
        ? s
        : undefined;
    },
    10_000,
  );
  lap("pluginReload");
  expect(reloaded.fixture).toMatchObject({
    loads: 2,
    unloads: 1,
    activeActions: 1,
    activeListeners: 1,
  });
  expect(reloaded.actionCount).toBe(1);
  // A leaked pre-reload listener would make one dispatched event count twice.
  const perEvent = await page.evaluate(() => {
    const s = (
      globalThis as unknown as { __m0001Fixture: { selectionEvents: number } }
    ).__m0001Fixture;
    const b = s.selectionEvents;
    Blockbench.dispatchEvent("update_selection", undefined);
    return s.selectionEvents - b;
  });
  expect(perEvent).toBe(1);

  // 5. Unload via uninstall: registrations removed.
  await page.evaluate(() => Plugins.registered.m0001_fixture?.uninstall());
  const gone = await state(page);
  lap("pluginUninstall");
  expect(gone).toMatchObject({
    registered: false,
    pluginCount: 0,
    actionRegistered: false,
    fixture: {
      loads: 2,
      unloads: 2,
      uninstalls: 1,
      activeActions: 0,
      activeListeners: 0,
    },
  });

  // Dispose the project without any save prompt.
  await page.evaluate(() => {
    const project = Project;
    if (project) {
      project.saved = true;
      project.close(true);
    }
  });
  expect(await page.evaluate(() => ModelProject.all.length)).toBe(0);

  if (opts.injectFailure) expect("injected failure").toBe("not reached");
  return { host, timings: opts.timings };
}
