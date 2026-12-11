import assert from "node:assert/strict";
import test from "node:test";
import {
  callConnectivityCheck,
  CLOUD_BASE_ENV_ID,
  getWeChatCloudClient,
} from "../src/platform/cloudbase-connectivity.ts";

test("initializes CloudBase with the fixed environment and invokes the connectivity function", async () => {
  const calls = [];
  const client = {
    init(options) {
      calls.push(["init", options]);
    },
    async callFunction(options) {
      calls.push(["callFunction", options]);
      return { result: { ok: true } };
    },
  };

  const response = await callConnectivityCheck(
    client,
    "qiudazi-cn-test-d9fik1iy8f282b56",
  );

  assert.equal(response.status, "CALL_SUCCEEDED");
  assert.deepEqual(calls, [
    ["init", { env: "qiudazi-cn-test-d9fik1iy8f282b56" }],
    [
      "callFunction",
      {
        name: "qiudazi-mini-connectivity-check",
        data: {},
      },
    ],
  ]);
});

test("fails closed when the WeChat CloudBase runtime is unavailable", async () => {
  const response = await callConnectivityCheck(
    undefined,
    "qiudazi-cn-test-d9fik1iy8f282b56",
  );
  assert.deepEqual(response, {
    ok: false,
    status: "CLOUDBASE_UNAVAILABLE",
  });
});

test("uses the fixed PG environment and does not require browser globals", () => {
  assert.equal(CLOUD_BASE_ENV_ID, "qiudazi-cn-test-d9fik1iy8f282b56");
  assert.equal(getWeChatCloudClient(), undefined);
});
