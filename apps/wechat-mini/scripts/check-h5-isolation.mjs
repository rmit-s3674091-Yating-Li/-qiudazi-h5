import test from "node:test";
import assert from "node:assert/strict";

const MINI_PREFIXES = [
  "apps/wechat-mini/",
  "docs/V8_WECHAT_MINI_ISOLATION.md",
  "docs/V8_WECHAT_MINI_G2_STATE.json",
  ".github/workflows/wechat-mini-g2.yml",
];

export function isMiniOnlyPath(path) {
  return MINI_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(prefix),
  );
}

export function assertMiniOnlyChanges(paths) {
  const forbidden = paths.filter((path) => !isMiniOnlyPath(path));
  if (forbidden.length) {
    throw new Error(`H5_FREEZE_VIOLATION: ${forbidden.join(",")}`);
  }
  return paths;
}

if (process.argv[1]?.endsWith("check-h5-isolation.mjs")) {
  const paths = process.argv.slice(2);
  assertMiniOnlyChanges(paths);
  console.log(`H5_FREEZE_PASSED: ${paths.length} mini-only paths`);
}

test("mini-only change set is accepted", () => {
  assert.deepEqual(
    assertMiniOnlyChanges([
      "apps/wechat-mini/src/core/example.ts",
      "apps/wechat-mini/tests/example.test.mjs",
      "docs/V8_WECHAT_MINI_G2_STATE.json",
    ]),
    [
      "apps/wechat-mini/src/core/example.ts",
      "apps/wechat-mini/tests/example.test.mjs",
      "docs/V8_WECHAT_MINI_G2_STATE.json",
    ],
  );
});

test("H5 source, workflow and deployment files are rejected", () => {
  for (const path of [
    "src/components/VenueMapPicker.tsx",
    "src/utils/mapProvider.ts",
    "api/venue-search.js",
    ".github/workflows/build.yml",
    "vercel.json",
  ]) {
    assert.throws(() => assertMiniOnlyChanges([path]), /H5_FREEZE_VIOLATION/);
  }
});
