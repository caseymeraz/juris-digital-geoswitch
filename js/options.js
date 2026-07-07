import { GOOGLE_DOMAINS } from "./geo.js";

let state = null;
let toastTimer = null;

const $ = (id) => document.getElementById(id);

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  void refreshState();
});

function bindEvents() {
  $("savePreferences").addEventListener("click", () => {
    void savePreferences();
  });

  $("setConsentCookie").addEventListener("click", () => {
    void setConsentCookie();
  });

  $("exportData").addEventListener("click", () => {
    exportData();
  });

  $("importData").addEventListener("change", (event) => {
    void importData(event);
  });

  $("resetMarkets").addEventListener("click", () => {
    void resetMarkets();
  });

  $("openDetails").addEventListener("click", () => {
    void sendMessage("OPEN_EXTENSION_DETAILS");
  });

  $("marketTable").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    const id = button.dataset.id;
    if (action === "delete") void deleteMarket(id);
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
  $("contextBadge").textContent = state.contextKey === "incognito" ? "Incognito" : "Normal";
  renderDomainOptions();
  renderPreferences();
  renderMarketTable();
  renderJsonPreview();
}

function renderDomainOptions() {
  $("defaultGoogleDomain").innerHTML = GOOGLE_DOMAINS
    .map((domain) => `<option value="${escapeHtml(domain)}">${escapeHtml(domain)}</option>`)
    .join("");
}

function renderPreferences() {
  const preferences = state.shared.preferences;
  $("defaultGoogleDomain").value = preferences.defaultGoogleDomain;
  $("resultsPerPage").value = preferences.resultsPerPage;
  $("recentLimit").value = preferences.recentLimit;
  $("maxLocations").value = preferences.maxLocations;
  $("clearCookiesOnSwitch").checked = Boolean(preferences.clearCookiesOnSwitch);
  $("pwsOff").checked = Boolean(preferences.pwsOff);
  $("includeMapsRequests").checked = Boolean(preferences.includeMapsRequests);
  $("consentCookie").value = preferences.consentCookie || "";
}

function renderMarketTable() {
  const locations = state.shared.locations;
  $("marketCount").textContent = `${locations.length} market${locations.length === 1 ? "" : "s"}`;

  const rows = locations.map((location) => {
    return [
      '<div class="market-row">',
      "<div>",
      `<strong>${escapeHtml(location.name)}</strong>`,
      `<small>${escapeHtml(location.address)}</small>`,
      "</div>",
      `<div>${escapeHtml(location.market || "Custom")}</div>`,
      `<div><small>${Number(location.latitude).toFixed(4)}, ${Number(location.longitude).toFixed(4)}</small></div>`,
      '<div class="market-actions">',
      `<button type="button" data-action="delete" data-id="${escapeHtml(location.id)}">Delete</button>`,
      "</div>",
      "</div>"
    ].join("");
  });

  $("marketTable").innerHTML = [
    '<div class="market-row header">',
    "<div>Market</div>",
    "<div>Group</div>",
    "<div>Coordinates</div>",
    "<div></div>",
    "</div>",
    ...rows
  ].join("");
}

function renderJsonPreview() {
  $("jsonPreview").value = JSON.stringify({
    shared: state.shared,
    profiles: state.profiles
  }, null, 2);
}

async function savePreferences() {
  try {
    const shared = {
      ...state.shared,
      preferences: {
        ...state.shared.preferences,
        clearCookiesOnSwitch: $("clearCookiesOnSwitch").checked,
        consentCookie: $("consentCookie").value.trim(),
        defaultGoogleDomain: $("defaultGoogleDomain").value,
        includeMapsRequests: $("includeMapsRequests").checked,
        maxLocations: Number($("maxLocations").value) || 150,
        pwsOff: $("pwsOff").checked,
        recentLimit: Number($("recentLimit").value) || 6,
        resultsPerPage: Number($("resultsPerPage").value) || 10
      }
    };

    state = await sendMessage("SAVE_SHARED", { shared });
    render();
    showToast("Preferences saved");
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

async function setConsentCookie() {
  try {
    const result = await sendMessage("SET_CONSENT_COOKIE", {
      value: $("consentCookie").value.trim()
    });
    showToast(`Consent cookie set on ${result.set || 0} domain(s)`);
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

function exportData() {
  const payload = JSON.stringify({
    shared: state.shared,
    profiles: state.profiles,
    exportedAt: new Date().toISOString()
  }, null, 2);
  $("jsonPreview").value = payload;

  const blob = new Blob([payload], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "juris-digital-geoswitch-export.json";
  link.click();
  URL.revokeObjectURL(url);
}

async function importData(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const text = await file.text();
    const payload = JSON.parse(text);
    const shared = payload.shared || payload;
    state = await sendMessage(payload.profiles ? "SAVE_STATE" : "SAVE_SHARED", {
      shared,
      profiles: payload.profiles
    });
    render();
    showToast("Markets imported");
  } catch (error) {
    showToast(error.message || String(error), true);
  } finally {
    event.target.value = "";
  }
}

async function resetMarkets() {
  try {
    state = await sendMessage("RESET_LOCATIONS");
    render();
    showToast("Preset markets restored");
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

async function deleteMarket(id) {
  try {
    state = await sendMessage("DELETE_LOCATION", { locationId: id });
    render();
    showToast("Market deleted");
  } catch (error) {
    showToast(error.message || String(error), true);
  }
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
