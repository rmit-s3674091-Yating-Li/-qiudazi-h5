import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { localPhotonCityCenter } from "../src/utils/photonSearch.ts";
const page = readFileSync(
  new URL("../src/components/VenueMapPicker.tsx", import.meta.url),
  "utf8",
);
const block = page.slice(
  page.indexOf("        if (latestPosition.current) {"),
  page.indexOf(
    "\n      })\n      .catch",
    page.indexOf("        if (latestPosition.current) {"),
  ),
);
const run = new Function(
  "localPhotonCityCenter",
  "initialCity",
  "latestPosition",
  "cancelled",
  "lookupSeq",
  "initialVenueName",
  "initialAddress",
  "resolveReadablePlace",
  "setCityFallback",
  "map",
  block,
);
function test(city, pos = null, cancelled = false) {
  const calls = [];
  run(
    localPhotonCityCenter,
    city,
    { current: pos },
    cancelled,
    { current: 0 },
    "saved",
    "saved",
    () => calls.push("reverse"),
    (v) => calls.push(v),
    { setView: (...args) => calls.push(args) },
  );
  return calls;
}
for (const city of ["北京", "北京市", "Beijing", "beijing", "Peking"])
  assert.deepEqual(test(city), [true, [[39.9042, 116.4074], 12]]);
for (const city of ["", undefined, null, "上海", "constructor"])
  assert.deepEqual(test(city), []);
assert.deepEqual(test("北京", { lat: 1, lng: 2 }), []);
assert.deepEqual(test("北京", null, true), []);
assert.doesNotMatch(
  page,
  /browserMapProvider\s*\.\s*(searchPlaces|reverseGeocode)/,
);
assert.match(page, /\.getCurrentPosition\(\)/);
assert.doesNotMatch(block, /setPosition\(|setPlace\(/);
console.log(
  "PASS: 12 runtime scenarios; no old search, geolocation retained, no selection mutation",
);
