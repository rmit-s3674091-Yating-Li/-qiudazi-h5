import test from "node:test";
import assert from "node:assert/strict";
import { WechatLoginCoordinator } from "../src/core/wechat-login-coordinator.ts";

const secure = () => {
  let n = 1;
  return { randomBytes: () => new Uint8Array(16).fill(n++) };
};
test("prepares one-time code without claiming a verified session", async () => {
  const result = await new WechatLoginCoordinator(
    { login: async () => ({ code: "wechatCode123" }) },
    secure(),
  ).prepare();
  assert.equal(result.status, "CODE_READY_FOR_TRUSTED_SERVER");
  assert.equal(result.attempt.code, "wechatCode123");
  assert.notEqual(result.attempt.requestId, result.attempt.nonce);
  assert.equal("session" in result, false);
});
test("fails closed without secure random bytes and never calls login", async () => {
  let calls = 0;
  const login = {
    login: async () => {
      calls++;
      return { code: "wechatCode123" };
    },
  };
  for (const random of [
    {
      randomBytes: () => {
        throw new Error("unavailable");
      },
    },
    { randomBytes: () => new Uint8Array(16) },
    { randomBytes: () => new Uint8Array(3) },
    { randomBytes: () => new Uint8Array(16).fill(1) },
  ]) {
    assert.deepEqual(
      await new WechatLoginCoordinator(login, random).prepare(),
      {
        status: "LOGIN_BLOCKED",
        reason: "SECURE_RANDOM_UNAVAILABLE",
      },
    );
  }
  assert.equal(calls, 0);
});
test("logout invalidates in-flight login result", async () => {
  let resolve;
  const coordinator = new WechatLoginCoordinator(
    {
      login: () =>
        new Promise((r) => {
          resolve = r;
        }),
    },
    secure(),
  );
  const pending = coordinator.prepare();
  await Promise.resolve();
  coordinator.invalidate();
  resolve({ code: "wechatCode123" });
  assert.deepEqual(await pending, {
    status: "LOGIN_BLOCKED",
    reason: "STALE_ATTEMPT",
  });
});
test("new login invalidates earlier in-flight attempt", async () => {
  let resolve;
  let count = 0;
  const coordinator = new WechatLoginCoordinator(
    {
      login: () =>
        ++count === 1
          ? new Promise((r) => {
              resolve = r;
            })
          : Promise.resolve({ code: "newCode123" }),
    },
    secure(),
  );
  const old = coordinator.prepare();
  const newer = await coordinator.prepare();
  resolve({ code: "oldCode123" });
  assert.equal(newer.status, "CODE_READY_FOR_TRUSTED_SERVER");
  assert.deepEqual(await old, {
    status: "LOGIN_BLOCKED",
    reason: "STALE_ATTEMPT",
  });
});

test("rejects repeated identifiers across login attempts rather than reusing a nonce", async () => {
  let calls = 0;
  const coordinator = new WechatLoginCoordinator(
    {
      login: async () => {
        calls++;
        return { code: "wechatCode123" };
      },
    },
    {
      randomBytes: (() => {
        let n = 0;
        return () => new Uint8Array(16).fill(++n % 2 ? 1 : 2);
      })(),
    },
  );
  assert.equal(
    (await coordinator.prepare()).status,
    "CODE_READY_FOR_TRUSTED_SERVER",
  );
  assert.deepEqual(await coordinator.prepare(), {
    status: "LOGIN_BLOCKED",
    reason: "SECURE_RANDOM_UNAVAILABLE",
  });
  assert.equal(calls, 1);
});

test("cancellation wins over an in-flight wx.login rejection", async () => {
  let reject;
  const coordinator = new WechatLoginCoordinator(
    {
      login: () =>
        new Promise((_, r) => {
          reject = r;
        }),
    },
    secure(),
  );
  const pending = coordinator.prepare();
  await Promise.resolve();
  coordinator.invalidate();
  reject(new Error("wx.login failed after logout"));
  assert.deepEqual(await pending, {
    status: "LOGIN_BLOCKED",
    reason: "STALE_ATTEMPT",
  });
});

// A synchronous entropy adapter may invalidate the attempt (e.g. actor switch)
// before throwing. Cancellation must win over entropy failure.
test("invalidation during entropy failure reports stale attempt and never calls login", async () => {
  let calls = 0;
  let coordinator;
  const random = {
    randomBytes: () => {
      coordinator.invalidate();
      throw new Error("entropy lost");
    },
  };
  coordinator = new WechatLoginCoordinator(
    {
      login: async () => {
        calls++;
        return { code: "abcd" };
      },
    },
    random,
  );
  assert.deepEqual(await coordinator.prepare(), {
    status: "LOGIN_BLOCKED",
    reason: "STALE_ATTEMPT",
  });
  assert.equal(calls, 0);
});
