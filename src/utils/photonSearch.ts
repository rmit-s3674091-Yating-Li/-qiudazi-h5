export interface PhotonPlace {
  latitude: number;
  longitude: number;
  provider: "openstreetmap_photon";
  placeId: string | null;
  name: string;
  address: string;
  osmKey?: string;
  osmValue?: string;
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

function label(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function parsePhotonSearch(payload: unknown): PhotonPlace[] {
  const root = record(payload);
  if (root.type !== "FeatureCollection" || !Array.isArray(root.features)) {
    throw new Error("PHOTON_INVALID_RESPONSE");
  }
  const places: PhotonPlace[] = [];
  for (const feature of root.features) {
    const f = record(feature);
    const geometry = record(f.geometry);
    if (
      f.type !== "Feature" ||
      geometry.type !== "Point" ||
      !Array.isArray(geometry.coordinates)
    )
      continue;
    const [longitude, latitude] = geometry.coordinates;
    if (
      typeof longitude !== "number" ||
      typeof latitude !== "number" ||
      !Number.isFinite(longitude) ||
      !Number.isFinite(latitude) ||
      Math.abs(longitude) > 180 ||
      Math.abs(latitude) > 90
    )
      continue;
    const p = record(f.properties);
    const name = label(p.name) || label(p.street) || label(p.city);
    if (!name) continue;
    const address = [
      ...new Set(
        [
          name,
          label(p.street),
          label(p.housenumber),
          label(p.district),
          label(p.city),
          label(p.state),
          label(p.postcode),
          label(p.country),
        ].filter(Boolean),
      ),
    ].join(", ");
    const type = label(p.osm_type);
    const id = p.osm_id;
    const validId =
      typeof id === "number" && Number.isSafeInteger(id) && id > 0;
    places.push({
      latitude,
      longitude,
      provider: "openstreetmap_photon",
      placeId: /^[NWR]$/.test(type) && validId ? `${type}${id}` : null,
      name,
      address,
      ...(label(p.osm_key) ? { osmKey: label(p.osm_key) } : {}),
      ...(label(p.osm_value) ? { osmValue: label(p.osm_value) } : {}),
    });
  }
  return places;
}

// Photon bbox order: west, south, east, north. Bounds are inclusive.
export type PhotonBBox = readonly [number, number, number, number];

export function validatePhotonBBox(bbox: PhotonBBox): void {
  const [west, south, east, north] = bbox;
  if (
    bbox.length !== 4 ||
    !bbox.every(Number.isFinite) ||
    west < -180 ||
    east > 180 ||
    south < -90 ||
    north > 90 ||
    west >= east ||
    south >= north
  ) {
    throw new Error("PHOTON_INVALID_BBOX");
  }
}

export async function searchPhotonPlaces(
  query: string,
  request: typeof fetch = fetch,
  bbox?: PhotonBBox,
  language?: string,
  aliases?: Readonly<Record<string, string>>,
): Promise<PhotonPlace[]> {
  if (bbox) validatePhotonBBox(bbox);
  if (
    language !== undefined &&
    language !== "default" &&
    !/^[a-z]{2,3}$/.test(language)
  ) {
    throw new Error("PHOTON_INVALID_LANGUAGE");
  }
  const q = expandPhotonQuery(query, aliases);
  if (!q) return [];
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", q);
  url.searchParams.set("limit", "5");
  if (language) url.searchParams.set("lang", language);
  if (bbox) url.searchParams.set("bbox", bbox.join(","));
  const response = await request(url.toString(), {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`PHOTON_HTTP_${response.status}`);
  const places = parsePhotonSearch(await response.json());
  if (!bbox) return rankPhotonVenues(places);
  const [west, south, east, north] = bbox;
  return rankPhotonVenues(
    places.filter(
      ({ longitude, latitude }) =>
        longitude >= west &&
        longitude <= east &&
        latitude >= south &&
        latitude <= north,
    ),
  );
}

// Explicit caller-owned aliases only; never guess a venue from a short name.
export function expandPhotonQuery(
  query: string,
  aliases: Readonly<Record<string, string>> = {},
): string {
  const trimmed = query.trim();
  if (!trimmed || !Object.prototype.hasOwnProperty.call(aliases, trimmed))
    return trimmed;
  return aliases[trimmed].trim() || trimmed;
}

// Prefer sports venues and parks; preserve provider order within each tier.
export function rankPhotonVenues(
  places: readonly PhotonPlace[],
): PhotonPlace[] {
  const tier = ({ osmKey, osmValue }: PhotonPlace): number => {
    if (
      osmKey === "sport" ||
      (osmKey === "leisure" &&
        [
          "pitch",
          "sports_centre",
          "stadium",
          "track",
          "fitness_centre",
          "park",
        ].includes(osmValue ?? ""))
    )
      return 0;
    if (
      osmKey === "public_transport" ||
      (osmKey === "highway" && osmValue === "bus_stop") ||
      (osmKey === "railway" &&
        ["station", "halt", "tram_stop", "subway_entrance"].includes(
          osmValue ?? "",
        ))
    )
      return 2;
    return 1;
  };
  return places
    .map((place, index) => ({ place, index }))
    .sort((a, b) => tier(a.place) - tier(b.place) || a.index - b.index)
    .map(({ place }) => place);
}

// Approximate search envelope, not an administrative polygon. Published
// Beijing wetland plan and water authority report differ by 2 arcminutes;
// use their union to avoid excluding either published extent.
export const BEIJING_PHOTON_BBOX: PhotonBBox = Object.freeze([
  115 + 25 / 60,
  39 + 26 / 60,
  117 + 30 / 60,
  41 + 5 / 60,
] as const);

export function photonCityBBox(
  city: string | undefined,
): PhotonBBox | undefined {
  const key = city?.trim().toLowerCase();
  return key === "北京" || key === "北京市" || key === "beijing"
    ? BEIJING_PHOTON_BBOX
    : undefined;
}

export function searchPhotonCityPlaces(
  query: string,
  city: string | undefined,
  request: typeof fetch = fetch,
  language?: string,
  aliases?: Readonly<Record<string, string>>,
): Promise<PhotonPlace[]> {
  return searchPhotonPlaces(
    query,
    request,
    photonCityBBox(city),
    language,
    aliases,
  );
}

// Reverse lookup preserves provider relevance; venue ranking is search-only.
export async function reversePhotonPlace(
  latitude: number,
  longitude: number,
  request: typeof fetch = fetch,
  language?: string,
): Promise<PhotonPlace | null> {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    throw new Error("PHOTON_INVALID_COORDINATES");
  }
  if (
    language !== undefined &&
    language !== "default" &&
    !/^[a-z]{2,3}$/.test(language)
  ) {
    throw new Error("PHOTON_INVALID_LANGUAGE");
  }
  const url = new URL("https://photon.komoot.io/reverse");
  url.searchParams.set("lat", String(latitude));
  url.searchParams.set("lon", String(longitude));
  url.searchParams.set("limit", "1");
  if (language) url.searchParams.set("lang", language);
  const response = await request(url.toString(), {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`PHOTON_HTTP_${response.status}`);
  return parsePhotonSearch(await response.json())[0] ?? null;
}

// A local map viewport is not a resolved venue or a geocoded address.
export interface PhotonCityCenter {
  readonly latitude: number;
  readonly longitude: number;
}

// Reuse caller-owned city centers. Never infer a center from a venue or
// silently substitute another city. No network access on this path.
export function localPhotonCityCenter(
  city: string | undefined,
  centers: Readonly<Record<string, PhotonCityCenter>>,
): PhotonCityCenter | null {
  const key = city?.trim();
  if (!key || !Object.prototype.hasOwnProperty.call(centers, key)) return null;
  const center = centers[key];
  if (
    !center ||
    !Number.isFinite(center.latitude) ||
    !Number.isFinite(center.longitude) ||
    Math.abs(center.latitude) > 90 ||
    Math.abs(center.longitude) > 180
  )
    return null;
  return { latitude: center.latitude, longitude: center.longitude };
}
