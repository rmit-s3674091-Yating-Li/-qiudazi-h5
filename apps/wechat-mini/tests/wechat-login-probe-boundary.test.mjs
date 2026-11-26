import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(
  new URL("../src/pages/wechat-login-probe/index.tsx", import.meta.url),
  "utf8",
);
test("probe does not expose or persist a one-time code or fabricate a session", () => {
  assert.match(page, /createWechatLoginRuntime\(Taro, entropy\)/);
  assert.match(page, /return globalThis\.crypto/);
  assert.doesNotMatch(page, /detectRuntimeEntropy\(globalThis\)/);
  assert.match(page, /runtime\.current\?\.invalidate\(\)/);
  assert.match(page, /CODE_READY_ONLY_NO_SESSION/);
  assert.doesNotMatch(
    page,
    /setStorage|console\.|outcome\.attempt\.(code|nonce|requestId)|setSession|signInWithPassword/,
  );
});
