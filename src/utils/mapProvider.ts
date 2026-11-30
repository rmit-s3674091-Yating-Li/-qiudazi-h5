export interface VenueCoordinates {
  latitude: number;
  longitude: number;
  provider: string;
  placeId?: string | null;
}
export interface VenuePlace extends VenueCoordinates {
  name: string;
  address: string;
  boundingBox?: [number, number, number, number] | null;
}
export interface MapProvider {
  getCurrentPosition(): Promise<VenueCoordinates>;
  searchPlaces(
    query: string,
    options?: {
      viewbox?: [number, number, number, number];
      bounded?: boolean;
      language?: string;
    },
  ): Promise<VenuePlace[]>;
  reverseGeocode(
    location: { latitude: number; longitude: number },
    language?: string,
  ): Promise<VenuePlace | null>;
  externalMapUrl(location: {
    latitude: number;
    longitude: number;
    name?: string | null;
  }): string;
  externalDirectionsUrl(location: {
    latitude: number;
    longitude: number;
    name?: string | null;
  }): string;
}
function valid(latitude: number, longitude: number) {
  return (
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180
  );
}
function hasNameContent(value: unknown): value is string {
  return (
    typeof value === "string" && value.split(",").some((part) => part.trim())
  );
}
function parsePlaceId(value: unknown): string | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? String(value)
    : typeof value === "string" && /^[1-9][0-9]*$/.test(value)
      ? value
      : null;
}
function parseCoordinate(value: unknown): number {
  return typeof value === "number"
    ? value
    : typeof value === "string" &&
        /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(
          value.trim(),
        )
      ? Number(value)
      : NaN;
}
function validSearchBounds(
  bounds: [number, number, number, number] | undefined,
) {
  if (!bounds) return false;
  const [south, north, west, east] = bounds;
  return (
    valid(south, west) && valid(north, east) && south <= north && west <= east
  );
}
function parseBoundingBox(
  value: unknown,
): [number, number, number, number] | null {
  if (!Array.isArray(value) || value.length !== 4) return null;
  const bounds = value.map(parseCoordinate) as [number, number, number, number];
  return validSearchBounds(bounds) ? bounds : null;
}
function withinSearchBounds(
  latitude: number,
  longitude: number,
  bounds: [number, number, number, number],
) {
  const [south, north, west, east] = bounds;
  return (
    latitude >= south &&
    latitude <= north &&
    longitude >= west &&
    longitude <= east
  );
}
async function withBrowserVenueRequestTimeout<T>(
  request: (signal: AbortSignal) => Promise<T>,
  timeoutMs = 8000,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(() => request(controller.signal)),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("VENUE_PROVIDER_TIMEOUT"));
          controller.abort();
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
async function fetchVenueResponse(
  url: string,
  signal: AbortSignal,
  operation: "PLACE_SEARCH" | "REVERSE_GEOCODE",
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error(`${operation}_NETWORK_ERROR`);
  }
  if (
    !response ||
    typeof response.ok !== "boolean" ||
    !Number.isInteger(response.status) ||
    response.status < 100 ||
    response.status > 599 ||
    response.ok !== (response.status >= 200 && response.status < 300) ||
    typeof response.json !== "function"
  )
    throw new Error(`${operation}_INVALID_RESPONSE`);
  if (response.ok && response.status !== 200)
    throw new Error(`${operation}_INVALID_RESPONSE`);
  if (response.status === 429) throw new Error(`${operation}_RATE_LIMITED`);
  if (!response.ok)
    throw new Error(
      operation === "PLACE_SEARCH"
        ? "PLACE_SEARCH_PROVIDER_UNAVAILABLE"
        : "REVERSE_GEOCODE_UNAVAILABLE",
    );
  let contentType: string | null | undefined;
  try {
    contentType = response.headers?.get("content-type");
  } catch {
    throw new Error(`${operation}_INVALID_RESPONSE`);
  }
  if (contentType != null && typeof contentType !== "string")
    throw new Error(`${operation}_INVALID_RESPONSE`);
  if (
    contentType != null &&
    !/^application\/(?:json|[a-z0-9!#$&^_.+-]+\+json)(?:\s*;|\s*$)/i.test(
      contentType.trim(),
    )
  )
    throw new Error(`${operation}_INVALID_RESPONSE`);
  return response;
}
export function hasVenueCoordinates(value: {
  venue_latitude?: number | null;
  venue_longitude?: number | null;
}) {
  return (
    value.venue_latitude !== null &&
    value.venue_latitude !== undefined &&
    value.venue_longitude !== null &&
    value.venue_longitude !== undefined &&
    valid(value.venue_latitude, value.venue_longitude)
  );
}
export const browserMapProvider: MapProvider = {
  getCurrentPosition() {
    return new Promise((resolve, reject) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        reject(new Error("GEOLOCATION_UNAVAILABLE"));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          if (!valid(latitude, longitude)) {
            reject(new Error("VENUE_COORDINATES"));
            return;
          }
          resolve({
            latitude,
            longitude,
            provider: "device_geolocation",
            placeId: null,
          });
        },
        (error) =>
          reject(
            new Error(
              error.code === 1
                ? "GEOLOCATION_DENIED"
                : error.code === 3
                  ? "GEOLOCATION_TIMEOUT"
                  : "GEOLOCATION_UNAVAILABLE",
            ),
          ),
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
      );
    });
  },
  async searchPlaces(query, options) {
    const q = query.trim();
    if (!q) return [];
    if (
      (options?.bounded || options?.viewbox) &&
      !validSearchBounds(options.viewbox)
    )
      throw new Error("VENUE_SEARCH_INVALID_BOUNDS");
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("q", q);
    url.searchParams.set("limit", "5");
    url.searchParams.set("addressdetails", "1");
    if (options?.language)
      url.searchParams.set("accept-language", options.language);
    if (options?.viewbox) {
      const [south, north, west, east] = options.viewbox;
      url.searchParams.set("viewbox", `${west},${north},${east},${south}`);
      if (options.bounded) url.searchParams.set("bounded", "1");
    }
    const data = await withBrowserVenueRequestTimeout(async (signal) => {
      const response = await fetchVenueResponse(
        url.toString(),
        signal,
        "PLACE_SEARCH",
      );
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error("PLACE_SEARCH_INVALID_RESPONSE");
      }
      if (!Array.isArray(payload))
        throw new Error("PLACE_SEARCH_INVALID_RESPONSE");
      const items = payload.filter(
        (item) =>
          item !== null &&
          typeof item === "object" &&
          !Array.isArray(item) &&
          (item.name == null || typeof item.name === "string") &&
          (item.error === undefined ||
            item.error === null ||
            (typeof item.error === "string" && !item.error.trim())),
      );
      if (payload.length && !items.length)
        throw new Error("PLACE_SEARCH_INVALID_RESPONSE");
      return items;
    });
    const places = data
      .map((item) => ({
        latitude: parseCoordinate(item.lat),
        longitude: parseCoordinate(item.lon),
        provider: "openstreetmap_nominatim",
        placeId: parsePlaceId(item.place_id),
        name: hasNameContent(item.name)
          ? item.name.trim()
          : (typeof item.display_name === "string" ? item.display_name : "")
              .split(",")
              .map((part: string) => part.trim())
              .find(Boolean) || "",
        address:
          typeof item.display_name === "string" ? item.display_name.trim() : "",
        boundingBox: parseBoundingBox(item.boundingbox),
      }))
      .filter(
        (item) =>
          valid(item.latitude, item.longitude) &&
          item.address.split(",").some((part: string) => part.trim()) &&
          item.name,
      );
    if (data.length && !places.length)
      throw new Error("PLACE_SEARCH_INVALID_RESPONSE");
    const seen = new Set<string>();
    return places.filter((item) => {
      if (
        options?.bounded &&
        (!options.viewbox ||
          !withinSearchBounds(item.latitude, item.longitude, options.viewbox))
      )
        return false;
      if (item.placeId === null) return true;
      if (seen.has(item.placeId)) return false;
      seen.add(item.placeId);
      return true;
    });
  },
  async reverseGeocode({ latitude, longitude }, language = "zh-CN") {
    if (!valid(latitude, longitude)) throw new Error("VENUE_COORDINATES");
    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("lat", String(latitude));
    url.searchParams.set("lon", String(longitude));
    url.searchParams.set("zoom", "18");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("accept-language", language);
    const data = await withBrowserVenueRequestTimeout(async (signal) => {
      const response = await fetchVenueResponse(
        url.toString(),
        signal,
        "REVERSE_GEOCODE",
      );
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error("REVERSE_GEOCODE_INVALID_RESPONSE");
      }
      if (
        payload === null ||
        typeof payload !== "object" ||
        Array.isArray(payload)
      )
        throw new Error("REVERSE_GEOCODE_INVALID_RESPONSE");
      return payload as Record<string, any>;
    });
    if (
      !["display_name", "name", "address"].some((key) =>
        Object.prototype.hasOwnProperty.call(data, key),
      )
    )
      throw new Error("REVERSE_GEOCODE_INVALID_RESPONSE");
    if (
      data.error !== undefined &&
      data.error !== null &&
      (typeof data.error !== "string" || data.error.trim())
    )
      throw new Error("REVERSE_GEOCODE_INVALID_RESPONSE");
    if (
      ("lat" in data || "lon" in data) &&
      !valid(parseCoordinate(data.lat), parseCoordinate(data.lon))
    )
      throw new Error("REVERSE_GEOCODE_INVALID_RESPONSE");
    if (data.name != null && typeof data.name !== "string")
      throw new Error("REVERSE_GEOCODE_INVALID_RESPONSE");
    if (data.display_name != null && typeof data.display_name !== "string")
      throw new Error("REVERSE_GEOCODE_INVALID_RESPONSE");
    if (
      data.address != null &&
      (typeof data.address !== "object" || Array.isArray(data.address))
    )
      throw new Error("REVERSE_GEOCODE_INVALID_RESPONSE");
    if (
      data.address != null &&
      ["amenity", "leisure", "building", "shop", "tourism", "road"].some(
        (key) =>
          data.address[key] != null && typeof data.address[key] !== "string",
      )
    )
      throw new Error("REVERSE_GEOCODE_INVALID_RESPONSE");
    const address =
      typeof data?.display_name === "string" ? data.display_name.trim() : "";
    const a = data?.address || {};
    const name =
      [
        data?.name,
        a.amenity,
        a.leisure,
        a.building,
        a.shop,
        a.tourism,
        a.road,
        ...address.split(","),
      ]
        .find(hasNameContent)
        ?.trim() || "";
    if (address && (!name || !address.split(",").some((part) => part.trim())))
      throw new Error("REVERSE_GEOCODE_INVALID_RESPONSE");
    if (!address && !name) return null;
    return {
      latitude,
      longitude,
      provider: "openstreetmap_nominatim",
      placeId: parsePlaceId(data.place_id),
      name: name || address,
      address: address || name,
    };
  },
  externalMapUrl({ latitude, longitude }) {
    if (!valid(latitude, longitude)) throw new Error("VENUE_COORDINATES");
    return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(latitude)}&mlon=${encodeURIComponent(longitude)}#map=17/${encodeURIComponent(latitude)}/${encodeURIComponent(longitude)}`;
  },
  externalDirectionsUrl({ latitude, longitude, name }) {
    if (!valid(latitude, longitude)) throw new Error("VENUE_COORDINATES");
    const label = (name || "Destination").trim();
    return `https://maps.apple.com/?daddr=${encodeURIComponent(latitude)},${encodeURIComponent(longitude)}&q=${encodeURIComponent(label)}&dirflg=d`;
  },
};
