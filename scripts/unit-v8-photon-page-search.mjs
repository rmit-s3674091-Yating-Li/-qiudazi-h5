import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import {
  photonCityBBox,
  searchPhotonCityPlaces,
} from "../src/utils/photonSearch.ts";
import { collectVenueSearch } from "../src/domain/VenueSearchResolution.ts";
import { qualifyVenueSearchTerm } from "../src/domain/VenueCitySearch.ts";

const page = await readFile(
  new URL("../src/components/VenueMapPicker.tsx", import.meta.url),
  "utf8",
);
assert.match(
  page,
  /import\s*\{[^}]*\bsearchPhotonCityPlaces\b[^}]*\}\s*from\s*"\.\.\/utils\/photonSearch"/,
);
const ranking = page.slice(
  page.indexOf("function normalizeText("),
  page.indexOf("export function VenueMapPicker("),
);
const actual = page.slice(
  page.indexOf("  async function searchPlaces("),
  page.indexOf("  useEffect(() => {\n    let active = true;"),
);
assert.ok(actual.length > 500);
assert.doesNotMatch(actual, /browserMapProvider/);
const { outputText, diagnostics } = ts.transpileModule(
  `function makeSearch(ctx) { const {photonCityBBox, searchPhotonCityPlaces, collectVenueSearch, qualifyVenueSearchTerm, initialCity, searchSeq,
      setError, setResults, setSearchCompleted, setSearchOpen, setSearching, query, en} = ctx;
  ${ranking}
  ${actual}
  return searchPlaces; }`,
  {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  },
);
assert.equal(diagnostics.length, 0);
const factory = new Function(outputText + "\nreturn makeSearch;")();
const feature = (name, longitude = 116.72) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [longitude, 39.87] },
  properties: {
    name,
    osm_key: "leisure",
    osm_value: "park",
    osm_type: "W",
    osm_id: 42,
  },
});
const response = (...features) =>
  Response.json({ type: "FeatureCollection", features });
function setup(request, initialCity = "北京") {
  const state = { calls: 0 };
  const run = factory({
    searchPhotonCityPlaces: (term, city, unused, lang) =>
      searchPhotonCityPlaces(
        term,
        city,
        (url, opts) => {
          state.calls++;
          return request(new URL(url), opts);
        },
        lang,
      ),
    photonCityBBox,
    collectVenueSearch,
    qualifyVenueSearchTerm,
    initialCity,
    searchSeq: { current: 0 },
    query: "",
    en: false,
    setError: (x) => (state.error = x),
    setResults: (x) => (state.results = x),
    setSearchCompleted: (x) => (state.completed = x),
    setSearchOpen: (x) => (state.open = x),
    setSearching: (x) => (state.searching = x),
  });
  return { state, run };
}
const ok = setup(async (url) => {
  assert.equal(url.hostname, "photon.komoot.io");
  assert.equal(url.searchParams.get("lang"), "default");
  assert.equal(url.searchParams.get("q"), "城市绿心森林公园");
  assert.ok(url.searchParams.has("bbox"));
  return response(feature("城市绿心森林公园"), feature("绿心公园", 103.84));
});
await ok.run("绿心公园");
assert.equal(ok.state.calls, 1);
assert.equal(ok.state.results.length, 1);
assert.equal(ok.state.results[0].name, "城市绿心森林公园");
assert.equal(ok.state.results[0].provider, "openstreetmap_photon");
assert.equal(ok.state.completed, true);
assert.equal(ok.state.searching, false);
const aosen = setup(async (url) => {
  assert.equal(url.searchParams.get("q"), "奥森 北京");
  assert.equal(url.searchParams.get("lang"), "default");
  return response(feature("奥林匹克森林公园"));
});
await aosen.run("奥森");
assert.equal(aosen.state.results[0].name, "奥林匹克森林公园");
const empty = setup(async (url) => {
  assert.equal(url.searchParams.get("lang"), "en");
  assert.equal(url.searchParams.has("bbox"), false);
  return response();
}, null);
await empty.run("park");
assert.deepEqual(empty.state.results, []);
assert.equal(empty.state.error, "");
assert.equal(empty.state.completed, true);
assert.equal(empty.state.searching, false);
const failure = setup(async () => new Response("", { status: 429 }));
await failure.run("绿心公园");
assert.deepEqual(failure.state.results, []);
assert.equal(failure.state.completed, false);
assert.match(failure.state.error, /异常/);
assert.equal(failure.state.searching, false);
const race = setup(async (url) => {
  if (url.searchParams.get("q").startsWith("旧"))
    return await new Promise((resolve) => {
      race.release = resolve;
    });
  return response(feature("新公园"));
});
const old = race.run("旧公园");
await race.run("新公园");
race.release(response(feature("旧公园")));
await old;
assert.equal(race.state.results[0].name, "新公园");
assert.equal(race.state.calls, 2);
assert.equal(race.state.searching, false);
console.log(
  "WP02-05 page search: two Chinese queries, empty, upstream failure and stale response passed",
);
