import {
  GOOGLE_DOMAINS,
  findLocations,
  formatCoordinate,
  locationFromManualInput,
  normalizeGl,
  normalizeHl
} from "./geo.js";

let state = null;
let lookupResults = [];
let lookupTimer = null;
let toastTimer = null;

const $ = (id) => document.getElementById(id);

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  void refreshState();
});

function bindEvents() {
  $("enabled").addEventListener("change", (event) => {
    void updateProfile({ enabled: event.target.checked });
  });

  $("savedLocation").addEventListener("change", () => {
    void selectSavedLocation($("savedLocation").value);
  });

  $("lookupLocation").addEventListener("click", () => {
    void runLookup();
  });

  $("locationSearch").addEventListener("input", () => {
    lookupResults = [];
    window.clearTimeout(lookupTimer);
    lookupTimer = window.setTimeout(() => void runLookup(true), 350);
  });

  $("locationSearch").addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (lookupResults.length) {
      void useLookupLocation(lookupResults[0]);
      return;
    }
    void runLookup();
  });

  $("suggestions").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-index]");
    if (!button) return;
    const location = lookupResults[Number(button.dataset.index)];
    if (!location) return;
    void useLookupLocation(location);
  });

  $("applyMarket").addEventListener("click", () => {
    void applyManualMarket();
  });

  $("saveLocation").addEventListener("click", () => {
    void saveCurrentLocation();
  });

  $("openSearch").addEventListener("click", () => {
    void openSearch();
  });

  $("copySearchUrl").addEventListener("click", () => {
    void copySearchUrl();
  });

  $("clearCookies").addEventListener("click", () => {
    void clearCookies();
  });

  $("openOptions").addEventListener("click", () => {
    void sendMessage("OPEN_OPTIONS");
  });

  $("openDetails").addEventListener("click", () => {
    void sendMessage("OPEN_EXTENSION_DETAILS");
  });

  ["hl", "gl", "googleDomain", "searchQuery"].forEach((id) => {
    $(id).addEventListener("change", () => {
      void updateProfile(settingsPatchFromControls(), true);
    });
  });
}

