import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { browserMapProvider, type VenuePlace } from "../utils/mapProvider";
import {
  localPhotonCityCenter,
  photonCityBBox,
  reversePhotonPlace,
  searchPhotonCityPlaces,
} from "../utils/photonSearch";
import { collectVenueSearch } from "../domain/VenueSearchResolution";
import { qualifyVenueSearchTerm } from "../domain/VenueCitySearch";
import { venueGeolocationFeedback } from "../domain/VenueGeolocationFeedback";
import {
  DEFAULT_VENUE_SHEET_STATE,
  venueSheetRatio,
  venueSheetStateAfterDrag,
  type VenueSheetState,
} from "../utils/venueSheetState";
import "../venue-v3.css";

declare global {
  interface Window {
    L?: any;
  }
}
function ensureLeaflet(): Promise<any> {
  if (window.L) return Promise.resolve(window.L);
  return new Promise((resolve, reject) => {
    if (!document.querySelector("link[data-leaflet]")) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      link.dataset.leaflet = "1";
      document.head.appendChild(link);
    }
    const existing = document.querySelector(
        "script[data-leaflet]",
      ) as HTMLScriptElement | null,
      done = () =>
        window.L ? resolve(window.L) : reject(new Error("MAP_LOAD_FAILED"));
    if (existing) {
      existing.addEventListener("load", done, { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("MAP_LOAD_FAILED")),
        { once: true },
      );
      return;
    }
    const script = document.createElement("script");
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.async = true;
    script.dataset.leaflet = "1";
    script.onload = done;
    script.onerror = () => reject(new Error("MAP_LOAD_FAILED"));
    document.head.appendChild(script);
  });
}
type PickedPlace = Pick<
  VenuePlace,
  "name" | "address" | "provider" | "placeId"
