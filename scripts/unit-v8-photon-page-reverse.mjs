import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { reversePhotonPlace } from "../src/utils/photonSearch.ts";
const page = await readFile(
  new URL("../src/components/VenueMapPicker.tsx", import.meta.url),
  "utf8",
);
const actual = page.slice(
  page.indexOf("  function resolveReadablePlace("),
  page.indexOf("  useEffect(() => {\n    let cancelled = false;"),
);
assert.ok(actual.length > 300);
assert.doesNotMatch(actual, /browserMapProvider/);
const invalidation = page.slice(
  page.indexOf("  function invalidateReverseLookup("),
  page.indexOf("  function applyPlace("),
);
const { outputText, diagnostics } = ts.transpileModule(
  `function factory(ctx){const {reversePhotonPlace,en,lookupTimer,lookupSeq,window,setResolving,setReverseAddressSuggestion,setReversePlaceSuggestion,searchSeq,setSearching,setResults,setSearchCompleted,setSearchOpen}=ctx;${actual}${invalidation}return {resolveReadablePlace,invalidateReverseLookup};}`,
  {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  },
);
assert.equal(diagnostics.length, 0);
const factory = new Function(outputText + "\nreturn factory;")();
const feature = (name) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [116.72, 39.87] },
  properties: { name, city: "北京" },
});
const response = (...features) =>
  Response.json({ type: "FeatureCollection", features });
const flush = () => new Promise((resolve) => setImmediate(resolve));
function setup(request, en = false) {
  let timer = 0;
  const pending = new Map();
  const state = {
    manualAddress: "原地址",
    manualName: "原场馆",
    suggestion: "旧建议",
    calls: 0,
  };
  const api = factory({
    en,
    lookupTimer: { current: null },
    lookupSeq: { current: 0 },
    searchSeq: { current: 0 },
    window: {
      setTimeout(fn, ms) {
        assert.equal(ms, 400);
        pending.set(++timer, fn);
        return timer;
      },
      clearTimeout(id) {
        pending.delete(id);
      },
    },
    reversePhotonPlace: (lat, lon, unused, lang) =>
      reversePhotonPlace(
        lat,
        lon,
        (url, opts) => {
          state.calls++;
          return request(new URL(url), opts);
        },
        lang,
      ),
    setResolving: (v) => (state.resolving = v),
    setReverseAddressSuggestion: (v) => (state.suggestion = v),
    setReversePlaceSuggestion: (v) => (state.placeSuggestion = v),
    setSearching() {},
    setResults() {},
    setSearchCompleted() {},
    setSearchOpen() {},
  });
  return {
    state,
    ...api,
    async fire() {
      for (const [id, fn] of pending) {
        pending.delete(id);
        fn();
      }
      await flush();
    },
  };
}
const pos = { lat: 39.87, lng: 116.72 };
const ok = setup(async (url) => {
  assert.equal(url.pathname, "/reverse");
  assert.equal(url.searchParams.get("lang"), "default");
  assert.equal(url.searchParams.get("lat"), "39.87");
  assert.equal(url.searchParams.get("lon"), "116.72");
  return response(feature("新地址"));
});
ok.resolveReadablePlace(pos);
await ok.fire();
assert.equal(ok.state.suggestion, "新地址, 北京");
assert.equal(ok.state.resolving, false);
assert.equal(ok.state.manualAddress, "原地址");
for (const request of [
  async () => response(),
  async () => new Response("", { status: 429 }),
  async () => {
    throw Error("network");
  },
]) {
  const x = setup(request, true);
  x.resolveReadablePlace(pos);
  await x.fire();
  assert.equal(x.state.suggestion, "");
  assert.equal(x.state.resolving, false);
  assert.equal(x.state.calls, 1);
}
let release;
const race = setup(async (url) =>
  url.searchParams.get("lat") === "39.87"
    ? new Promise((r) => (release = r))
    : response(feature("最新地址")),
);
race.resolveReadablePlace(pos);
await race.fire();
race.resolveReadablePlace({ ...pos, lat: 40 });
await race.fire();
release(response(feature("过期地址")));
await flush();
assert.equal(race.state.suggestion, "最新地址, 北京");
assert.equal(race.state.resolving, false);
let finish;
const selected = setup(async () => new Promise((r) => (finish = r)));
selected.resolveReadablePlace(pos);
await selected.fire();
selected.invalidateReverseLookup();
selected.state.suggestion = "";
finish(response(feature("不应出现")));
await flush();
assert.equal(selected.state.suggestion, "");
assert.equal(selected.state.resolving, false);
const cancelled = setup(async () => response());
cancelled.resolveReadablePlace(pos);
cancelled.invalidateReverseLookup();
await cancelled.fire();
assert.equal(cancelled.state.calls, 0);
console.log(
  "PASS: success, empty, HTTP failure, network failure, stale response, selection invalidation, timer cancellation (7 scenarios)",
);