async function refreshState() {
  try {
    state = await sendMessage("GET_STATE");
    render();
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

function render() {
  if (!state) return;
  renderDomainOptions();
  renderSavedLocations();
  renderProfile();
}

function renderDomainOptions() {
  const selected = state.profile.googleDomain || state.shared.preferences.defaultGoogleDomain;
  $("googleDomain").innerHTML = GOOGLE_DOMAINS
    .map((domain) => `<option value="${escapeHtml(domain)}">${escapeHtml(domain)}</option>`)
    .join("");
  $("googleDomain").value = selected;
}

function renderSavedLocations() {
  const profile = state.profile;
  const activeLocation = state.activeLocation;
  const options = state.shared.locations.map((location) => {
    return `<option value="${escapeHtml(location.id)}">${escapeHtml(location.name)}</option>`;
  });

  if (profile.activeLocationId === "custom") {
    options.unshift(`<option value="custom">${escapeHtml(activeLocation.name)} (custom)</option>`);
  }

  $("savedLocation").innerHTML = options.join("");
  $("savedLocation").value = profile.activeLocationId === "custom" ? "custom" : activeLocation.id;
}

function renderProfile() {
  const profile = state.profile;
  const location = state.activeLocation;
  const contextLabel = state.contextKey === "incognito" ? "Incognito" : "Normal";

  $("contextBadge").textContent = contextLabel;
  $("enabled").checked = Boolean(profile.enabled);
  $("statusTitle").textContent = profile.enabled ? "Active" : "Off";
  $("statusDetail").textContent = profile.enabled
    ? `${location.name} on ${profile.googleDomain || "google.com"}`
    : `Ready: ${location.name}`;
  $("incognitoStatus").textContent = getIncognitoStatus();
  $("marketName").value = location.name;
  $("latitude").value = formatCoordinate(location.latitude);
  $("longitude").value = formatCoordinate(location.longitude);
  $("hl").value = normalizeHl(profile.hl || location.hl);
  $("gl").value = normalizeGl(profile.gl || location.gl);
  $("searchQuery").value = profile.query || "";
  $("googleDomain").value = profile.googleDomain || state.shared.preferences.defaultGoogleDomain;
}

function getIncognitoStatus() {
  if (state.contextKey === "incognito") return "Incognito profile active";
  return state.incognitoAllowed ? "Incognito allowed" : "Incognito not allowed";
}

async function updateProfile(patch, quiet = false) {
  try {
    state = await sendMessage("PATCH_PROFILE", { patch });
    render();
    if (!quiet) showToast("GeoSwitch updated");
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

async function selectSavedLocation(locationId) {
  if (locationId === "custom") return;
  const location = state.shared.locations.find((item) => item.id === locationId);
  if (!location) return;
  const settings = settingsPatchFromControls();
  await updateProfile({
    activeLocationId: location.id,
    customLocation: null,
    gl: location.gl,
    hl: location.hl,
    googleDomain: settings.googleDomain,
    query: settings.query
  });
}

async function runLookup(isPassive = false) {
  const query = $("locationSearch").value.trim();
  if (query.length < 2) {
    $("suggestions").hidden = true;
    lookupResults = [];
    return;
  }

  try {
    lookupResults = await findLocations(query);
    renderSuggestions();
    if (!lookupResults.length && !isPassive) {
      showToast("No locations found", true);
    }
  } catch (error) {
    if (!isPassive) showToast(error.message || String(error), true);
  }
}

function renderSuggestions() {
  const container = $("suggestions");
  if (!lookupResults.length) {
    container.hidden = true;
    container.innerHTML = "";
    return;
  }

  container.innerHTML = lookupResults.map((location, index) => {
    return [
      `<button type="button" data-index="${index}">`,
      `<strong>${escapeHtml(location.name)}</strong>`,
      `<small>${escapeHtml(location.address)} | ${formatCoordinate(location.latitude)}, ${formatCoordinate(location.longitude)}</small>`,
      `<span>Use market</span>`,
      "</button>"
    ].join("");
  }).join("");
  container.hidden = false;
}

async function useLookupLocation(location) {
  try {
    setFormLocation(location);
    $("suggestions").hidden = true;
    $("locationSearch").value = location.address || location.name;

    await updateProfile({
      activeLocationId: "custom",
      customLocation: location,
      enabled: true,
      gl: normalizeGl(location.gl || $("gl").value),
      hl: normalizeHl(location.hl || $("hl").value),
      ...settingsPatchFromControls()
    }, true);

    showToast(`Using ${location.name}`);
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

function setFormLocation(location) {
  $("marketName").value = location.name || location.address || "Custom market";
  $("latitude").value = formatCoordinate(location.latitude);
  $("longitude").value = formatCoordinate(location.longitude);
  $("hl").value = normalizeHl(location.hl || $("hl").value);
  $("gl").value = normalizeGl(location.gl || $("gl").value);
}

async function applyManualMarket() {
  const location = locationFromControls();
  await updateProfile({
    activeLocationId: "custom",
    customLocation: location,
    enabled: $("enabled").checked,
    ...settingsPatchFromControls()
  });
}

async function saveCurrentLocation() {
  try {
    const location = {
      ...locationFromControls(),
      id: "",
      placeId: `manual-${Date.now()}`
    };
    state = await sendMessage("UPSERT_LOCATION", { location });
    render();
    showToast("Market saved");
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

async function openSearch() {
  try {
    await updateProfile({
      ...settingsPatchFromControls(),
      enabled: true
    }, true);
    const result = await sendMessage("OPEN_SEARCH", { query: $("searchQuery").value });
    showToast(result.url ? "Search opened" : "Search ready");
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

async function copySearchUrl() {
  try {
    await updateProfile(settingsPatchFromControls(), true);
    const result = await sendMessage("GET_SEARCH_URL", { query: $("searchQuery").value });
    await navigator.clipboard.writeText(result.url);
    showToast("Search URL copied");
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

async function clearCookies() {
  try {
    const result = await sendMessage("CLEAR_GOOGLE_COOKIES");
    showToast(`Cleared ${result.removed || 0} Google location cookie(s)`);
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

function settingsPatchFromControls() {
  return {
    gl: normalizeGl($("gl").value),
    googleDomain: $("googleDomain").value,
    hl: normalizeHl($("hl").value),
    query: $("searchQuery").value.trim()
  };
}

function locationFromControls() {
  return locationFromManualInput({
    address: $("marketName").value,
    gl: $("gl").value,
    hl: $("hl").value,
    latitude: $("latitude").value,
    longitude: $("longitude").value,
    name: $("marketName").value
  });
}

function sendMessage(type, payload = {}) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type, ...payload }, (response) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      if (!response || !response.ok) {
        reject(new Error(response?.error || "Extension request failed"));
        return;
      }
      resolve(response);
    });
  });
}

function showToast(message, isError = false) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.toggle("error", Boolean(isError));
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 2600);
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
