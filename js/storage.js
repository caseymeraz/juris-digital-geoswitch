export const STORAGE_KEYS = {
  shared: "jdGeoSwitchShared",
  profiles: "jdGeoSwitchProfiles"
};

export const CONTEXT = {
  normal: "normal",
  incognito: "incognito"
};

export const DEFAULT_LOCATIONS = [
  {
    id: "san-jose-ca",
    name: "San Jose, CA",
    address: "San Jose, California, United States",
    latitude: 37.33874,
    longitude: -121.88525,
    placeId: "jd-san-jose-ca",
    gl: "US",
    hl: "en",
    market: "California"
  },
  {
    id: "san-francisco-ca",
    name: "San Francisco, CA",
    address: "San Francisco, California, United States",
    latitude: 37.77493,
    longitude: -122.41942,
    placeId: "jd-san-francisco-ca",
    gl: "US",
    hl: "en",
    market: "California"
  },
  {
    id: "oakland-ca",
    name: "Oakland, CA",
    address: "Oakland, California, United States",
    latitude: 37.80436,
    longitude: -122.27111,
    placeId: "jd-oakland-ca",
    gl: "US",
    hl: "en",
    market: "California"
  },
  {
    id: "sacramento-ca",
    name: "Sacramento, CA",
    address: "Sacramento, California, United States",
    latitude: 38.58157,
    longitude: -121.4944,
    placeId: "jd-sacramento-ca",
    gl: "US",
    hl: "en",
    market: "California"
  },
  {
    id: "los-angeles-ca",
    name: "Los Angeles, CA",
    address: "Los Angeles, California, United States",
    latitude: 34.05224,
    longitude: -118.24368,
    placeId: "jd-los-angeles-ca",
    gl: "US",
    hl: "en",
    market: "California"
  },
  {
    id: "san-diego-ca",
    name: "San Diego, CA",
    address: "San Diego, California, United States",
    latitude: 32.71574,
    longitude: -117.16108,
    placeId: "jd-san-diego-ca",
    gl: "US",
    hl: "en",
    market: "California"
  },
  {
    id: "fresno-ca",
    name: "Fresno, CA",
    address: "Fresno, California, United States",
    latitude: 36.7378,
    longitude: -119.78712,
    placeId: "jd-fresno-ca",
    gl: "US",
    hl: "en",
    market: "California"
  },
  {
    id: "phoenix-az",
    name: "Phoenix, AZ",
    address: "Phoenix, Arizona, United States",
    latitude: 33.44838,
    longitude: -112.07404,
    placeId: "jd-phoenix-az",
    gl: "US",
    hl: "en",
    market: "Southwest"
  },
  {
    id: "las-vegas-nv",
    name: "Las Vegas, NV",
    address: "Las Vegas, Nevada, United States",
    latitude: 36.17156,
    longitude: -115.1391,
    placeId: "jd-las-vegas-nv",
    gl: "US",
    hl: "en",
    market: "Southwest"
  },
  {
    id: "houston-tx",
    name: "Houston, TX",
    address: "Houston, Texas, United States",
    latitude: 29.76043,
    longitude: -95.3698,
    placeId: "jd-houston-tx",
    gl: "US",
    hl: "en",
    market: "Texas"
  },
  {
    id: "miami-fl",
    name: "Miami, FL",
    address: "Miami, Florida, United States",
    latitude: 25.76168,
    longitude: -80.19179,
    placeId: "jd-miami-fl",
    gl: "US",
    hl: "en",
    market: "Florida"
  },
  {
    id: "new-york-ny",
    name: "New York, NY",
    address: "New York, New York, United States",
    latitude: 40.71278,
    longitude: -74.00597,
    placeId: "jd-new-york-ny",
    gl: "US",
    hl: "en",
    market: "Northeast"
  }
];

export const DEFAULT_PREFERENCES = {
  clearCookiesOnSwitch: true,
  consentCookie: "",
  defaultGoogleDomain: "google.com",
  includeMapsRequests: false,
  maxLocations: 150,
  pwsOff: true,
  recentLimit: 6,
  resultsPerPage: 10
};

export const DEFAULT_PROFILE = {
  activeLocationId: "san-jose-ca",
  customLocation: null,
  enabled: false,
  gl: "US",
  googleDomain: "google.com",
  hl: "en",
  lastAppliedAt: null,
  query: "personal injury lawyer"
};

export function getContextKey() {
  return chrome.extension && chrome.extension.inIncognitoContext
    ? CONTEXT.incognito
    : CONTEXT.normal;
}

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export async function storageGet(keys) {
  return new Promise((resolve) => chrome.storage.sync.get(keys, resolve));
}

export async function storageSet(value) {
  return new Promise((resolve) => chrome.storage.sync.set(value, resolve));
}

export async function storageRemove(keys) {
  return new Promise((resolve) => chrome.storage.sync.remove(keys, resolve));
}

export async function getIncognitoAccess() {
  return new Promise((resolve) => {
    if (!chrome.extension || !chrome.extension.isAllowedIncognitoAccess) {
      resolve(false);
      return;
    }
    chrome.extension.isAllowedIncognitoAccess(resolve);
  });
}

export function slugify(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 64);
}

