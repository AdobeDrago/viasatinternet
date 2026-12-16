/*
 * Store config (simulated store, see docs/store.md).
 *
 * Reads the site config's public.default section from /config.json, the same place and the
 * same key names as the Adobe Commerce boilerplate (commerce-endpoint, headers.cs, ...).
 * getConfigValue() and getHeaders() match @dropins/tools/lib/aem/configs.js, so connecting
 * Commerce later only changes the import. Call loadStoreConfig() once before reading values.
 *
 * When /config.json is missing (this site has none yet) the store runs on DEFAULTS.
 * Everything in the public config is served to every visitor: never put a secret in it.
 */

const CONFIG_PATH = '/config.json';

export const DEFAULTS = {
  'store-mode': 'mock',
  'store-entry': 'param',
  'store-abandon-delay-seconds': 45,
  // broadband label documents (structured content); use .../live/... once they are published
  'store-labels-url': 'https://da-sc.adobeaem.workers.dev/preview/adobedrago/viasatinternet/products',
};

/**
 * Whether a demo switch is on for this tab: ?name=1 turns it on, ?name=0 turns it off.
 * @param {string} name URL parameter
 * @param {string} key sessionStorage key
 * @returns {boolean}
 */
export function tabSwitch(name, key) {
  const value = new URLSearchParams(window.location.search).get(name);
  try {
    if (value === '1') sessionStorage.setItem(key, '1');
    if (value === '0') sessionStorage.removeItem(key);
    return sessionStorage.getItem(key) === '1';
  } catch {
    return value === '1';
  }
}

/** Whether checkout suggests installation dates (?dates=1) instead of the plain date field. */
export const askedForDates = () => tabSwitch('dates', 'viasat-store-dates');

let config = {};
let configPromise;

/**
 * Loads the public site config once. Never rejects: a missing config means DEFAULTS.
 * @returns {Promise<object>} The public.default section, or an empty object
 */
export function loadStoreConfig() {
  if (!configPromise) {
    configPromise = fetch(CONFIG_PATH)
      .then((resp) => (resp.ok ? resp.json() : {}))
      .then((json) => json?.public?.default || {})
      .catch(() => ({}))
      .then((root) => {
        config = root;
        return config;
      });
  }
  return configPromise;
}

/**
 * Reads a config value; dots walk into nested objects ("headers.cs").
 * @param {string} key Config key
 * @returns {*} The value, the default, or undefined
 */
export function getConfigValue(key) {
  const value = key.split('.').reduce((node, part) => (node == null ? node : node[part]), config);
  return value ?? DEFAULTS[key];
}

/**
 * Headers for a Commerce request scope ("cs" for Catalog Service), merged over headers.all.
 * @param {string} scope Header scope
 * @returns {Record<string, string>}
 */
export function getHeaders(scope) {
  const headers = config.headers || {};
  return { ...(headers.all || {}), ...(headers[scope] || {}) };
}
