import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync("src/components/VenueMapPicker.tsx", "utf8");
const style = readFileSync("src/venue-v3.css", "utf8");

for (const token of [
  "DEFAULT_VENUE_SHEET_STATE",
  "venueSheetStateAfterDrag",
  "onPointerDown={beginSheetDrag}",
  "onPointerUp={finishSheetDrag}",
  "venue-picker-scroll",
  "venue-picker-confirm",
  "venue-picker-suggested-address",
  "venue-picker-keep-address",
  "venue-picker-coordinate-only",
]) {
  assert.ok(source.includes(token), `missing UI contract token: ${token}`);
}

for (const token of [
  "--venue-sheet-ratio",
  "calc(var(--venue-sheet-ratio, 0.5) * 100dvh)",
  "touch-action: pan-y",
  "env(safe-area-inset-bottom)",
  "min-height: 50px",
  "venue-picker-handle",
]) {
  assert.ok(
    style.includes(token),
    `missing responsive style contract: ${token}`,
  );
}

console.log("V8 venue picker sheet UI contract passed");
