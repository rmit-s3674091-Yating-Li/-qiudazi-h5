import test from "node:test";
import assert from "node:assert/strict";
import { randomFillSync } from "node:crypto";
import { createSecureRandomPort } from "../src/platform/wechat-secure-random.ts";
import { WechatLoginCoordinator } from "../src/core/wechat-login-coordinator.ts";

test("injectable cryptographic random source supports a code-only login preparation", async () => {
  const random = createSecureRandomPort({
    getRandomValues(buffer) {
      return randomFillSync(buffer);
    },
  });
  const coordinator = new WechatLoginCoordinator(
    { login: async () => ({ code: "wxCode123" }) },
    random,
  );
  const result = await coordinator.prepare();
  assert.equal(result.status, "CODE_READY_FOR_TRUSTED_SERVER");
  assert.match(result.attempt.requestId, /^[a-f0-9]{32}$/);
  assert.notEqual(result.attempt.requestId, result.attempt.nonce);
});

test("missing, throwing and replacement entropy providers fail closed before wx.login", async () => {
  let loginCalls = 0;
  for (const api of [
    null,
    {},
    {
      getRandomValues() {
        throw Error("unavailable");
      },
    },
    {
      getRandomValues(buffer) {
        return new Uint8Array(buffer.length);
      },
    },
  ]) {
    const coordinator = new WechatLoginCoordinator(
      {
        login: async () => {
          loginCalls++;
          return { code: "wxCode123" };
        },
      },
      createSecureRandomPort(api),
    );
    assert.deepEqual(await coordinator.prepare(), {
      status: "LOGIN_BLOCKED",
      reason: "SECURE_RANDOM_UNAVAILABLE",
    });
  }
  assert.equal(loginCalls, 0);
});

test("unexpected entropy byte length is rejected", () => {
  const port = createSecureRandomPort({
    getRandomValues(buffer) {
      return buffer;
    },
  });
  assert.throws(() => port.randomBytes(8), /SECURE_RANDOM_UNAVAILABLE/);
});
