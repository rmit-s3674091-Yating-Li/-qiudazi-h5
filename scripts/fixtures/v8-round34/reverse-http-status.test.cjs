const assert = require("node:assert/strict");
const { browserMapProvider: p } = require(process.argv[2]);

(async () => {
  for (const status of [201, 202, 203]) {
    global.fetch = async () =>
      new Response(JSON.stringify({ display_name: "Park" }), {
        status,
        headers: { "content-type": "application/json" },
      });
    await assert.rejects(
      p.reverseGeocode({ latitude: 1, longitude: 2 }),
      /REVERSE_GEOCODE_INVALID_RESPONSE/,
    );
  }
  global.fetch = async () =>
    new Response(JSON.stringify({ display_name: "Park" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  assert.equal(
    (await p.reverseGeocode({ latitude: 1, longitude: 2 })).name,
    "Park",
  );
  console.log("round34 reverse-http-status: 4/4 passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