export function makeLocationId(location) {
  if (location.id) return String(location.id);
  if (location.placeId) return `place-${slugify(location.placeId)}`;
  const lat = Number(location.latitude || 0).toFixed(4);
  const lng = Number(location.longitude || 0).toFixed(4);
  return `${slugify(location.name || location.address || "market")}-${lat}-${lng}`;
}

export function normalizeLocation(location) {
  const normalized = {
    id: makeLocationId(location),
    name: String(location.name || location.address || "Custom market").trim(),
    address: String(location.address || location.location || location.name || "").trim(),
    latitude: Number(location.latitude),
    longitude: Number(location.longitude),
    placeId: String(location.placeId || location.id || ""),
    gl: String(location.gl || "US").toUpperCase(),
    hl: String(location.hl || "en").toLowerCase(),
    market: String(location.market || "Custom"),
    timestamp: Number(location.timestamp || Date.now())
  };

  if (!Number.isFinite(normalized.latitude)) normalized.latitude = 0;
  if (!Number.isFinite(normalized.longitude)) normalized.longitude = 0;
  if (!normalized.address) normalized.address = normalized.name;

  return normalized;
}

function normalizeShared(shared) {
  const input = shared && typeof shared === "object" ? shared : {};
  const preferences = {
    ...DEFAULT_PREFERENCES,
    ...(input.preferences || {})
  };
  const incomingLocations = Array.isArray(input.locations) && input.locations.length
    ? input.locations
    : DEFAULT_LOCATIONS;
  const seen = new Set();
  const locations = incomingLocations
    .map(normalizeLocation)
    .filter((location) => {
      if (seen.has(location.id)) return false;
      seen.add(location.id);
      return true;
    })
    .slice(0, preferences.maxLocations || DEFAULT_PREFERENCES.maxLocations);

  return {
    schemaVersion: 1,
    preferences,
    locations
  };
}

function normalizeProfiles(profiles) {
  const input = profiles && typeof profiles === "object" ? profiles : {};
  return {
    [CONTEXT.normal]: {
      ...DEFAULT_PROFILE,
      ...(input[CONTEXT.normal] || {})
    },
    [CONTEXT.incognito]: {
      ...DEFAULT_PROFILE,
      ...(input[CONTEXT.incognito] || {}),
      enabled: Boolean(input[CONTEXT.incognito]?.enabled)
    }
  };
}

export async function getAllState() {
  const raw = await storageGet([STORAGE_KEYS.shared, STORAGE_KEYS.profiles]);
  const shared = normalizeShared(raw[STORAGE_KEYS.shared]);
  const profiles = normalizeProfiles(raw[STORAGE_KEYS.profiles]);

  if (!raw[STORAGE_KEYS.shared] || !raw[STORAGE_KEYS.profiles]) {
    await storageSet({
      [STORAGE_KEYS.shared]: shared,
      [STORAGE_KEYS.profiles]: profiles
    });
  }

  return { shared, profiles };
}

export async function saveShared(shared) {
  const normalized = normalizeShared(shared);
  await storageSet({ [STORAGE_KEYS.shared]: normalized });
  return normalized;
}

export async function saveProfiles(profiles) {
  const normalized = normalizeProfiles(profiles);
  await storageSet({ [STORAGE_KEYS.profiles]: normalized });
  return normalized;
}

export async function patchProfile(contextKey, patch) {
  const { profiles } = await getAllState();
  const nextProfiles = {
    ...profiles,
    [contextKey]: {
      ...profiles[contextKey],
      ...patch,
      lastAppliedAt: Date.now()
    }
  };
  return saveProfiles(nextProfiles);
}

export async function upsertLocation(location) {
  const { shared } = await getAllState();
  const normalized = normalizeLocation({
    ...location,
    timestamp: Date.now()
  });
  const withoutMatch = shared.locations.filter((item) => item.id !== normalized.id);
  const nextLocations = [normalized, ...withoutMatch].slice(0, shared.preferences.maxLocations);
  const nextShared = await saveShared({
    ...shared,
    locations: nextLocations
  });
  return { shared: nextShared, location: normalized };
}

export async function deleteLocation(locationId) {
  const { shared, profiles } = await getAllState();
  const nextLocations = shared.locations.filter((location) => location.id !== locationId);
  const fallbackId = nextLocations[0]?.id || DEFAULT_PROFILE.activeLocationId;
  const nextProfiles = clone(profiles);

  for (const key of Object.values(CONTEXT)) {
    if (nextProfiles[key].activeLocationId === locationId) {
      nextProfiles[key] = {
        ...nextProfiles[key],
        activeLocationId: fallbackId,
        enabled: false
      };
    }
  }

  await saveShared({ ...shared, locations: nextLocations });
  await saveProfiles(nextProfiles);
  return getAllState();
}

export async function resetLocations() {
  const { shared } = await getAllState();
  return saveShared({
    ...shared,
    locations: DEFAULT_LOCATIONS.map(normalizeLocation)
  });
}

export function getActiveLocation(profile, shared) {
  if (profile.customLocation && profile.activeLocationId === "custom") {
    return normalizeLocation(profile.customLocation);
  }
  return shared.locations.find((location) => location.id === profile.activeLocationId)
    || shared.locations[0]
    || normalizeLocation(DEFAULT_LOCATIONS[0]);
}
