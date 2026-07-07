import { normalizeLocation } from "./storage.js";

export const GOOGLE_DOMAINS = [
  "google.com",
  "google.co.uk",
  "google.ca",
  "google.com.au",
  "google.co.in",
  "google.de",
  "google.es",
  "google.fr",
  "google.ie"
];

export const LANGUAGE_OPTIONS = [
  { label: "English", hl: "en", gl: "US" },
  { label: "English UK", hl: "en", gl: "GB" },
  { label: "Spanish", hl: "es", gl: "US" },
  { label: "French", hl: "fr", gl: "FR" },
  { label: "German", hl: "de", gl: "DE" }
];

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function normalizeLatitude(value) {
  return clamp(Number(value) || 0, -90, 90);
}

export function normalizeLongitude(value) {
  return clamp(Number(value) || 0, -180, 180);
}

export function normalizeHl(value) {
  return String(value || "en")
    .trim()
    .toLowerCase()
    .replace(/[^a-z-]/g, "")
    .slice(0, 12) || "en";
}

export function normalizeGl(value) {
  return String(value || "US")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 2) || "US";
}

export function sanitizeGoogleDomain(value) {
  const domain = String(value || "google.com")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
  return GOOGLE_DOMAINS.includes(domain) ? domain : "google.com";
}

export function isKnownGoogleSearchHost(hostname) {
  const domain = String(hostname || "")
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");
  return GOOGLE_DOMAINS.includes(domain);
}

export function getGoogleSearchHost(profile, shared) {
  const domain = sanitizeGoogleDomain(profile.googleDomain || shared.preferences.defaultGoogleDomain);
  return `www.${domain}`;
}

export function buildAcceptLanguage(hl, gl) {
  const lang = normalizeHl(hl);
  const country = normalizeGl(gl);
  return `${lang}-${country},${lang};q=0.9,en;q=0.8`;
}

export function buildXGeo(location, radiusMeters = 65000) {
  const normalized = normalizeLocation(location);
  const latitudeE7 = Math.round(normalizeLatitude(normalized.latitude) * 10000000);
  const longitudeE7 = Math.round(normalizeLongitude(normalized.longitude) * 10000000);
  const decoded = [
    "role: CURRENT_LOCATION",
    "producer: DEVICE_LOCATION",
    `radius: ${radiusMeters}`,
    "latlng <",
    `  latitude_e7: ${latitudeE7}`,
    `  longitude_e7: ${longitudeE7}`,
    ">"
  ].join("\n");

  return `a ${btoa(decoded)}`;
}

export function canonicalGoogleLocation(location) {
  const normalized = normalizeLocation(location);
  return String(normalized.address || normalized.name || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .join(",");
}

export function buildUule(location) {
  const canonical = canonicalGoogleLocation(location);
  if (!canonical) return "";

  const lengthKey = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const lengthChar = lengthKey[Math.min(canonical.length, lengthKey.length - 1)];
  const encoded = btoa(unescape(encodeURIComponent(canonical)))
    .replace(/=+$/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

  return `w+CAIQICI${lengthChar}${encoded}`;
}

export function buildSearchUrl(profile, shared, location, queryOverride = "") {
  const query = String(queryOverride || profile.query || "").trim();
  const url = new URL(`https://${getGoogleSearchHost(profile, shared)}/search`);

  if (query) url.searchParams.set("q", query);
  applyGoogleSearchParams(url, profile, shared, location);

  return url.toString();
}

export function applyGoogleSearchParams(url, profile, shared, location) {
  const uule = buildUule(location);

  url.searchParams.set("hl", normalizeHl(profile.hl || location.hl));
  url.searchParams.set("gl", normalizeGl(profile.gl || location.gl));
  url.searchParams.set("num", String(shared.preferences.resultsPerPage || 10));
  if (uule) url.searchParams.set("uule", uule);

  if (shared.preferences.pwsOff) {
    url.searchParams.set("pws", "0");
  } else {
    url.searchParams.delete("pws");
  }

  return url;
}

export function decorateGoogleSearchUrl(rawUrl, profile, shared, location) {
  let url;
  try {
    url = new URL(String(rawUrl || ""));
  } catch {
    return null;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (!isKnownGoogleSearchHost(url.hostname)) return null;
  if (url.pathname !== "/search") return null;
  if (!url.searchParams.has("q")) return null;

  url.protocol = "https:";
  url.hostname = getGoogleSearchHost(profile, shared);
  applyGoogleSearchParams(url, profile, shared, location);

  const nextUrl = url.toString();
  return nextUrl === rawUrl ? null : nextUrl;
}

export function formatCoordinate(value) {
  return Number(value || 0).toFixed(5);
}

export function photonFeatureToLocation(feature) {
  const properties = feature?.properties || {};
  const coords = feature?.geometry?.coordinates || [];
  const parts = [
    properties.name || properties.street,
    properties.housenumber,
    properties.city,
    properties.county,
    properties.state,
    properties.country
  ].filter(Boolean);
  const address = [...new Set(parts)].join(", ");

  return normalizeLocation({
    id: properties.osm_id ? `osm-${properties.osm_type || "x"}-${properties.osm_id}` : "",
    name: properties.name || address || "Custom market",
    address: address || properties.name || "Custom market",
    latitude: coords[1],
    longitude: coords[0],
    placeId: properties.osm_id ? `${properties.osm_type || "x"}:${properties.osm_id}` : "",
    gl: properties.countrycode ? String(properties.countrycode).toUpperCase() : "US",
    hl: "en",
    market: properties.state || properties.country || "Custom"
  });
}

export async function findLocations(query) {
  const trimmed = String(query || "").trim();
  if (trimmed.length < 2) return [];

  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", trimmed);
  url.searchParams.set("limit", "6");

  const response = await fetch(url.toString());
  if (!response.ok) {
    throw new Error(`Location lookup failed: ${response.status}`);
  }

  const data = await response.json();
  return (data.features || [])
    .filter((feature) => feature?.geometry?.type === "Point")
    .map(photonFeatureToLocation);
}

export function locationFromManualInput(fields) {
  return normalizeLocation({
    id: "custom",
    name: fields.name || fields.address || "Custom market",
    address: fields.address || fields.name || "Custom market",
    latitude: normalizeLatitude(fields.latitude),
    longitude: normalizeLongitude(fields.longitude),
    gl: normalizeGl(fields.gl),
    hl: normalizeHl(fields.hl),
    placeId: "manual",
    market: "Manual"
  });
}
