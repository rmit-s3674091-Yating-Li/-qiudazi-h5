import assert from "node:assert/strict";
import {
  parsePhotonSearch,
  searchPhotonPlaces,
  validatePhotonBBox,
  expandPhotonQuery,
  rankPhotonVenues,
} from "../src/utils/photonSearch.ts";
const feature = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [116.7203163, 39.871804] },
  properties: {
    name: "Central Green Forest Park",
    osm_type: "W",
    osm_id: 779532223,
    city: "Beijing",
    country: "China",
  },
};
const wrap = (...features) => ({ type: "FeatureCollection", features });
const [place] = parsePhotonSearch(wrap(feature));
assert.equal(place.latitude, 39.871804);
assert.equal(place.longitude, 116.7203163);
assert.equal(place.placeId, "W779532223");
assert.equal(place.name, "Central Green Forest Park");
assert.equal(place.address, "Central Green Forest Park, Beijing, China");
assert.equal(place.provider, "openstreetmap_photon");
assert.deepEqual(parsePhotonSearch(wrap()), []);
assert.throws(
  () => parsePhotonSearch({ error: "failure" }),
  /PHOTON_INVALID_RESPONSE/,
);
for (const coordinates of [
  [181, 0],
  [0, 91],
  [NaN, 0],
  [0, Infinity],
  ["116", 39],
  [null, 0],
])
  assert.deepEqual(
    parsePhotonSearch(
      wrap({ ...feature, geometry: { type: "Point", coordinates } }),
    ),
    [],
  );
for (const osm_type of ["N", "R"])
  assert.equal(
    parsePhotonSearch(
      wrap({ ...feature, properties: { ...feature.properties, osm_type } }),
    )[0].placeId,
    `${osm_type}779532223`,
  );
assert.equal(
  parsePhotonSearch(
    wrap({ ...feature, properties: { ...feature.properties, osm_type: "X" } }),
  )[0].placeId,
  null,
);
assert.equal(
  parsePhotonSearch(
    wrap({ ...feature, properties: { ...feature.properties, osm_id: -1 } }),
  )[0].placeId,
  null,
);
assert.deepEqual(
  await searchPhotonPlaces(" ", () => {
    throw Error("unexpected request");
  }),
  [],
);
assert.deepEqual(
  await searchPhotonPlaces("  park & court ", async (url, options) => {
    assert.equal(new URL(url).searchParams.get("q"), "park & court");
    assert.equal(new URL(url).hostname, "photon.komoot.io");
    assert.ok(options.signal);
    return new Response(JSON.stringify(wrap(feature)));
  }),
  [place],
);
await assert.rejects(
  searchPhotonPlaces("park", async () => new Response("", { status: 429 })),
  /PHOTON_HTTP_429/,
);
await assert.rejects(
  searchPhotonPlaces("park", async () => {
    throw Error("network");
  }),
  /network/,
);
console.log("Photon search assertions passed (25 assertions)");

// Synthetic rectangle, not a production city boundary.
const bbox = [116, 39, 117, 40];
const at = (coordinates) => ({
  ...feature,
  geometry: { type: "Point", coordinates },
});
const inside = [
  [116.5, 39.5],
  [116, 39],
  [117, 40],
  [116, 39.5],
  [117, 39.5],
  [116.5, 39],
  [116.5, 40],
];
const outside = [
  [115.999, 39.5],
  [117.001, 39.5],
  [116.5, 38.999],
  [116.5, 40.001],
];
const bounded = await searchPhotonPlaces(
  "court",
  async (url) => {
    assert.equal(new URL(url).searchParams.get("bbox"), "116,39,117,40");
    return new Response(
      JSON.stringify(wrap(...inside.concat(outside).map(at))),
    );
  },
  bbox,
);
assert.deepEqual(
  bounded.map((p) => [p.longitude, p.latitude]),
  inside,
);
assert.deepEqual(
  await searchPhotonPlaces(
    "court",
    async () => new Response(JSON.stringify(wrap(...outside.map(at)))),
    bbox,
  ),
  [],
);
for (const invalid of [
  [117, 39, 116, 40],
  [116, 40, 117, 39],
  [116, 39, 116, 40],
  [116, 39, 117, 39],
  [-181, 39, 117, 40],
  [116, -91, 117, 40],
  [116, 39, 181, 40],
  [116, 39, 117, 91],
  [NaN, 39, 117, 40],
  [116, 39, Infinity, 40],
  [116, 39, 117],
]) {
  assert.throws(() => validatePhotonBBox(invalid), /PHOTON_INVALID_BBOX/);
}
await assert.rejects(
  searchPhotonPlaces(
    "court",
    () => {
      throw Error("unexpected request");
    },
    [117, 39, 116, 40],
  ),
  /PHOTON_INVALID_BBOX/,
);
assert.equal(
  (
    await searchPhotonPlaces("court", async (url) => {
      assert.equal(new URL(url).searchParams.has("bbox"), false);
      return new Response(JSON.stringify(wrap(at(outside[0]))));
    })
  ).length,
  1,
);
console.log("WP02-02 bbox assertions passed (17 assertions)");

