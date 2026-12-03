export type VenueSheetState = "collapsed" | "half" | "expanded";

export const DEFAULT_VENUE_SHEET_STATE: VenueSheetState = "half";

export function venueSheetRatio(state: VenueSheetState): number {
  return { collapsed: 0.25, half: 0.5, expanded: 0.9 }[state];
}

export function stepVenueSheet(
  state: VenueSheetState,
  direction: "expand" | "collapse",
): VenueSheetState {
  if (direction === "expand") {
    return state === "collapsed" ? "half" : "expanded";
  }
  return state === "expanded" ? "half" : "collapsed";
}

export function venueSheetHeight(
  state: VenueSheetState,
  availableHeight: number,
): number {
  if (!isFinite(availableHeight) || availableHeight <= 0) {
    return 0;
  }
  return availableHeight * venueSheetRatio(state);
}

// Positive deltaY moves the handle down; ties retain the starting state.
export function venueSheetStateAfterDrag(
  state: VenueSheetState,
  deltaY: number,
  availableHeight: number,
): VenueSheetState {
  if (!isFinite(deltaY) || !isFinite(availableHeight) || availableHeight <= 0) {
    return state;
  }
  const target = venueSheetRatio(state) - deltaY / availableHeight;
  if (target < 0.375) return "collapsed";
  if (target > 0.7) return "expanded";
  if (target === 0.375 && state === "collapsed") return state;
  if (target === 0.7 && state === "expanded") return state;
  return "half";
}
