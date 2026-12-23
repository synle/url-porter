/**
 * Chrome Storage API wrappers.
 *
 * Config rules use `chrome.storage.sync` (synced across devices).
 * Homepage URL, sync server URL, and history use `chrome.storage.local`.
 */

import { validateWildcardEntries } from "./configUtils.js";

/** Default sync server URL, overridable at build time via env var. */
const DEFAULT_SYNC_URL =
  import.meta.env.VITE_DEFAULT_URL_PORTER_SYNC_SERVER_URL ||
  "https://synle.github.io/fav/url-porter.json";

export { DEFAULT_SYNC_URL };

/**
 * Retrieve the saved config entries from sync storage.
 * Returns an empty array if nothing is stored or on error.
 *
 * @returns {Promise<import('./configUtils.js').RawConfigEntry[]>}
 */
export function getConfig() {
  return new Promise((resolve) => {
    try {
      chrome.storage.sync.get(["jsonConfig"], (result) => {
        if (chrome.runtime.lastError) {
          console.error("getConfig error:", chrome.runtime.lastError);
          return resolve([]);
        }
        resolve(result.jsonConfig || []);
      });
    } catch (err) {
      console.error("getConfig exception:", err);
      resolve([]);
    }
  });
}

/**
 * Strip single-line (//) and multi-line block comments from a JSON string.
 * Preserves comment-like content inside quoted strings.
 *
 * @param {string} jsonString - JSON text potentially containing comments
 * @returns {string} Comment-free JSON
 */
export function stripJsonComments(jsonString) {
  return jsonString
    .replace(/\\"|"(?:\\"|[^"])*"|(\/\/.*|\/\*[\s\S]*?\*\/)/g, (m, g) => (g ? "" : m))
    .trim();
}

/**
 * Parse, validate wildcard templates, and persist config entries to sync storage.
 * Accepts a JSON string (comments are stripped before parsing).
 *
 * @param {string} input_value - JSON string of config entries
 * @returns {Promise<void>}
 */
export function setConfig(input_value) {
  return new Promise((resolve, reject) => {
    if (!input_value) {
      input_value = `[]`;
    }

    let jsonConfig;
    try {
      const cleanedJson = stripJsonComments(input_value);
      jsonConfig = JSON.parse(cleanedJson);
    } catch (e) {
      reject("Invalid JSON: " + e.message);
      return;
    }

    const wildcardError = validateWildcardEntries(jsonConfig);
    if (wildcardError) {
      reject(wildcardError);
      return;
    }

    chrome.storage.sync.set({ jsonConfig }, () => {
      if (chrome.runtime.lastError) {
        reject("Storage error: " + chrome.runtime.lastError.message);
        return;
      }
      resolve();
    });
  });
}

/**
 * Get the user's configured homepage URL from local storage.
 *
 * @returns {Promise<string>} Homepage URL or empty string
 */
export function getHomepageUrl() {
  return new Promise((resolve) => {
    chrome.storage.local.get("homepageUrl", (result) => {
      resolve(result.homepageUrl || "");
    });
  });
}

/**
 * Save the homepage URL to local storage.
 *
 * @param {string} input_value - The homepage URL to save
 * @returns {Promise<void>}
 */
export function saveHomepageUrl(input_value) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ homepageUrl: input_value }, () => {
      resolve();
    });
  });
}

/**
 * Get the remote sync server URL from local storage.
 * Falls back to DEFAULT_SYNC_URL if none is stored.
 *
 * @returns {Promise<string>}
 */
export function getSyncUrl() {
  return new Promise((resolve) => {
    chrome.storage.local.get("syncUrl", (result) => {
      resolve(result.syncUrl || DEFAULT_SYNC_URL);
    });
  });
}

/**
 * Save the sync server URL to local storage.
 *
 * @param {string} input_value - The sync server URL
 * @returns {Promise<void>}
 */
export function setSyncUrlToStorage(input_value) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ syncUrl: input_value }, () => {
      resolve();
    });
  });
}

/**
 * Get the bookmark folder name from local storage.
 *
 * @returns {Promise<string>} Folder name or "url-porter"
 */
export function getBookmarkFolderName() {
  return new Promise((resolve) => {
    chrome.storage.local.get("bookmarkFolderName", (result) => {
      resolve(result.bookmarkFolderName || "url-porter");
    });
  });
}

/**
 * Save the bookmark folder name to local storage.
 *
 * @param {string} input_value - The bookmark folder name to save
 * @returns {Promise<void>}
 */
export function setBookmarkFolderName(input_value) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ bookmarkFolderName: input_value }, () => {
      resolve();
    });
  });
}

/**
 * Get the GitHub org grouping threshold from local storage.
 * Orgs with at least this many repos get their own subfolder; others go to "misc".
 *
 * @returns {Promise<number>} Threshold (default 3)
 */
export function getGithubOrgThreshold() {
  return new Promise((resolve) => {
    chrome.storage.local.get("githubOrgThreshold", (result) => {
      resolve(result.githubOrgThreshold || 3);
    });
  });
}

/**
 * Save the GitHub org grouping threshold to local storage.
 *
 * @param {number} input_value - The threshold to save
 * @returns {Promise<void>}
 */
export function setGithubOrgThreshold(input_value) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ githubOrgThreshold: input_value }, () => {
      resolve();
    });
  });
}