// Language is a request preference, not a guarantee of translated names.
for (const language of ["zh", "en"]) {
  const result = await searchPhotonPlaces(
    "court",
    async (url) => {
      assert.equal(new URL(url).searchParams.get("lang"), language);
      assert.equal(new URL(url).searchParams.get("bbox"), "116,39,117,40");
      return new Response(JSON.stringify(wrap(feature)));
    },
    bbox,
    language,
  );
  assert.equal(result[0].name, feature.properties.name);
}
await searchPhotonPlaces("court", async (url) => {
  assert.equal(new URL(url).searchParams.has("lang"), false);
  return new Response(JSON.stringify(wrap()));
});
for (const language of ["", "zh-CN", "en&limit=99", " ZH "]) {
  await assert.rejects(
    searchPhotonPlaces(
      "court",
      () => {
        throw Error("unexpected request");
      },
      undefined,
      language,
    ),
    /PHOTON_INVALID_LANGUAGE/,
  );
}
console.log("WP02-02 language preference: 11 assertions passed");

const aliases = { 示例简称: "示例完整名称", 空映射: "  " };
assert.equal(expandPhotonQuery(" 示例简称 ", aliases), "示例完整名称");
assert.equal(expandPhotonQuery("示例简称网球场", aliases), "示例简称网球场");
assert.equal(expandPhotonQuery("空映射", aliases), "空映射");
assert.equal(expandPhotonQuery("toString", aliases), "toString");
assert.equal(expandPhotonQuery("  ", aliases), "");
assert.equal(expandPhotonQuery("示例简称"), "示例简称");
await searchPhotonPlaces(
  "示例简称",
  async (url) => {
    const params = new URL(url).searchParams;
    assert.equal(params.get("q"), "示例完整名称");
    assert.equal(params.get("bbox"), "116,39,117,40");
    assert.equal(params.get("lang"), "zh");
    return new Response(JSON.stringify(wrap()));
  },
  bbox,
  "zh",
  aliases,
);
console.log("WP02-02 explicit alias support: 9 assertions passed");

const tagged = (name, osm_key, osm_value) => ({
  ...feature,
  properties: { ...feature.properties, name, osm_key, osm_value },
});
const mixed = wrap(
  tagged("Bus stop", "highway", "bus_stop"),
  tagged("Unknown", "amenity", "cafe"),
  tagged("Court", "leisure", "pitch"),
  tagged("Park", "leisure", "park"),
  tagged("Rail station", "railway", "station"),
  tagged("Sports hall", "leisure", "sports_centre"),
);
const parsed = parsePhotonSearch(mixed);
const expected = [
  "Court",
  "Park",
  "Sports hall",
  "Unknown",
  "Bus stop",
  "Rail station",
];
assert.equal(parsed[0].osmKey, "highway");
assert.equal(parsed[0].osmValue, "bus_stop");
assert.deepEqual(
  rankPhotonVenues(parsed).map((p) => p.name),
  expected,
);
assert.equal(parsed[0].name, "Bus stop");
assert.deepEqual(rankPhotonVenues([]), []);
assert.deepEqual(rankPhotonVenues([place]), [place]);
assert.deepEqual(
  (
    await searchPhotonPlaces(
      "court",
      async () => new Response(JSON.stringify(mixed)),
    )
  ).map((p) => p.name),
  expected,
);
assert.deepEqual(
  (
    await searchPhotonPlaces(
      "court",
      async () => new Response(JSON.stringify(mixed)),
      bbox,
    )
  ).map((p) => p.name),
  expected,
);
console.log("WP02-02 ranking: 8 assertions passed");

const { photonCityBBox, searchPhotonCityPlaces, BEIJING_PHOTON_BBOX } =
  await import("../src/utils/photonSearch.ts");
