import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import {
  createWechatLoginRuntime,
  detectRuntimeEntropy,
} from "../src/platform/wechat-login-runtime.ts";

test("runtime composition acquires a code but never fabricates a session", async () => {
  let calls = 0;
  const runtime = createWechatLoginRuntime(
    {
      login: async () => {
        calls++;
        return { code: "wechatCode123" };
      },
    },
    detectRuntimeEntropy({ crypto: webcrypto }),
  );
  const outcome = await runtime.prepare();
  assert.equal(outcome.status, "CODE_READY_FOR_TRUSTED_SERVER");
  assert.equal(calls, 1);
  assert.equal("session" in outcome, false);
  assert.notEqual(outcome.attempt.nonce, outcome.attempt.requestId);
});

test("no runtime entropy means no wx.login invocation", async () => {
  let calls = 0;
  const runtime = createWechatLoginRuntime(
    {
      login: async () => {
        calls++;
        return { code: "wechatCode123" };
      },
    },
    detectRuntimeEntropy({}),
  );
  assert.deepEqual(await runtime.prepare(), {
    status: "LOGIN_BLOCKED",
    reason: "SECURE_RANDOM_UNAVAILABLE",
  });
  assert.equal(calls, 0);
});

test("malicious getters and broken entropy providers fail closed", async () => {
  const bad = Object.defineProperty({}, "crypto", {
    get() {
      throw new Error("blocked");
    },
  });
  assert.equal(detectRuntimeEntropy(bad), null);
  const runtime = createWechatLoginRuntime(
    { login: async () => ({ code: "wechatCode123" }) },
    detectRuntimeEntropy({
      crypto: {
        getRandomValues() {
          throw new Error("blocked");
        },
      },
    }),
  );
  assert.deepEqual(await runtime.prepare(), {
    status: "LOGIN_BLOCKED",
    reason: "SECURE_RANDOM_UNAVAILABLE",
  });
});

test("logout invalidates pending runtime login", async () => {
  let resolve;
  const runtime = createWechatLoginRuntime(
    {
      login: () =>
        new Promise((r) => {
          resolve = r;
        }),
    },
    detectRuntimeEntropy({ crypto: webcrypto }),
  );
  const pending = runtime.prepare();
  await Promise.resolve();
  runtime.invalidate();
  resolve({ code: "wechatCode123" });
  assert.deepEqual(await pending, {
    status: "LOGIN_BLOCKED",
    reason: "STALE_ATTEMPT",
  });
});