/**
 * Validate that a string is a well-formed http(s) URL.
 *
 * @param {string} url - The URL string to validate
 * @returns {boolean} True if the string is a valid http or https URL
 */
export function isValidUrl(url) {
  try {
    const urlObj = new URL(url);
    return urlObj.protocol === "http:" || urlObj.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Get all stored PR statuses from local storage.
 * Returns an object keyed by canonical PR URL with status values.
 *
 * @returns {Promise<Object<string, "merged" | "closed" | "open">>}
 */
export function getPrStatuses() {
  return new Promise((resolve) => {
    chrome.storage.local.get("prStatuses", (result) => {
      resolve(result.prStatuses || {});
    });
  });
}

/**
 * Save a single PR status to local storage.
 * Merges with existing statuses.
 *
 * @param {string} url - Canonical PR URL
 * @param {"merged" | "closed" | "open"} status - The PR status
 * @returns {Promise<void>}
 */
export async function setPrStatus(url, status) {
  const existing = await getPrStatuses();
  existing[url] = status;
  return new Promise((resolve) => {
    chrome.storage.local.set({ prStatuses: existing }, () => {
      resolve();
    });
  });
}

/**
 * Get all stored Jira ticket statuses from local storage.
 * Returns an object keyed by canonical ticket URL with status values.
 *
 * @returns {Promise<Object<string, "in_progress" | "closed" | "not_started" | "blocked">>}
 */
export function getJiraStatuses() {
  return new Promise((resolve) => {
    chrome.storage.local.get("jiraStatuses", (result) => {
      resolve(result.jiraStatuses || {});
    });
  });
}

/**
 * Save a single Jira ticket status to local storage.
 * Merges with existing statuses.
 *
 * @param {string} url - Canonical Jira ticket URL
 * @param {"in_progress" | "closed" | "not_started" | "blocked"} status - The ticket status
 * @returns {Promise<void>}
 */
export async function setJiraStatus(url, status) {
  const existing = await getJiraStatuses();
  existing[url] = status;
  return new Promise((resolve) => {
    chrome.storage.local.set({ jiraStatuses: existing }, () => {
      resolve();
    });
  });
}

/**
 * Get the stats minimum visit threshold from local storage.
 * URLs with fewer visits than this are excluded from the stats view.
 *
 * @returns {Promise<number>} Threshold (default 3)
 */
export function getStatsVisitThreshold() {
  return new Promise((resolve) => {
    chrome.storage.local.get("statsVisitThreshold", (result) => {
      resolve(result.statsVisitThreshold || 3);
    });
  });
}

/**
 * Save the stats minimum visit threshold to local storage.
 *
 * @param {number} input_value - The threshold to save
 * @returns {Promise<void>}
 */
export function setStatsVisitThreshold(input_value) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ statsVisitThreshold: input_value }, () => {
      resolve();
    });
  });
}

/**
 * Get the stats maximum results limit from local storage.
 * Caps the number of rows displayed in the stats view.
 *
 * @returns {Promise<number>} Max results (default 200)
 */
export function getStatsMaxResults() {
  return new Promise((resolve) => {
    chrome.storage.local.get("statsMaxResults", (result) => {
      resolve(result.statsMaxResults || 200);
    });
  });
}

/**
 * Save the stats maximum results limit to local storage.
 *
 * @param {number} input_value - The max results to save
 * @returns {Promise<void>}
 */
export function setStatsMaxResults(input_value) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ statsMaxResults: input_value }, () => {
      resolve();
    });
  });
}

/**
 * Get the stats lookback period in months from local storage.
 * Controls how far back in browser history the stats view searches.
 *
 * @returns {Promise<number>} Lookback months (default 6)
 */
export function getStatsLookbackMonths() {
  return new Promise((resolve) => {
    chrome.storage.local.get("statsLookbackMonths", (result) => {
      resolve(result.statsLookbackMonths || 6);
    });
  });
}

/**
 * Save the stats lookback period in months to local storage.
 *
 * @param {number} input_value - The lookback months to save
 * @returns {Promise<void>}
 */
export function setStatsLookbackMonths(input_value) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ statsLookbackMonths: input_value }, () => {
      resolve();
    });
  });
}

/**
 * Get all custom bookmark rules from local storage.
 * Each rule defines how to reconcile a bookmark subfolder from browser history and bookmarks.
 *
 * @returns {Promise<Array<{id: string, name: string, historyKeywords: string[], urlMatchPattern: string, dedupeKeyPattern: string, titleStripPatterns: string[], sortField: string, sortDirection: string, enabled: boolean}>>}
 */
export function getBookmarkRules() {
  return new Promise((resolve) => {
    chrome.storage.local.get("bookmarkRules", (result) => {
      resolve(result.bookmarkRules || []);
    });
  });
}

/**
 * Save custom bookmark rules to local storage.
 *
 * @param {Array<{id: string, name: string, historyKeywords: string[], urlMatchPattern: string, dedupeKeyPattern: string, titleStripPatterns: string[], sortField: string, sortDirection: string, enabled: boolean}>} rules - The bookmark rules to save
 * @returns {Promise<void>}
 */
export function setBookmarkRules(rules) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ bookmarkRules: rules }, () => {
      resolve();
    });
  });
}
