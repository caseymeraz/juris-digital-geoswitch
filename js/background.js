import {
  CONTEXT,
  deleteLocation,
  getActiveLocation,
  getAllState,
  getContextKey,
  getIncognitoAccess,
  patchProfile,
  resetLocations,
  saveProfiles,
  saveShared,
  upsertLocation
} from "./storage.js";
import {
  buildAcceptLanguage,
  buildSearchUrl,
  buildXGeo,
  decorateGoogleSearchUrl,
  sanitizeGoogleDomain
} from "./geo.js";

const HEADER_RULE_ID = 1001;
const HEADER_RULE_IDS = [HEADER_RULE_ID];
const GOOGLE_COOKIE_NAMES = ["UULE"];
const RESOURCE_TYPES = [
  "main_frame",
  "sub_frame",
  "xmlhttprequest",
  "image",
  "ping",
  "other"
];

chrome.runtime.onInstalled.addListener(() => {
  void bootstrap();
});

chrome.runtime.onStartup.addListener(() => {
  void bootstrap();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  if (changes.jdGeoSwitchShared || changes.jdGeoSwitchProfiles) {
    void rebuildExtensionState();
  }
});

chrome.contextMenus.onClicked.addListener((info) => {
  void handleContextMenu(info);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url) {
    void maybeRewriteGoogleSearch(tabId, changeInfo.url);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  void handleMessage(message, sender)
    .then((payload) => sendResponse({ ok: true, ...payload }))
    .catch((error) => {
      console.error(error);
      sendResponse({ ok: false, error: error.message || String(error) });
    });
  return true;
});

async function bootstrap() {
  await getAllState();
  await rebuildExtensionState();
}

async function handleMessage(message) {
  const type = message?.type;
  const contextKey = getContextKey();

  switch (type) {
    case "GET_STATE":
      return getPublicState();

    case "PATCH_PROFILE":
      await patchProfile(contextKey, message.patch || {});
      await maybeClearCookiesOnSwitch(message.patch || {});
      await rebuildExtensionState();
      return getPublicState();

    case "UPSERT_LOCATION": {
      const result = await upsertLocation(message.location || {});
      await patchProfile(contextKey, {
        activeLocationId: result.location.id,
        customLocation: null,
        gl: result.location.gl,
        hl: result.location.hl
      });
      await maybeClearCookiesOnSwitch({ activeLocationId: result.location.id });
      await rebuildExtensionState();
      return getPublicState();
    }

    case "DELETE_LOCATION":
      await deleteLocation(message.locationId);
      await rebuildExtensionState();
      return getPublicState();

    case "RESET_LOCATIONS":
      await resetLocations();
      await rebuildExtensionState();
      return getPublicState();

    case "SAVE_SHARED": {
      await saveShared(message.shared || {});
      await rebuildExtensionState();
      return getPublicState();
    }

    case "SAVE_STATE": {
      await saveShared(message.shared || {});
      if (message.profiles) await saveProfiles(message.profiles);
      await rebuildExtensionState();
      return getPublicState();
    }

    case "OPEN_SEARCH": {
      const url = await getSearchUrl(message.query || "");
      await createTab(url);
      return { url };
    }

    case "GET_SEARCH_URL":
      return { url: await getSearchUrl(message.query || "") };

    case "CLEAR_GOOGLE_COOKIES":
      return clearGoogleLocationCookies();

    case "OPEN_OPTIONS":
      await chrome.runtime.openOptionsPage();
      return {};

    case "OPEN_EXTENSION_DETAILS":
      await createTab(`chrome://extensions/?id=${chrome.runtime.id}`);
      return {};

    case "SET_CONSENT_COOKIE":
      return setConsentCookie(message.value || "");

    default:
      throw new Error(`Unknown message type: ${type}`);
  }
}

async function getPublicState() {
  const { shared, profiles } = await getAllState();
  const contextKey = getContextKey();
  const profile = profiles[contextKey];
  const activeLocation = getActiveLocation(profile, shared);
  const rules = await getSessionRules();
  const incognitoAllowed = await getIncognitoAccess();

  return {
    contextKey,
    extensionId: chrome.runtime.id,
    incognitoAllowed,
    shared,
    profiles,
    profile,
    activeLocation,
    headerRuleActive: rules.some((rule) => HEADER_RULE_IDS.includes(rule.id)),
    headerRuleCount: rules.filter((rule) => HEADER_RULE_IDS.includes(rule.id)).length
  };
}

async function getSearchUrl(query) {
  const { shared, profiles } = await getAllState();
  const profile = profiles[getContextKey()];
  const activeLocation = getActiveLocation(profile, shared);
  return buildSearchUrl(profile, shared, activeLocation, query);
}

async function maybeClearCookiesOnSwitch(patch) {
  if (!("activeLocationId" in patch) && !("customLocation" in patch)) return;
  const { shared } = await getAllState();
  if (shared.preferences.clearCookiesOnSwitch) {
    await clearGoogleLocationCookies();
  }
}

