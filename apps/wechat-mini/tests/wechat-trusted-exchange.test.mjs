import test from "node:test";
import assert from "node:assert/strict";
import { TrustedExchangeGate } from "../src/core/wechat-trusted-exchange.ts";
const attempt = () => ({
  requestId: "a".repeat(32),
  nonce: "b".repeat(32),
  code: "wxCode_123",
});
test("accepted exchange is not a verified session", async () => {
  const gate = new TrustedExchangeGate({
    exchange: async ({ requestId }) => ({
      status: "ACCEPTED_FOR_SERVER_VERIFICATION",
      requestId,
    }),
  });
  assert.deepEqual(await gate.exchange(attempt()), {
    status: "TRUSTED_EXCHANGE_PENDING_VERIFICATION",
    requestId: "a".repeat(32),
  });
  assert.equal((await gate.exchange(attempt())).reason, "INVALID_ATTEMPT");
});
test("credential-bearing response fails closed", async () => {
  const gate = new TrustedExchangeGate({
    exchange: async ({ requestId }) => ({
      status: "ACCEPTED_FOR_SERVER_VERIFICATION",
      requestId,
      access_token: "secret",
    }),
  });
  assert.equal((await gate.exchange(attempt())).reason, "UNTRUSTED_RESPONSE");
});
test("server failure burns the one-time attempt", async () => {
  const gate = new TrustedExchangeGate({
    exchange: async () => {
      throw Error("network");
    },
  });
  assert.equal((await gate.exchange(attempt())).reason, "EXCHANGE_FAILED");
  assert.equal((await gate.exchange(attempt())).reason, "INVALID_ATTEMPT");
});
test("invalidation rejects late exchange results", async () => {
  let finish;
  const gate = new TrustedExchangeGate({
    exchange: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  const pending = gate.exchange(attempt());
  gate.invalidate();
  finish({
    status: "ACCEPTED_FOR_SERVER_VERIFICATION",
    requestId: "a".repeat(32),
  });
  assert.equal((await pending).reason, "STALE_ATTEMPT");
});
test("invalid attempt cannot dispatch", async () => {
  let called = false;
  const gate = new TrustedExchangeGate({
    exchange: async () => {
      called = true;
    },
  });
  assert.equal(
    (await gate.exchange({ ...attempt(), code: "bad code" })).reason,
    "INVALID_ATTEMPT",
  );
  assert.equal(called, false);
});
test("accessor and throwing proxy never dispatch", async () => {
  let called = false;
  const gate = new TrustedExchangeGate({
    exchange: async () => {
      called = true;
    },
  });
  const getter = {
    ...attempt(),
    get code() {
      throw Error("side effect");
    },
  };
  assert.equal((await gate.exchange(getter)).reason, "INVALID_ATTEMPT");
  const proxy = new Proxy(attempt(), {
    ownKeys() {
      throw Error("trap");
    },
  });
  assert.equal((await gate.exchange(proxy)).reason, "INVALID_ATTEMPT");
  assert.equal(called, false);
});

test("untrusted response accessors and throwing proxy fail closed without rejection", async () => {
  for (const response of [
    {
      get status() {
        throw Error("leak");
      },
      requestId: "a".repeat(32),
    },
    new Proxy(
      { status: "ACCEPTED_FOR_SERVER_VERIFICATION", requestId: "a".repeat(32) },
      {
        ownKeys() {
          throw Error("trap");
        },
      },
    ),
  ]) {
    const gate = new TrustedExchangeGate({ exchange: async () => response });
    assert.deepEqual(await gate.exchange(attempt()), {
      status: "EXCHANGE_BLOCKED",
      reason: "UNTRUSTED_RESPONSE",
    });
  }
});

test("hidden and symbol credential fields cannot bypass exact-key validation", async () => {
  for (const response of [
    Object.defineProperty(
      { status: "ACCEPTED_FOR_SERVER_VERIFICATION", requestId: "a".repeat(32) },
      "access_token",
      { value: "secret", enumerable: false },
    ),
    Object.assign(
      { status: "ACCEPTED_FOR_SERVER_VERIFICATION", requestId: "a".repeat(32) },
      { [Symbol("secret")]: "token" },
    ),
  ]) {
    const gate = new TrustedExchangeGate({ exchange: async () => response });
    assert.equal((await gate.exchange(attempt())).reason, "UNTRUSTED_RESPONSE");
  }
  let calls = 0;
  const gate = new TrustedExchangeGate({
    exchange: async () => {
      calls++;
    },
  });
  const hidden = Object.defineProperty(attempt(), "token", {
    value: "secret",
    enumerable: false,
  });
  assert.equal((await gate.exchange(hidden)).reason, "INVALID_ATTEMPT");
  assert.equal(calls, 0);
});

test("proxy get trap cannot swap validated code or requestId during dispatch", async () => {
  let sent;
  const gate = new TrustedExchangeGate({
    exchange: async (input) => {
      sent = input;
      return {
        status: "ACCEPTED_FOR_SERVER_VERIFICATION",
        requestId: input.requestId,
      };
    },
  });
  const source = attempt();
  const malicious = new Proxy(source, {
    get(target, key) {
      return key === "code"
        ? "ATTACKER_CODE"
        : key === "requestId"
          ? "c".repeat(32)
          : Reflect.get(target, key);
    },
  });
  assert.deepEqual(await gate.exchange(malicious), {
    status: "TRUSTED_EXCHANGE_PENDING_VERIFICATION",
    requestId: source.requestId,
  });
  assert.deepEqual(sent, source);
});

test("cancellation wins over an in-flight exchange network rejection", async () => {
  let reject;
  const gate = new TrustedExchangeGate({
    exchange: () =>
      new Promise((_, r) => {
        reject = r;
      }),
  });
  const pending = gate.exchange({
    requestId: "a".repeat(32),
    nonce: "b".repeat(32),
    code: "wechatCode123",
  });
  gate.invalidate();
  reject(new Error("network failure after logout"));
  assert.deepEqual(await pending, {
    status: "EXCHANGE_BLOCKED",
    reason: "STALE_ATTEMPT",
  });
});
