/*
 * Store entry (simulated store, see docs/store.md).
 *
 * The site config's store-entry is the site-wide switch for the demo:
 * - "off": every buy.viasat.com link and address lookup goes to buy.viasat.com.
 * - "param": they go to /store when the visitor opened the site with ?store=1. It is kept for
 *   the browser tab, so the demo can be shown across pages; ?store=0 ends it.
 * - "always": they always go to /store.
 * The /store page itself works whatever the switch says.
 *
 * Plan buttons (links to buy.viasat.com whose text names a plan, such as "Get Viasat Unleashed
 * Max") open /store with that plan chosen. An authored ?plan= on the link (URL key or SKU) wins.
 */

import { getConfigValue, loadStoreConfig } from './store-config.js';

const BUY_VIASAT_HOST = 'buy.viasat.com';
const STORE_PATH = '/store';
const DEMO_KEY = 'viasat-store-demo';

/**
 * Whether this tab asked for the demo: ?store=1 now or earlier in the tab. ?store=0 forgets it.
 * @returns {boolean}
 */
function askedForStore() {
  const value = new URLSearchParams(window.location.search).get('store');
  try {
    if (value === '1') sessionStorage.setItem(DEMO_KEY, '1');
    if (value === '0') sessionStorage.removeItem(DEMO_KEY);
    return sessionStorage.getItem(DEMO_KEY) === '1';
  } catch {
    return value === '1';
  }
}

/**
 * Where a link or lookup to buy.viasat.com should go: /store when store-entry allows it, else
 * where it was going. Any other destination is left alone.
 * @param {string} destination Authored destination
 * @param {string} [plan] Plan to choose in the store (URL key or SKU)
 * @returns {Promise<string>}
 */
export async function storeDestination(destination, plan = '') {
  const url = new URL(destination, window.location.href);
  if (url.hostname !== BUY_VIASAT_HOST) return destination;
  await loadStoreConfig();
  const entry = getConfigValue('store-entry');
  if (entry !== 'always' && !(entry === 'param' && askedForStore())) return destination;
  const store = new URL(STORE_PATH, window.location.origin);
  if (plan) store.searchParams.set('plan', plan);
  return store.href;
}

/**
 * The plan a link is for: its ?plan= if authored, else the longest plan name in its text.
 * @param {HTMLAnchorElement} link
 * @returns {Promise<string>} URL key, SKU, or ''
 */
async function planFor(link) {
  const authored = new URL(link.href).searchParams.get('plan');
  if (authored) return authored;
  const label = link.textContent.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!label) return '';
  const { getProducts, attribute } = await import('./store-data.js');
  const plans = (await getProducts()).filter((product) => attribute(product, 'product_type') === 'plan');
  const named = plans
    .filter((plan) => label.includes(plan.name.toLowerCase()))
    .sort((a, b) => b.name.length - a.name.length);
  return named[0]?.urlKey || '';
}

/**
 * Sends clicks on buy.viasat.com links to /store when store-entry allows it. Loads nothing
 * until such a link is clicked. Clicks meant for a new tab or window (modifier keys) are left
 * alone; a link that opens a new tab still does when it goes to buy.viasat.com, and /store
 * opens in the same tab, like the address lookup.
 */
export default function routeStoreLinks() {
  askedForStore();
  document.addEventListener('click', async (e) => {
    const link = e.target.closest?.('a[href]');
    if (!link || link.hostname !== BUY_VIASAT_HOST || e.defaultPrevented) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    let destination = link.href;
    try {
      const store = await storeDestination(link.href);
      if (store !== link.href) {
        // the store works without a plan, so a sheet that cannot load is not a reason to stop
        const plan = await planFor(link).catch(() => '');
        destination = await storeDestination(link.href, plan);
      }
    } finally {
      if (destination === link.href && link.target === '_blank') {
        window.open(destination, '_blank', 'noopener');
      } else {
        window.location.assign(destination);
      }
    }
  });
}
