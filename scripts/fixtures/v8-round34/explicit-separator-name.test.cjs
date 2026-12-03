const assert = require("node:assert/strict");
const { browserMapProvider: p } = require(process.argv[2]);

(async () => {
  const mock = (payload) => {
    global.fetch = async () =>
      new Response(JSON.stringify(payload), {
        headers: { "Content-Type": "application/json" },
      });
  };
  mock([{ lat: "1", lon: "2", name: " , , ", display_name: "Court, City" }]);
  assert.equal((await p.searchPlaces("court"))[0].name, ", ,");
  mock({
    name: " , ",
    address: { leisure: "Court" },
    display_name: "Court, City",
  });
  assert.equal(
    (await p.reverseGeocode({ latitude: 1, longitude: 2 })).name,
    "Court",
  );
  mock({ name: " , ", display_name: "" });
  assert.equal(await p.reverseGeocode({ latitude: 1, longitude: 2 }), null);
  console.log(
    "round34 explicit-separator-name: 3/3 passed (reverse strictness retained; historical search parsing restored)",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
