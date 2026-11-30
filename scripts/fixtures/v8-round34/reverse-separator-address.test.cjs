const assert = require("node:assert/strict");
const { browserMapProvider: p } = require(process.argv[2]);

(async () => {
  const mock = (payload) => {
    global.fetch = async () =>
      new Response(JSON.stringify(payload), {
        headers: { "Content-Type": "application/json" },
      });
  };
  mock({ display_name: " , , ", name: "Court" });
  await assert.rejects(
    p.reverseGeocode({ latitude: 1, longitude: 2 }),
    /REVERSE_GEOCODE_INVALID_RESPONSE/,
  );
  mock({ display_name: " , ", address: { leisure: "Court" } });
  await assert.rejects(
    p.reverseGeocode({ latitude: 1, longitude: 2 }),
    /REVERSE_GEOCODE_INVALID_RESPONSE/,
  );
  mock({ display_name: "", name: "Court" });
  assert.equal(
    (await p.reverseGeocode({ latitude: 1, longitude: 2 })).address,
    "Court",
  );
  console.log("round34 reverse-separator-address: 3/3 passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
