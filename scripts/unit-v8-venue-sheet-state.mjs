import assert from "node:assert/strict";
import {
  DEFAULT_VENUE_SHEET_STATE,
  stepVenueSheet,
  venueSheetRatio,
  venueSheetHeight,
  venueSheetStateAfterDrag,
} from "../src/utils/venueSheetState.ts";

assert.equal(DEFAULT_VENUE_SHEET_STATE, "half");
assert.equal(venueSheetRatio("collapsed"), 0.25);
assert.equal(venueSheetRatio("half"), 0.5);
assert.equal(venueSheetRatio("expanded"), 0.9);
assert.equal(stepVenueSheet("collapsed", "expand"), "half");
assert.equal(stepVenueSheet("half", "expand"), "expanded");
assert.equal(stepVenueSheet("expanded", "expand"), "expanded");
assert.equal(stepVenueSheet("expanded", "collapse"), "half");
assert.equal(stepVenueSheet("half", "collapse"), "collapsed");
assert.equal(stepVenueSheet("collapsed", "collapse"), "collapsed");
assert.equal(venueSheetHeight("collapsed", 800), 200);
assert.equal(venueSheetHeight("half", 800), 400);
assert.equal(venueSheetHeight("expanded", 800), 720);
assert.equal(venueSheetHeight("half", 0), 0);
assert.equal(venueSheetHeight("half", -1), 0);
assert.equal(venueSheetHeight("half", NaN), 0);
assert.equal(venueSheetHeight("half", Infinity), 0);
assert.equal(venueSheetHeight("half", -Infinity), 0);
assert.equal(venueSheetHeight("collapsed", 801.5), 200.375);

assert.equal(venueSheetStateAfterDrag("half", 0, 800), "half");
assert.equal(venueSheetStateAfterDrag("half", -161, 800), "expanded");
assert.equal(venueSheetStateAfterDrag("half", 101, 800), "collapsed");
assert.equal(venueSheetStateAfterDrag("half", -159, 800), "half");
assert.equal(venueSheetStateAfterDrag("half", 99, 800), "half");
assert.equal(venueSheetStateAfterDrag("collapsed", -600, 800), "expanded");
assert.equal(venueSheetStateAfterDrag("expanded", 600, 800), "collapsed");
assert.equal(venueSheetStateAfterDrag("collapsed", 1000, 800), "collapsed");
assert.equal(venueSheetStateAfterDrag("expanded", -1000, 800), "expanded");
assert.equal(venueSheetStateAfterDrag("half", 100, 800), "half");
assert.equal(venueSheetStateAfterDrag("collapsed", -100, 800), "collapsed");
assert.equal(venueSheetStateAfterDrag("half", -160, 800), "half");
assert.equal(venueSheetStateAfterDrag("expanded", 160, 800), "expanded");
assert.equal(venueSheetStateAfterDrag("half", NaN, 800), "half");
assert.equal(venueSheetStateAfterDrag("half", Infinity, 800), "half");
assert.equal(venueSheetStateAfterDrag("half", 100, 0), "half");
assert.equal(venueSheetStateAfterDrag("half", 100, -1), "half");
assert.equal(venueSheetStateAfterDrag("half", 100, NaN), "half");
assert.equal(venueSheetStateAfterDrag("half", 100, Infinity), "half");
assert.equal(venueSheetStateAfterDrag("half", -81, 400), "expanded");
console.log("39/39 venue sheet state assertions passed");
