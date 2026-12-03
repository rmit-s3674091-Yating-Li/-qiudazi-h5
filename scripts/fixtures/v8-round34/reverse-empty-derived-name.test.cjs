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
    ", District, City",
  );
  mock({ display_name: ", , " });
  assert.equal(
    (await p.reverseGeocode({ latitude: 1, longitude: 2 })).name,
    ", ,",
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
