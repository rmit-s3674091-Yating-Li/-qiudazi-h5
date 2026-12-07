import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile("src/components/VenueMapPicker.tsx", "utf8");
const style = await readFile("src/venue-v3.css", "utf8");

for (const token of [
  "venue-picker-suggestion",
  "venue-picker-primary-action",
  "venue-picker-secondary-action",
  "Use this place",
  "使用此地点",
  "Update address only",
  "仅更新地址",
  "setManualName(suggestion.name)",
  "setManualAddress(suggestion.address)",
  "setReversePlaceSuggestion(null)",
]) {
  assert.ok(source.includes(token), `missing suggestion contract: ${token}`);
}

assert.ok(
  source.includes("isVenueName") &&
    source.includes("osmKey") &&
    source.includes("reversePlaceSuggestion?.address"),
  "reverse results must distinguish a credible venue name from an address-only result",
);
assert.doesNotMatch(
  source,
  /暂时无法识别这里的地址你仍可以确认该位置/u,
  "successful reverse lookup must not keep the old contradictory failure copy",
);
assert.doesNotMatch(
  source,
  /暂时无法核实城市边界，请确认候选地点确实位于所选城市/u,
  "bounded Photon search must not show a stale boundary warning",
);
assert.doesNotMatch(
  source,
  /className="secondary full venue-picker-current"/u,
  "current-location action belongs on the map as a floating control",
);
for (const token of [
  "venue-picker-section-heading",
  "venue-picker-suggestion-actions",
  "env(safe-area-inset-bottom)",
  "overflow-wrap: anywhere",
]) {
  assert.ok(style.includes(token), `missing mobile UI style: ${token}`);
}

console.log("V8 venue suggestion action and hierarchy contract passed");
