const assert = require("node:assert/strict");
const { browserMapProvider: p } = require(process.argv[2]);

(async () => {
  const mock = (payload) => {
    global.fetch = async () =>
      new Response(JSON.stringify(payload), {
        headers: { "Content-Type": "application/json" },
      });
  };
  mock({ display_name: ", District, City" });
  assert.equal(
    (await p.reverseGeocode({ latitude: 1, longitude: 2 })).name,
    "District",
  );
  mock({ display_name: ", , " });
  await assert.rejects(
    p.reverseGeocode({ latitude: 1, longitude: 2 }),
    /REVERSE_GEOCODE_INVALID_RESPONSE/,
  );
  mock({ display_name: "", name: "Court" });
  assert.equal(
    (await p.reverseGeocode({ latitude: 1, longitude: 2 })).name,
    "Court",
  );
  console.log("round34 reverse-empty-derived-name: 3 assertions passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