async function maybeRewriteGoogleSearch(tabId, rawUrl) {
  const { shared, profiles } = await getAllState();
  const profile = profiles[getContextKey()];
  if (!profile?.enabled) return;

  const activeLocation = getActiveLocation(profile, shared);
  const nextUrl = decorateGoogleSearchUrl(rawUrl, profile, shared, activeLocation);
  if (!nextUrl) return;

  await updateTabUrl(tabId, nextUrl);
}

async function rebuildExtensionState() {
  const { shared, profiles } = await getAllState();
  const contextKey = getContextKey();
  const profile = profiles[contextKey];
  const activeLocation = getActiveLocation(profile, shared);

  await applyHeaderRules(profile, shared, activeLocation);
  await updateAction(profile, activeLocation, contextKey);
  await rebuildContextMenus(shared, profile, activeLocation, contextKey);
}

async function applyHeaderRules(profile, shared, activeLocation) {
  const removeRuleIds = HEADER_RULE_IDS;

  if (!profile.enabled) {
    await updateSessionRules({ removeRuleIds });
    return;
  }

  const domain = sanitizeGoogleDomain(profile.googleDomain || shared.preferences.defaultGoogleDomain);
  const escapedDomain = domain.replace(/\./g, "\\.");
  const prefix = shared.preferences.includeMapsRequests && domain === "google.com"
    ? "(www\\.|maps\\.)?"
    : "(www\\.)?";
  const rule = {
    id: HEADER_RULE_ID,
    priority: 1,
    action: {
      type: "modifyHeaders",
      requestHeaders: [
        {
          header: "x-geo",
          operation: "set",
          value: buildXGeo(activeLocation)
        },
        {
          header: "accept-language",
          operation: "set",
          value: buildAcceptLanguage(profile.hl || activeLocation.hl, profile.gl || activeLocation.gl)
        }
      ]
    },
    condition: {
      regexFilter: `^https://${prefix}${escapedDomain}/`,
      resourceTypes: RESOURCE_TYPES
    }
  };

  await updateSessionRules({
    removeRuleIds,
    addRules: [rule]
  });
}

async function updateAction(profile, activeLocation, contextKey) {
  const enabled = Boolean(profile.enabled);
  const title = enabled
    ? `Juris Digital GeoSwitch: ${activeLocation.name} (${contextKey})`
    : `Juris Digital GeoSwitch: off (${contextKey})`;
  const badgeText = enabled ? "ON" : "";
  const iconPath = {
    16: enabled ? "/assets/icon-active-16.png" : "/assets/icon16.png",
    32: enabled ? "/assets/icon-active-32.png" : "/assets/icon32.png",
    48: enabled ? "/assets/icon-active-48.png" : "/assets/icon48.png",
    128: enabled ? "/assets/icon-active-128.png" : "/assets/icon128.png"
  };

  await Promise.all([
    actionCall("setTitle", { title }),
    actionCall("setBadgeText", { text: badgeText }),
    actionCall("setBadgeBackgroundColor", { color: enabled ? "#0f766e" : "#172026" }),
    actionCall("setIcon", { path: iconPath })
  ]);

  await syncActionAcrossTabs({ badgeText, iconPath, title });
}

async function rebuildContextMenus(shared, profile, activeLocation, contextKey) {
  await contextMenusRemoveAll();

  const rootId = "jd-root";
  contextMenuCreate({
    id: rootId,
    title: `Juris Digital GeoSwitch (${contextKey})`,
    contexts: ["page", "selection", "link"]
  });

  contextMenuCreate({
    id: "jd-toggle",
    parentId: rootId,
    title: profile.enabled ? `Disable ${activeLocation.name}` : `Enable ${activeLocation.name}`,
    contexts: ["page", "selection", "link"]
  });

  contextMenuCreate({
    id: "jd-clear-cookies",
    parentId: rootId,
    title: "Clear Google UULE cookies",
    contexts: ["page", "selection", "link"]
  });

  contextMenuCreate({
    id: "jd-sep-1",
    parentId: rootId,
    type: "separator",
    contexts: ["page", "selection", "link"]
  });

  const limit = Number(shared.preferences.recentLimit || 6);
  [...shared.locations]
    .sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0))
    .slice(0, limit)
    .forEach((location) => {
      contextMenuCreate({
        id: `jd-place:${location.id}`,
        parentId: rootId,
        title: location.id === activeLocation.id ? `${location.name} (active)` : location.name,
        contexts: ["page", "selection", "link"]
      });
    });

  contextMenuCreate({
    id: "jd-sep-2",
    parentId: rootId,
    type: "separator",
    contexts: ["page", "selection", "link"]
  });

  contextMenuCreate({
    id: "jd-options",
    parentId: rootId,
    title: "Options",
    contexts: ["page", "selection", "link"]
  });
}