>;
type ReverseSuggestion = PickedPlace & {
  isVenueName: boolean;
};
function normalizeText(value: string) {
  return value.replace(/[\s·•・()（）\-_/]/g, "").toLowerCase();
}
function mergePlaces(groups: readonly VenuePlace[][]) {
  const seen = new Set<string>(),
    merged: VenuePlace[] = [];
  for (const group of groups)
    for (const item of group) {
      const key = item.placeId
        ? `${item.provider}:${item.placeId}`
        : `${normalizeText(item.name)}|${normalizeText(item.address)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  return merged;
}
function coreSearchTerm(term: string) {
  return normalizeText(term).replace(
    /网球运动中心|网球俱乐部|网球中心|网球场|体育中心|运动中心|体育馆|运动馆|场馆|球场|网球|中心/g,
    "",
  );
}
function fuzzyCoverage(candidate: string, core: string) {
  if (!core) return 0;
  const chars = Array.from(new Set(core));
  if (!chars.length) return 0;
  return chars.filter((char) => candidate.includes(char)).length / chars.length;
}
function broadVenueCategory(needle: string) {
  return (
    ["网球", "体育", "运动", "球场", "公园"].find((token) =>
      needle.includes(token),
    ) || ""
  );
}
function rankPlaces(items: VenuePlace[], term: string) {
  const needle = normalizeText(term),
    core = coreSearchTerm(term),
    category = core ? "" : broadVenueCategory(needle),
    tennisQuery = needle.includes("网球") || needle.includes("tennis");
  return items
    .map((item, index) => {
      const name = normalizeText(item.name),
        address = normalizeText(item.address),
        haystack = `${name}${address}`,
        coverage = fuzzyCoverage(haystack, core);
      let score = 0;
      if (name === needle) score += 160;
      else if (name.startsWith(needle)) score += 130;
      else if (name.includes(needle)) score += 110;
      if (address.includes(needle)) score += 55;
      if (core && name.includes(core)) score += 85;
      else if (core && address.includes(core)) score += 45;
      score += coverage * 45;
      if (/网球|球场|体育|运动|公园/.test(item.name)) score += 12;
      return {
        item,
        index,
        score,
        coverage,
        direct:
          name.includes(needle) ||
          address.includes(needle) ||
          (core
            ? haystack.includes(core)
            : !!category && name.includes(category)),
      };
    })
    .filter(({ item, coverage, direct }) => {
      const candidateName = normalizeText(item.name);
      const knownShortAlias =
        core === "奥森" && candidateName.includes("奥林匹克森林");
      // A two-character distinctive core can be separated from its venue type
      // in the official POI name, e.g. 旗忠...网球中心. Match both in the name,
      // not only in the address, and never infer a tennis venue from a park.
      const shortCoreCategoryQuery =
        core.length === 2 && /网球|公园|体育/u.test(needle);
      const shortCoreCategoryMatch =
        candidateName.includes(core) &&
        ((needle.includes("网球") && candidateName.includes("网球")) ||
          (needle.includes("公园") && candidateName.includes("公园")) ||
          (needle.includes("体育") && candidateName.includes("体育")));
      // For short-core category searches, address-only overlap is too weak:
      // it can show an unrelated tennis facility on a road with the same name.
      const relevant = shortCoreCategoryQuery
        ? shortCoreCategoryMatch
        : direct || knownShortAlias || (core.length > 2 && coverage >= 0.75);
      return (
        relevant &&
        (!tennisQuery || /网球|tennis/i.test(`${item.name} ${item.address}`))
      );
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ item }) => item);
}

export function VenueMapPicker({
  initialLatitude,
  initialLongitude,
  initialCity,
  initialVenueName,
  initialAddress,
  initialPlaceId,
  initialProvider,
  language,
  onClose,
  onConfirm,
  onConfirmManual,
}: {
  initialLatitude?: number | null;
  initialLongitude?: number | null;
  initialCity?: string | null;
  initialVenueName?: string | null;
  initialAddress?: string | null;
  initialPlaceId?: string | null;
  initialProvider?: string | null;
  language: string;
  onClose: () => void;
  onConfirmManual: (name: string, address: string) => void;
  onConfirm: (lat: number, lng: number, place?: PickedPlace | null) => void;
}) {
  const en = language === "en",
    host = useRef<HTMLDivElement>(null),
    mapRef = useRef<any>(null),
    lookupTimer = useRef<number | null>(null),
    lookupSeq = useRef(0),
    dragged = useRef(false),
    searchSeq = useRef(0),
    locationSeq = useRef(0),
    searchInputRef = useRef<HTMLInputElement>(null);
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(
      initialLatitude != null && initialLongitude != null
        ? { lat: initialLatitude, lng: initialLongitude }
        : null,
    ),
    [place, setPlace] = useState<PickedPlace | null>(
      initialLatitude != null &&
        initialLongitude != null &&
        initialPlaceId &&
        initialProvider &&
        initialProvider !== "manual_pin" &&
        initialVenueName?.trim()
        ? {
            name: initialVenueName.trim(),
            address: (initialAddress || "").trim(),
            provider: initialProvider,
            placeId: initialPlaceId,
          }
        : null,
    ),
    [manualName, setManualName] = useState(initialVenueName || ""),
    [manualAddress, setManualAddress] = useState(initialAddress || ""),
    [addressNeedsConfirmation, setAddressNeedsConfirmation] = useState(false),
    [reverseAddressSuggestion, setReverseAddressSuggestion] = useState(""),
    [reversePlaceSuggestion, setReversePlaceSuggestion] =
      useState<ReverseSuggestion | null>(null),
    [resolving, setResolving] = useState(false),
    [cityFallback, setCityFallback] = useState(false),
    [error, setError] = useState("");
  const [query, setQuery] = useState(initialVenueName || initialAddress || ""),
    [results, setResults] = useState<VenuePlace[]>([]),
    [searching, setSearching] = useState(false),
    [searchOpen, setSearchOpen] = useState(false),
    [searchCompleted, setSearchCompleted] = useState(false);
  const [sheetState, setSheetState] = useState<VenueSheetState>(
    DEFAULT_VENUE_SHEET_STATE,
  );
  const sheetDrag = useRef<{ pointerId: number; startY: number } | null>(null);
  const latestPosition = useRef(position);
  function invalidateReverseLookup() {
    searchSeq.current++;
    setSearching(false);
    setResults([]);
    setSearchCompleted(false);
    setSearchOpen(false);
    setReversePlaceSuggestion(null);
    if (lookupTimer.current !== null) {
      window.clearTimeout(lookupTimer.current);
      lookupTimer.current = null;
    }
    lookupSeq.current++;
    setResolving(false);
  }
  function applyPlace(result: VenuePlace, zoom = 15) {
    searchInputRef.current?.blur();
    locationSeq.current++;
    invalidateReverseLookup();
    searchSeq.current++;
    setSearching(false);
    setSearchCompleted(false);
    setError("");
    const next = { lat: result.latitude, lng: result.longitude };
    latestPosition.current = next;
    setPosition(next);
    setPlace({
      name: result.name,
      address: result.address,
      provider: result.provider,
      placeId: result.placeId,
    });
    setCityFallback(false);
    setSearchOpen(false);
    setResults([]);
    setQuery(result.name);
    setManualName(result.name);
    setManualAddress(result.address);
    setAddressNeedsConfirmation(false);
    setReverseAddressSuggestion("");
    mapRef.current?.setView([next.lat, next.lng], zoom);
  }
  async function searchPlaces(termInput = query) {
    const term = termInput.trim();
    if (term.length < 2) return;
    const seq = ++searchSeq.current;
    setError("");
    setResults([]);
    setSearchCompleted(false);
    setSearchOpen(true);
    setSearching(true);
    try {
      // City-boundary lookup is optional: it must not prevent a direct POI search.
      // Without verified bounds, results are unbounded and require user verification.
      // Direct POI search must not wait for a city-boundary lookup.
      // City membership is unverified until the user checks the suggestion.
      const cityBoundsUnavailable = !!initialCity?.trim();
      void cityBoundsUnavailable;
      if (seq !== searchSeq.current) return;
      // Beijing's demo search resolves this colloquial query to gates rather
      // than the park. Expand the query, never the returned place identity.
      const localQuery =
        photonCityBBox(initialCity ?? undefined) &&
        term.normalize("NFKC") === "绿心公园"
          ? "城市绿心森林公园"
          : qualifyVenueSearchTerm(term, initialCity);
      const variants = [localQuery];
      const { groups, hadFailure, cancelled } =
        await collectVenueSearch<VenuePlace>(
          variants,
          (variant) =>
            searchPhotonCityPlaces(
              variant,
              initialCity ?? undefined,
              undefined,
              /[㐀-鿿]/u.test(term) ? "default" : "en",
            ),
          () => seq === searchSeq.current,
          (groups) =>
            rankPlaces(mergePlaces(groups), term).some(
              (item) => normalizeText(item.name) === normalizeText(term),
            ),
        );
      if (cancelled) return;
      const found = rankPlaces(mergePlaces(groups), term).slice(0, 12);
      setResults(found);
      // City-boundary lookup is an optional accuracy aid, not a POI provider.
      // Its failure must not turn a successful empty search into an outage.
      const incomplete = hadFailure;
      setSearchCompleted(!incomplete || found.length > 0);
      if (incomplete) {
        setError(
          en
            ? found.length
              ? "Some search sources are unavailable. Please verify the suggestions."
              : "Search is temporarily unavailable. You can still move the map or enter the venue manually."
            : found.length
              ? "部分地点搜索服务异常，请核对候选地点的名称与地址。"
              : "地点搜索服务异常，无法确认是否有匹配地点；可拖动地图或返回手填比赛场馆。",
        );
      }
    } catch {
      if (seq === searchSeq.current) {
        setResults([]);
        setSearchCompleted(false);
        setError(
          en
            ? "Search is temporarily unavailable. You can still move the map or enter the venue manually."
            : "地点搜索服务暂时不可用，你仍可以拖动地图或返回手填比赛场馆。",
        );
      }
    } finally {
      if (seq === searchSeq.current) setSearching(false);
    }
  }
  useEffect(() => {
    let active = true;
    const initialTerm = (initialVenueName || initialAddress || "").trim();
    // StrictMode replays mount effects; only the live setup starts a search.
    queueMicrotask(() => {
      if (active && initialTerm.length >= 2) void searchPlaces(initialTerm);
    });
    return () => {
      active = false;
    };
  }, []);
  function resolveReadablePlace(next: { lat: number; lng: number }) {
    if (lookupTimer.current !== null) window.clearTimeout(lookupTimer.current);
    const seq = ++lookupSeq.current;
    setResolving(true);
    lookupTimer.current = window.setTimeout(() => {
      void (async () => {
        let found: VenuePlace | null = null;
        try {
          found = await reversePhotonPlace(
            next.lat,
            next.lng,
            undefined,
            en ? "en" : "default",
          );
        } catch {}
        if (seq !== lookupSeq.current) return;
        const foundName = found?.name?.trim() || "";
        const isVenueName =
          !!foundName &&
          !/(道路|路|街|巷|号|区|县|市|省)$/u.test(foundName) &&
          !/(highway|road|street|county|district|province|city)/i.test(
            foundName,
          ) &&
          /\b(sport|leisure|amenity|tourism|shop|building)\b/i.test(
            `${(found as VenuePlace & { osmKey?: string }).osmKey || ""} ${(found as VenuePlace & { osmValue?: string }).osmValue || ""}`,
          );
        setReverseAddressSuggestion(found?.address || "");
        setReversePlaceSuggestion(
          found?.address
            ? {
                name: isVenueName ? foundName : "",
                address: found.address,
                provider: found.provider,
                placeId: found.placeId,
                isVenueName,
              }
            : null,
        );
      })().finally(() => {
        if (seq === lookupSeq.current) setResolving(false);
      });
    }, 400);
  }
  useEffect(() => {
    let cancelled = false;
    void ensureLeaflet()
      .then((L) => {
        if (cancelled || !host.current) return;
        const fallback = { lat: 35.8617, lng: 104.1954 },
          start = latestPosition.current ?? fallback;
        const map = L.map(host.current, { zoomControl: false }).setView(
          [start.lat, start.lng],
          latestPosition.current ? 15 : 5,
        );
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: "© OpenStreetMap contributors",
        }).addTo(map);
        map.on("dragstart", () => {
          dragged.current = true;
          locationSeq.current++;
          invalidateReverseLookup();
        });
        map.on("moveend", () => {
          if (!dragged.current) return;
          dragged.current = false;
          const c = map.getCenter(),
            next = { lat: c.lat, lng: c.lng };
          latestPosition.current = next;
          setPosition(next);
          setAddressNeedsConfirmation(true);
          setReverseAddressSuggestion("");
          setReversePlaceSuggestion(null);
          setCityFallback(false);
          // A moved pin invalidates POI identity, not user-entered venue details.
          setPlace((current) => ({
            name: current?.name || initialVenueName || "",
            address: "",
            provider: "manual_pin",
            placeId: null,
          }));
          setSearchOpen(false);
          resolveReadablePlace(next);
        });
        mapRef.current = map;
        setTimeout(() => map.invalidateSize(), 0);
        if (latestPosition.current) {
          if (lookupSeq.current === 0 && !(initialVenueName || initialAddress))
            resolveReadablePlace(latestPosition.current);
        } else {
          const beijing = { latitude: 39.9042, longitude: 116.4074 };
          const center = localPhotonCityCenter(initialCity ?? undefined, {
            北京: beijing,
            北京市: beijing,
            Beijing: beijing,
            beijing: beijing,
            Peking: beijing,
          });
          if (center && !cancelled && !latestPosition.current) {
            setCityFallback(true);
            map.setView([center.latitude, center.longitude], 12);
          }
        }
      })
      .catch(() =>
        setError(en ? "Map could not be loaded." : "地图暂时无法加载。"),
      );
    return () => {
      cancelled = true;
      locationSeq.current++;
      if (lookupTimer.current !== null)
        window.clearTimeout(lookupTimer.current);
      lookupSeq.current++;
      searchSeq.current++;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);
  function locate() {
    const seq = ++locationSeq.current;
    invalidateReverseLookup();
    setError("");
    // Reuse the same browser geolocation classification as the event form.
    void browserMapProvider
      .getCurrentPosition()
      .then((coords) => {
        if (seq !== locationSeq.current) return;
        const next = { lat: coords.latitude, lng: coords.longitude };
        latestPosition.current = next;
        setPosition(next);
        setAddressNeedsConfirmation(true);
        setReverseAddressSuggestion("");
        setReversePlaceSuggestion(null);
        setPlace((current) => ({
          name: current?.name || initialVenueName || "",
          address: "",
          provider: "device_geolocation",
          placeId: null,
        }));
        setCityFallback(false);
        setSearchOpen(false);
        mapRef.current?.setView([next.lat, next.lng], 15);
        resolveReadablePlace(next);
      })
      .catch((error) => {
        if (seq === locationSeq.current)
          setError(venueGeolocationFeedback(error, en));
      });
  }
  const originalSelection =
    !!position &&
    position.lat === initialLatitude &&
    position.lng === initialLongitude;
  const selectedName = cityFallback
      ? en
        ? "Move the map to the exact venue"
        : "请拖动地图确认场馆"
      : resolving
        ? en
          ? "Finding this place…"
          : "正在识别这个位置…"
        : place?.name ||
          (originalSelection ? initialVenueName : "") ||
          (position
            ? en
              ? "Selected map location"
              : "已选择地图位置"
            : en
              ? "Search or move the map"
              : "搜索场馆，或拖动地图"),
    selectedAddress = cityFallback
      ? en
        ? "The map is centered on the event city. Search for the venue or move the map to its exact location."
        : "已定位到赛事城市范围。请搜索场馆，或拖动地图到准确位置。"
      : resolving
        ? en
          ? "Looking up a readable nearby address."
          : "正在获取附近可读地址。"
        : addressNeedsConfirmation && reversePlaceSuggestion?.address
          ? reversePlaceSuggestion.address
          : place?.address ||
            (originalSelection ? initialAddress : "") ||
            (position
              ? en
                ? "No readable address was found yet. You can keep the original details or use coordinates only."
                : "暂未识别到可用地址，可保留原信息或仅使用坐标。"
              : en
                ? "Search by venue name or address; you can also drag the map directly."
                : "可按场馆名称或地址搜索，也可以直接拖动地图。"),
    canConfirm =
      !!position && !cityFallback && !searchOpen && !addressNeedsConfirmation,
    noResultsCopy = en
      ? "No matching places found. Try a shorter venue name."
      : "没有找到匹配地点。可尝试简短名称，或拖动地图手动选点。";
  function beginSheetDrag(event: PointerEvent<HTMLButtonElement>) {
    sheetDrag.current = { pointerId: event.pointerId, startY: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function finishSheetDrag(event: PointerEvent<HTMLButtonElement>) {
    const drag = sheetDrag.current;
    sheetDrag.current = null;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const availableHeight = window.visualViewport?.height || window.innerHeight;
    setSheetState((current) =>
      venueSheetStateAfterDrag(
        current,
        event.clientY - drag.startY,
        availableHeight,
      ),
    );
  }
  function cancelSheetDrag() {
    sheetDrag.current = null;
  }
  useEffect(() => {
    const refreshMap = () => {
      window.setTimeout(() => mapRef.current?.invalidateSize(), 0);
    };
    refreshMap();
    window.visualViewport?.addEventListener("resize", refreshMap);
    window.addEventListener("resize", refreshMap);
    return () => {
      window.visualViewport?.removeEventListener("resize", refreshMap);
      window.removeEventListener("resize", refreshMap);
    };
  }, [sheetState]);
  return (
    <div
      className="venue-map-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={en ? "Pick venue" : "选择场馆"}
    >
      <div
        className="venue-map-panel venue-picker-v2 venue-picker-v3"
        data-sheet-state={sheetState}
        style={
          {
            "--venue-sheet-ratio": venueSheetRatio(sheetState),
          } as CSSProperties
        }
      >
        <div className="venue-picker-topbar">
          <button
            type="button"
            className="icon-button venue-picker-back"
            onClick={onClose}
            aria-label={en ? "Back" : "返回"}
          >
            ‹
          </button>
          <strong>{en ? "Choose venue" : "选择场馆"}</strong>
          <span aria-hidden="true" />
        </div>
        <div className="venue-map-wrap venue-picker-map">
          <div ref={host} className="venue-map-canvas" />
          <div
            className="venue-map-crosshair venue-picker-pin"
            aria-hidden="true"
          >
            ●
          </div>
          <button
            type="button"
            className="venue-map-locate icon-button"
            data-control="venue-picker-current"
            onClick={locate}
            aria-label={
              en
                ? "My location (Use current location)"
                : "定位到我（使用当前位置）"
            }
          >
            ◎
          </button>
        </div>
        <section
          className="venue-picker-sheet"
          aria-label={en ? "Venue details" : "场馆信息"}
        >
          <button
            type="button"
            className="venue-picker-handle"
            aria-label={en ? "Adjust venue details panel" : "调整场馆信息面板"}
            onPointerDown={beginSheetDrag}
            onPointerUp={finishSheetDrag}
            onPointerCancel={cancelSheetDrag}
          >
            <span aria-hidden="true" />
          </button>
          <div className="venue-picker-scroll">
            <form
              className="venue-picker-search"
              onSubmit={(e) => {
                e.preventDefault();
                setSearchOpen(true);
                void searchPlaces();
              }}
            >
              <span className="venue-picker-city">
                {initialCity || (en ? "City" : "城市")}
              </span>
              <input
                ref={searchInputRef}
                value={query}
                onChange={(e) => {
                  const value = e.target.value;
                  searchSeq.current++;
                  setQuery(value);
                  setError("");
                  setResults([]);
                  setSearchCompleted(false);
                  setReversePlaceSuggestion(null);
                  setSearching(false);
                  setSearchOpen(value.trim().length >= 2);
                }}
                onFocus={() => {
                  if (results.length) setSearchOpen(true);
                }}
                placeholder={en ? "Search venue or address" : "搜索场馆 / 地址"}
              />
              <button
                type="submit"
                className="secondary venue-picker-search-button"
                aria-label={en ? "Search venues" : "搜索场馆"}
                disabled={searching || query.trim().length < 2}
              >
                {searching
                  ? en
                    ? "Searching…"
                    : "搜索中…"
                  : en
                    ? "Search"
                    : "搜索"}
              </button>
            </form>
            {searchOpen && (
              <div className="venue-picker-results">
                <div className="venue-picker-results-meta">
                  {searching
                    ? en
                      ? "Searching nearby places…"
                      : "正在搜索相关地点…"
                    : results.length
                      ? en
                        ? `${results.length} suggestions`
                        : `找到 ${results.length} 个候选`
                      : ""}
                </div>
                {results.length ? (
                  results.map((result) => (
                    <button
                      type="button"
                      key={`${result.placeId || result.name}-${result.latitude}-${result.longitude}`}
                      className="venue-picker-result"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyPlace(result)}
                    >
                      <strong>{result.name}</strong>
                      <span>{result.address}</span>
                    </button>
                  ))
                ) : !searching && !error && searchCompleted ? (
                  <p className="muted small">{noResultsCopy}</p>
                ) : null}
              </div>
            )}
            {!searchOpen && (
              <section
                className="venue-picker-selection-section"
                aria-live="polite"
              >
                <div className="venue-picker-section-heading">
                  <strong>{en ? "Selected position" : "当前选中位置"}</strong>
                  <span aria-hidden="true">⌖</span>
                </div>
                <div
                  className={`venue-map-selection${position ? " is-selected" : ""}`}
                >
                  <div className="venue-picker-selected-row">
                    <span className="venue-picker-radio" aria-hidden="true">
                      {position ? "✓" : "⌖"}
                    </span>
                    <div>
                      <strong>{selectedName}</strong>
                      <p className="muted small">{selectedAddress}</p>
                    </div>
                  </div>
                </div>
              </section>
            )}
            {searchOpen && !searching && (
              <button
                type="button"
                className="secondary full"
                onClick={() => setSearchOpen(false)}
              >
                {en
                  ? "Use manual details / map pin"
                  : "使用手填信息 / 地图选点"}
              </button>
            )}
            {addressNeedsConfirmation && (
              <section
                className="venue-picker-suggestion venue-picker-suggested-address"
                aria-live="polite"
              >
                <div className="venue-picker-section-heading">
                  <strong>
                    {en ? "Nearby place found" : "附近识别到更匹配的地点"}
                  </strong>
                  <span aria-hidden="true">⌖</span>
                </div>
                {reversePlaceSuggestion?.address ? (
                  <div className="venue-picker-suggestion-card">
                    <strong>
                      {reversePlaceSuggestion.isVenueName
                        ? reversePlaceSuggestion.name
                        : en
                          ? "Readable address"
                          : "可用地址"}
                    </strong>
                    <span>{reversePlaceSuggestion.address}</span>
                  </div>
                ) : (
                  <p className="muted small">
                    {en
                      ? "No matching place was found at this position."
                      : "这里暂未识别到可用地点。"}
                  </p>
                )}
                {reversePlaceSuggestion?.address && (
                  <div className="venue-picker-suggestion-actions">
                    <button
                      type="button"
                      className="venue-picker-primary-action"
                      onClick={() => {
                        const suggestion = reversePlaceSuggestion;
                        if (suggestion.isVenueName && suggestion.name) {
                          setManualName(suggestion.name);
                          setPlace(suggestion);
                        } else {
                          setPlace((current) => ({
                            name: current?.name || manualName.trim(),
                            address: suggestion.address,
                            provider: "manual_pin",
                            placeId: null,
                          }));
                        }
                        setManualAddress(suggestion.address);
                        setAddressNeedsConfirmation(false);
                        setReverseAddressSuggestion("");
                        setReversePlaceSuggestion(null);
                      }}
                    >
                      {en ? "Use this place" : "使用此地点"}
                      <span>
                        {en
                          ? "Sync venue name and address"
                          : "同步更新场馆名称和地址"}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="venue-picker-secondary-action"
                      onClick={() => {
                        if (!reversePlaceSuggestion) return;
                        setManualAddress(reversePlaceSuggestion.address);
                        setPlace((current) => ({
                          name: current?.name || manualName.trim(),
                          address: reversePlaceSuggestion.address,
                          provider: "manual_pin",
                          placeId: null,
                        }));
                        setAddressNeedsConfirmation(false);
                        setReverseAddressSuggestion("");
                        setReversePlaceSuggestion(null);
                      }}
                    >
                      {en ? "Update address only" : "仅更新地址"}
                      <span>
                        {en ? "Keep current venue name" : "保留当前场馆名称"}
                      </span>
                    </button>
                  </div>
                )}
              </section>
            )}
            <section className="venue-picker-manual-section">
              <div className="venue-picker-section-heading">
                <strong>
                  {en ? "Venue details to save" : "待保存的场馆信息"}
                </strong>
                <span aria-hidden="true">✎</span>
              </div>
              <div className="venue-picker-manual-fields">
                <label htmlFor="venue-picker-manual-name">
                  {en ? "Venue name" : "场馆名称"}
                </label>
                <input
                  id="venue-picker-manual-name"
                  value={manualName}
                  onChange={(e) => {
                    setManualName(e.target.value);
                    setPlace((current) =>
                      current?.placeId
                        ? { ...current, provider: "manual_pin", placeId: null }
                        : current,
                    );
                  }}
                  placeholder={en ? "Enter venue name" : "手动输入场馆名称"}
                />
                <label htmlFor="venue-picker-manual-address">
                  {en ? "Address" : "地址"}
                </label>
                <input
                  id="venue-picker-manual-address"
                  value={manualAddress}
                  onChange={(e) => {
                    setManualAddress(e.target.value);
                    setAddressNeedsConfirmation(false);
                    setReverseAddressSuggestion("");
                    setReversePlaceSuggestion(null);
                    setPlace((current) =>
                      current?.placeId
                        ? { ...current, provider: "manual_pin", placeId: null }
                        : current,
                    );
                  }}
                  placeholder={en ? "Enter address" : "手动输入地址"}
                />
              </div>
            </section>
            {addressNeedsConfirmation && !reversePlaceSuggestion?.address && (
              <div className="notice">
                <p>
                  {en
                    ? "Location changed. Review the saved address before confirming."
                    : "位置已改变，请核对地址后再确认；原地址已保留。"}
                </p>
                <button
                  type="button"
                  className="venue-picker-keep-address"
                  onClick={() => setAddressNeedsConfirmation(false)}
                >
                  {en ? "Keep original address" : "保留原地址"}
                </button>
                <button
                  type="button"
                  className="venue-picker-coordinate-only"
                  onClick={() => {
                    setManualAddress("");
                    setAddressNeedsConfirmation(false);
                  }}
                >
                  {en ? "Use coordinates only" : "仅使用坐标"}
                </button>
              </div>
            )}
            {error && <p className="error-text">{error}</p>}
            {!position && (
              <button
                type="button"
                className="secondary full"
                disabled={!manualName.trim() && !manualAddress.trim()}
                onClick={() =>
                  onConfirmManual(manualName.trim(), manualAddress.trim())
                }
              >
                {en
                  ? "Confirm without map location"
                  : "确认手填场馆（不含定位）"}
              </button>
            )}
          </div>
          <button
            type="button"
            className="full venue-picker-confirm"
            disabled={!canConfirm}
            onClick={() =>
              position &&
              canConfirm &&
              onConfirm(position.lat, position.lng, {
                name: manualName.trim(),
                address: manualAddress.trim(),
                // Preserve an explicitly selected POI only while its identity
                // fields remain unchanged. Edited details become a manual pin.
                provider:
                  place?.placeId &&
                  place.provider !== "manual_pin" &&
                  manualName.trim() === place.name &&
                  manualAddress.trim() === place.address
                    ? place.provider
                    : "manual_pin",
                placeId:
                  place?.placeId &&
                  place.provider !== "manual_pin" &&
                  manualName.trim() === place.name &&
                  manualAddress.trim() === place.address
                    ? place.placeId
                    : null,
              })
            }
          >
            {en ? "Confirm venue" : "确认场馆"}
          </button>
        </section>
      </div>
    </div>
  );
}
