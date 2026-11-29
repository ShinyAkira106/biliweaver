// Checks the Firefox package that scripts/build.mjs writes to dist/biliweaver-firefox/:
// its manifest suits Firefox 128 and later (desktop and Android), every file it names is
// there, and the background runs as a plain script, the way Firefox runs it.
// Run with `node tests/firefox-test.mjs` after the build.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const folder = join(root, "dist", "biliweaver-firefox");
const chrome = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(folder, "manifest.json"), "utf8"));

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("the manifest is Firefox's Manifest V3, for desktop and Android from 128 on", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, chrome.version);
  assert.equal(manifest.minimum_chrome_version, undefined);
  assert.equal(manifest.background.service_worker, undefined, "Firefox has no background service worker");
  assert.deepEqual(manifest.background.scripts, ["shared/settings.js", "background.js"]);
  assert.match(manifest.browser_specific_settings.gecko.id, /^[\w.-]+@[\w.-]+$/);
  assert.equal(manifest.browser_specific_settings.gecko.strict_min_version, "128.0", "content scripts in the page's world need 128");
  assert.equal(manifest.browser_specific_settings.gecko_android.strict_min_version, "128.0");
  assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions, { required: ["none"] });
});

test("the content scripts are the same as Chrome's, and their hosts are asked for at install", () => {
  assert.deepEqual(manifest.content_scripts, chrome.content_scripts);
  for (const script of manifest.content_scripts) for (const match of script.matches) assert.ok(manifest.host_permissions.includes(match), match);
  assert.ok(manifest.content_scripts.some((script) => script.world === "MAIN"));
});

test("every file the manifest names is in the package", () => {
  const files = [
    ...manifest.background.scripts,
    ...manifest.content_scripts.flatMap((script) => script.js),
    manifest.action.default_popup,
    manifest.options_ui.page,
    ...Object.values(manifest.icons),
    ...Object.values(manifest.action.default_icon),
    `_locales/${manifest.default_locale}/messages.json`
  ];
  for (const file of files) assert.ok(existsSync(join(folder, file)), file);
});

test("the background runs as a plain script after the settings file", () => {
  const listeners = [];
  const event = () => ({ addListener: (fn) => listeners.push(fn) });
  const api = {
    storage: { sync: { get: (_keys, callback) => callback({}), set: () => {} }, onChanged: event() },
    runtime: { onInstalled: event(), onMessage: event(), openOptionsPage: () => Promise.resolve() },
    action: { setBadgeText: () => Promise.resolve(), setBadgeBackgroundColor: () => Promise.resolve() },
    tabs: { onUpdated: event(), onRemoved: event() }
  };
  // A background script, not a worker: there is no importScripts.
  const context = vm.createContext({ chrome: api, console, Object, Map, Set, Number, String, Array, Math, Date, JSON, Promise });
  context.globalThis = context;
  for (const file of manifest.background.scripts) vm.runInContext(readFileSync(join(folder, file), "utf8"), context, { filename: file });
  assert.ok(listeners.length >= 5, "the background registered its listeners");
  // It answers the popup like the Chrome one does.
  let answer = null;
  const onMessage = listeners.find((fn) => fn.length === 3);
  onMessage({ type: "stats", stats: { activeThreads: 3, speedBps: 1000 } }, { tab: { id: 7 }, frameId: 0 }, () => {});
  onMessage({ type: "getTabStats", tabId: 7 }, {}, (value) => { answer = value; });
  assert.equal(answer.stats.activeThreads, 3);
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${error.stack || error}`);
  }
}
console.log(failed ? `${failed} of ${tests.length} failed` : `all ${tests.length} Firefox checks passed`);
process.exit(failed ? 1 : 0);
