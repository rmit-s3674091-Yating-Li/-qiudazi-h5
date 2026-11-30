const assert = require("node:assert/strict");
const { browserMapProvider: p, hasVenueCoordinates } = require(process.argv[2]);

(async () => {
  const valid = { lat: "90", lon: "180", display_name: "Park", place_id: 1 };
  for (const [lat, lon] of [
    [Infinity, 0],
    [0, NaN],
    [91, 0],
    [0, -181],
  ]) {
    assert.equal(
      hasVenueCoordinates({ venue_latitude: lat, venue_longitude: lon }),
      false,
    );
  }
  assert.equal(
    hasVenueCoordinates({ venue_latitude: 90, venue_longitude: 180 }),
    true,
  );
  global.fetch = async () =>
    new Response(
      JSON.stringify([
        valid,
        { lat: "0", lon: "0", display_name: " , ", name: "Park" },
      ]),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      },
    );
  const result = await p.searchPlaces("park");
  assert.equal(result.length, 1);
  assert.equal(result[0].address, "Park");
  global.fetch = async () =>
    new Response(
      JSON.stringify([
        { lat: "0", lon: "0", display_name: " , ", name: "Park" },
      ]),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      },
    );
  await assert.rejects(p.searchPlaces("park"), /PLACE_SEARCH_INVALID_RESPONSE/);
  console.log("round34 search-empty-address: 8/8 assertions passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