async function handleContextMenu(info) {
  const id = String(info.menuItemId || "");
  const contextKey = getContextKey();

  if (id === "jd-toggle") {
    const { profiles } = await getAllState();
    await patchProfile(contextKey, {
      enabled: !profiles[contextKey].enabled
    });
    await rebuildExtensionState();
    return;
  }

  if (id === "jd-clear-cookies") {
    await clearGoogleLocationCookies();
    return;
  }

  if (id === "jd-options") {
    await chrome.runtime.openOptionsPage();
    return;
  }

  if (id.startsWith("jd-place:")) {
    const locationId = id.replace("jd-place:", "");
    const { shared } = await getAllState();
    const location = shared.locations.find((item) => item.id === locationId);
    if (!location) return;

    await upsertLocation({
      ...location,
      timestamp: Date.now()
    });
    await patchProfile(contextKey, {
      activeLocationId: locationId,
      customLocation: null,
      enabled: true,
      gl: location.gl,
      hl: location.hl
    });
    await maybeClearCookiesOnSwitch({ activeLocationId: locationId });
    await rebuildExtensionState();
  }
}

async function clearGoogleLocationCookies() {
  const cookies = [];
  for (const name of GOOGLE_COOKIE_NAMES) {
    cookies.push(...await cookiesGetAll({ name }));
  }

  const removals = cookies.map((cookie) => {
    const domain = String(cookie.domain || "").replace(/^\./, "");
    const path = cookie.path || "/";
    const details = {
      name: cookie.name,
      storeId: cookie.storeId,
      url: `https://${domain}${path}`
    };
    return cookiesRemove(details);
  });

  const results = await Promise.allSettled(removals);
  return {
    removed: results.filter((result) => result.status === "fulfilled" && result.value).length,
    attempted: cookies.length
  };
}

async function setConsentCookie(value) {
  const consent = String(value || "").trim();
  if (!consent) return { set: 0 };

  const domains = ["google.com"];
  const results = await Promise.allSettled(domains.map((domain) => {
    return cookiesSet({
      url: `https://www.${domain}/`,
      domain: `.${domain}`,
      name: "CONSENT",
      value: consent,
      path: "/",
      secure: true,
      sameSite: "no_restriction"
    });
  }));

  return {
    set: results.filter((result) => result.status === "fulfilled" && result.value).length
  };
}

function contextMenuCreate(options) {
  try {
    chrome.contextMenus.create(options, () => void chrome.runtime.lastError);
  } catch (error) {
    console.debug(error);
  }
}

function contextMenusRemoveAll() {
  return new Promise((resolve) => {
    chrome.contextMenus.removeAll(() => resolve());
  });
}

function updateSessionRules(options) {
  return new Promise((resolve, reject) => {
    chrome.declarativeNetRequest.updateSessionRules(options, () => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve();
    });
  });
}

function getSessionRules() {
  return new Promise((resolve, reject) => {
    chrome.declarativeNetRequest.getSessionRules((rules) => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(rules || []);
    });
  });
}

function actionCall(method, payload) {
  return new Promise((resolve) => {
    chrome.action[method](payload, () => {
      const error = chrome.runtime.lastError;
      if (error) console.warn(`chrome.action.${method} failed: ${error.message}`);
      resolve();
    });
  });
}

async function syncActionAcrossTabs({ badgeText, iconPath, title }) {
  const tabs = await tabsQuery({});
  await Promise.all(tabs.map((tab) => {
    if (!tab.id) return Promise.resolve();
    return Promise.all([
      actionCall("setTitle", { tabId: tab.id, title }),
      actionCall("setBadgeText", { tabId: tab.id, text: badgeText }),
      actionCall("setBadgeBackgroundColor", { tabId: tab.id, color: badgeText ? "#0f766e" : "#172026" }),
      actionCall("setIcon", { tabId: tab.id, path: iconPath })
    ]);
  }));
}

function cookiesGetAll(details) {
  return new Promise((resolve) => chrome.cookies.getAll(details, (items) => resolve(items || [])));
}

function cookiesRemove(details) {
  return new Promise((resolve) => chrome.cookies.remove(details, resolve));
}

function cookiesSet(details) {
  return new Promise((resolve) => chrome.cookies.set(details, resolve));
}

function createTab(url) {
  return new Promise((resolve, reject) => {
    chrome.tabs.create({ url }, (tab) => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(tab);
    });
  });
}

function updateTabUrl(tabId, url) {
  return new Promise((resolve) => {
    chrome.tabs.update(tabId, { url }, () => {
      const error = chrome.runtime.lastError;
      if (error) console.warn(`chrome.tabs.update failed: ${error.message}`);
      resolve();
    });
  });
}

function tabsQuery(queryInfo) {
  return new Promise((resolve) => {
    chrome.tabs.query(queryInfo, (tabs) => {
      const error = chrome.runtime.lastError;
      if (error) {
        console.warn(`chrome.tabs.query failed: ${error.message}`);
        resolve([]);
        return;
      }
      resolve(tabs || []);
    });
  });
}