assert.deepEqual(photonCityBBox("北京市"), [
  115 + 25 / 60,
  39 + 26 / 60,
  117.5,
  41 + 5 / 60,
]);
assert.equal(photonCityBBox(" Beijing "), BEIJING_PHOTON_BBOX);
assert.equal(photonCityBBox("北京"), BEIJING_PHOTON_BBOX);
assert.equal(photonCityBBox("上海"), undefined);
assert.equal(photonCityBBox(undefined), undefined);
const cityResult = await searchPhotonCityPlaces(
  "court",
  "北京",
  async (url) => {
    assert.equal(
      new URL(url).searchParams.get("bbox"),
      BEIJING_PHOTON_BBOX.join(","),
    );
    return new Response(
      JSON.stringify(wrap(feature, at([103, 30]), at([117.5, 41 + 5 / 60]))),
    );
  },
);
assert.deepEqual(
  cityResult.map((p) => [p.longitude, p.latitude]),
  [
    [116.7203163, 39.871804],
    [117.5, 41 + 5 / 60],
  ],
);
const unbounded = await searchPhotonCityPlaces(
  "court",
  undefined,
  async (url) => {
    assert.equal(new URL(url).searchParams.has("bbox"), false);
    return new Response(JSON.stringify(wrap(at([103, 30]))));
  },
);
assert.equal(unbounded.length, 1);
console.log("WP02-02 city envelope: 9 assertions passed");

const { reversePhotonPlace } = await import("../src/utils/photonSearch.ts");
const reverse = await reversePhotonPlace(
  39.871804,
  116.7203163,
  async (url, options) => {
    const u = new URL(url);
    assert.equal(u.origin, "https://photon.komoot.io");
    assert.equal(u.pathname, "/reverse");
    assert.equal(u.searchParams.get("lat"), "39.871804");
    assert.equal(u.searchParams.get("lon"), "116.7203163");
    assert.equal(u.searchParams.get("limit"), "1");
    assert.equal(u.searchParams.get("lang"), "zh");
    assert.ok(options.signal);
    return new Response(JSON.stringify(wrap(feature)));
  },
  "zh",
);
assert.deepEqual(reverse, place);
assert.equal(
  await reversePhotonPlace(0, 0, async (url) => {
    assert.equal(new URL(url).searchParams.has("lang"), false);
    return new Response(JSON.stringify(wrap()));
  }),
  null,
);
for (const [lat, lon] of [
  [91, 0],
  [-91, 0],
  [0, 181],
  [0, -181],
  [NaN, 0],
  [0, Infinity],
]) {
  await assert.rejects(
    reversePhotonPlace(lat, lon, () => {
      throw Error("unexpected request");
    }),
    /PHOTON_INVALID_COORDINATES/,
  );
}
await assert.rejects(
  reversePhotonPlace(
    0,
    0,
    () => {
      throw Error("unexpected request");
    },
    "zh-CN",
  ),
  /PHOTON_INVALID_LANGUAGE/,
);
await assert.rejects(
  reversePhotonPlace(0, 0, async () => new Response("", { status: 429 })),
  /PHOTON_HTTP_429/,
);
await assert.rejects(
  reversePhotonPlace(0, 0, async () => {
    throw Error("network");
  }),
  /network/,
);
await assert.rejects(
  reversePhotonPlace(0, 0, async () => new Response("{}")),
  /PHOTON_INVALID_RESPONSE/,
);
assert.equal(
  await reversePhotonPlace(
    0,
    0,
    async () => new Response(JSON.stringify(wrap(at([181, 0])))),
  ),
  null,
);
assert.equal(
  (
    await reversePhotonPlace(
      0,
      0,
      async () => new Response(JSON.stringify(mixed)),
    )
  ).name,
  "Bus stop",
);
console.log("WP02-03 reverse: 22 assertions passed");

import { localPhotonCityCenter } from "../src/utils/photonSearch.ts";
// Synthetic configuration: not production city coordinates.
const centers = { TestCity: { latitude: 30, longitude: 110 } };
assert.deepEqual(localPhotonCityCenter("TestCity", centers), centers.TestCity);
assert.deepEqual(
  localPhotonCityCenter(" TestCity ", centers),
  centers.TestCity,
);
assert.notEqual(localPhotonCityCenter("TestCity", centers), centers.TestCity);
assert.equal(localPhotonCityCenter("Unknown", centers), null);
assert.equal(localPhotonCityCenter(undefined, centers), null);
assert.equal(localPhotonCityCenter(" ", centers), null);
assert.equal(localPhotonCityCenter("toString", centers), null);
assert.equal(localPhotonCityCenter("TestCity", Object.create(centers)), null);
for (const center of [
  { latitude: 91, longitude: 0 },
  { latitude: 0, longitude: 181 },
  { latitude: NaN, longitude: 0 },
  { latitude: 0, longitude: Infinity },
  null,
])
  assert.equal(localPhotonCityCenter("TestCity", { TestCity: center }), null);
assert.deepEqual(
  localPhotonCityCenter("Zero", { Zero: { latitude: 0, longitude: 0 } }),
  { latitude: 0, longitude: 0 },
);
assert.equal("placeId" in localPhotonCityCenter("TestCity", centers), false);
console.log("WP02-04 local city center: 15 assertions passed");
