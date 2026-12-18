/*
 * Store data (simulated store, see docs/store.md).
 * The only place the store reads data. The store block only sees what these functions return:
 *   getProducts()          Catalog Service ProductViews (SimpleProductView, ComplexProductView)
 *   checkCoverage(address) whether a test address is covered, and which plans it gets
 *   getInstallDates()      upcoming installation dates, from the rules sheet
 *   placeOrder(cart)       a demo confirmation; nothing is sent anywhere
 *
 * store-mode "mock" (default) reads the DA sheets in /data/mock/, the only copy of the mock data.
 * A sheet that is missing or empty is an error, which the store block shows to the visitor.
 * store-mode "commerce" reads products from the Catalog Service instead.
 */

import { getConfigValue, getHeaders } from './store-config.js';

const PRODUCTS_SHEET = '/data/mock/store-products.json';
const COVERAGE_SHEET = '/data/mock/store-coverage.json';
const INSTALL_DATES_SHEET = '/data/mock/store-install-dates.json';
const CURRENCY = 'USD';

const text = (value) => String(value ?? '').trim();
const list = (value) => text(value).split(',').map((item) => item.trim()).filter(Boolean);
const money = (value) => ({ amount: { value, currency: CURRENCY } });

const sheetCache = new Map();

/**
 * Loads a sheet's rows once per page. Rejects when the sheet is missing, invalid or empty;
 * a failed load is not cached, so a later call tries again.
 * @param {string} path Sheet JSON path
 * @returns {Promise<object[]>}
 */
function loadRows(path) {
  if (!sheetCache.has(path)) {
    const rows = fetch(path)
      .then((resp) => {
        if (!resp.ok) throw new Error(`store: ${path} returned HTTP ${resp.status}`);
        return resp.json();
      })
      .then(({ data } = {}) => {
        if (!Array.isArray(data) || !data.length) throw new Error(`store: ${path} has no rows`);
        return data;
      });
    rows.catch(() => sheetCache.delete(path));
    sheetCache.set(path, rows);
  }
  return sheetCache.get(path);
}

const ATTRIBUTES = [
  ['type', 'product_type', 'Type'],
  ['billing', 'billing', 'Billing'],
  ['promo_months', 'promo_months', 'Promotion months'],
  ['badge', 'badge', 'Badge'],
  ['includes', 'includes', 'Includes'],
  ['required', 'required', 'Required'],
  ['excluded_regions', 'excluded_regions', 'Not sold in'],
  ['address_only', 'address_only', 'Only where an address lists it'],
  ['features', 'features', 'Features'],
  ['price_lock', 'price_lock', 'Price lock guarantee'],
  ['highlight', 'highlight', 'Highlight'],
];

/**
 * Turns one products sheet row into a Catalog Service SimpleProductView.
 * @param {object} row Sheet row
 * @returns {object|null} null when the row has no usable price
 */
export function rowToProductView(row) {
  const regular = parseFloat(text(row.price_regular));
  if (!text(row.sku) || Number.isNaN(regular)) return null;
  const promo = parseFloat(text(row.price_promo));
  return {
    __typename: 'SimpleProductView',
    sku: text(row.sku),
    urlKey: text(row.url_key),
    name: text(row.name),
    shortDescription: text(row.short_description),
    price: {
      regular: money(regular),
      final: money(Number.isNaN(promo) ? regular : promo),
    },
    attributes: ATTRIBUTES
      .filter(([column]) => text(row[column]))
      .map(([column, name, label]) => ({ name, label, value: text(row[column]) })),
  };
}

/**
 * Turns all products sheet rows into ProductViews: one per row, except rows with a parent_sku,
 * which become the option values of their parent's ComplexProductView.
 * @param {object[]} rows Sheet rows
 * @returns {object[]}
 */
export function rowsToProductViews(rows) {
  const variants = rows.filter((row) => text(row.parent_sku));
  return rows
    .filter((row) => !text(row.parent_sku))
    .map((row) => {
      const children = variants
        .filter((variant) => text(variant.parent_sku) === text(row.sku))
        .map(rowToProductView)
        .filter(Boolean);
      if (!children.length) return rowToProductView(row);
      return {
        __typename: 'ComplexProductView',
        sku: text(row.sku),
        urlKey: text(row.url_key),
        name: text(row.name),
        shortDescription: text(row.short_description),
        attributes: ATTRIBUTES
          .filter(([column]) => text(row[column]))
          .map(([column, name, label]) => ({ name, label, value: text(row[column]) })),
        options: [{
          id: text(row.sku),
          title: text(row.name),
          required: false,
          multi: false,
          values: children.map((product) => ({
            __typename: 'ProductViewOptionValueProduct',
            id: product.sku,
            title: product.name,
            inStock: true,
            product,
          })),
        }],
      };
    })
    .filter(Boolean);
}

const PRODUCTS_QUERY = `query STORE_PRODUCTS($skus: [String]) {
  products(skus: $skus) {
    __typename sku urlKey name shortDescription
    attributes(roles: []) { name label value }
    ... on SimpleProductView {
      price { regular { amount { value currency } } final { amount { value currency } } }
    }
    ... on ComplexProductView {
      options { id title required multi values { id title inStock
        ... on ProductViewOptionValueProduct { product { sku name shortDescription
          price { regular { amount { value currency } } final { amount { value currency } } } } }
      } }
    }
  }
}`;

/**
 * Catalog Service products by SKU (store-mode "commerce"). Not used in the POC: no endpoint yet.
 * @param {string[]} skus SKUs to load
 * @returns {Promise<object[]>}
 */
async function fetchCommerceProducts(skus) {
  const resp = await fetch(getConfigValue('commerce-endpoint'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getHeaders('cs') },
    body: JSON.stringify({ query: PRODUCTS_QUERY, variables: { skus } }),
  });
  if (!resp.ok) throw new Error(`store: catalog HTTP ${resp.status}`);
  const { data } = await resp.json();
  return data?.products || [];
}

/**
 * All store products (plans, add-ons, fees) as ProductViews.
 * @param {string[]} [skus] Limit to these SKUs (Commerce mode needs them)
 * @returns {Promise<object[]>}
 */
export async function getProducts(skus = []) {
  if (getConfigValue('store-mode') === 'commerce') return fetchCommerceProducts(skus);
  const products = rowsToProductViews(await loadRows(PRODUCTS_SHEET));
  return skus.length ? products.filter((product) => skus.includes(product.sku)) : products;
}

/**
 * Broadband labels: one structured content document per plan, authored in DA with the
 * broadband-label schema (docs/schemas/broadband-label.json) and named after the plan's URL key,
 * read from the structured content delivery service. They stay when Commerce replaces the
 * catalog. A plan without a document is shown without a label.
 * @param {object[]} plans Plans (ProductView), each with urlKey and sku
 * @returns {Promise<Map<string, object>>} SKU -> the document's data
 */
export async function getBroadbandLabels(plans) {
  const base = String(getConfigValue('store-labels-url') || '').replace(/\/+$/, '');
  const labels = new Map();
  if (!base) return labels;
  await Promise.all(plans.filter((plan) => plan.urlKey).map(async (plan) => {
    try {
      const resp = await fetch(`${base}/${encodeURIComponent(plan.urlKey)}`);
      if (resp.status === 404) return;
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const { data } = await resp.json();
      if (data?.sku !== plan.sku) {
        // eslint-disable-next-line no-console
        console.warn(`store: broadband label ${plan.urlKey} is for ${data?.sku}, not ${plan.sku}`);
        return;
      }
      labels.set(plan.sku, data);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn(`store: broadband label ${plan.urlKey} did not load`, error);
    }
  }));
  return labels;
}

const normalize = (value) => text(value).toLowerCase().replace(/[.,#]/g, ' ').replace(/\s+/g, ' ')
  .trim();

// street words written either way compare equal
const STREET_WORDS = {
  street: 'st',
  road: 'rd',
  drive: 'dr',
  avenue: 'ave',
  lane: 'ln',
  court: 'ct',
  highway: 'hwy',
  apartment: 'apt',
  north: 'n',
  south: 's',
  east: 'e',
  west: 'w',
  northeast: 'ne',
};
const words = (value) => normalize(value).split(' ').filter(Boolean)
  .map((word) => STREET_WORDS[word] || word);

/** Edit distance between two strings (Levenshtein). */
function distance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  [...a].forEach((charA, i) => {
    const current = [i + 1];
    [...b].forEach((charB, j) => {
      const swap = previous[j] + (charA === charB ? 0 : 1);
      current.push(Math.min(previous[j + 1] + 1, current[j] + 1, swap));
    });
    previous = current;
  });
  return previous[b.length];
}

/** Close enough to be a typo: about one wrong letter in five. */
const near = (a, b) => distance(a, b) <= Math.max(1, Math.floor(b.length / 5));

/**
 * Finds a 5-digit ZIP in typed text. A 5-digit street number at the start is not a ZIP.
 * @param {string} value Typed address
 * @returns {string} The ZIP, or ''
 */
export function findZip(value) {
  const matches = [...text(value).matchAll(/\b\d{5}\b/g)];
  const zips = matches.filter((match) => match.index > 0 || text(value) === match[0]);
  return zips.length ? zips[zips.length - 1][0] : '';
}

const UNIT_WORDS = ['apt', 'unit', 'ste', 'suite', 'fl', 'rm'];

function compareStreet(street, city, typed) {
  const typedStreet = typed.slice(0, street.length).join(' ');
  const streetOk = typed[0] === street[0] && near(typedStreet, street.join(' '));
  const typedCity = typed.slice(street.length, street.length + city.length).join(' ');
  return {
    streetOk,
    cityOk: streetOk && near(typedCity, city.join(' ')),
    score: distance(typedStreet, street.join(' ')),
  };
}

/**
 * How a coverage row compares with the typed words: the street must have the same house number
 * and be spelled nearly the same, with or without the row's unit; the words after the street are
 * checked against the city.
 */
function compareRow(row, typed) {
  const street = words(row.street);
  const city = words(row.city);
  const unitAt = street.findIndex((word) => UNIT_WORDS.includes(word));
  const building = unitAt > 0 ? street.slice(0, unitAt) : street;
  const withUnit = compareStreet(street, city, typed);
  const result = withUnit.streetOk || building === street
    ? withUnit : compareStreet(building, city, typed);
  return { row, ...result };
}

/**
 * Looks a typed address up in the coverage sheet, correcting it the way an address-validation
 * service would: a misspelled street, a wrong or missing ZIP, and ZIP+4 added (zip4 column).
 * - ZIP alone: its city and state ("need-street"), as a ZIP lookup service would; no street.
 * - Street (nearly) matches and the ZIP matches: that address.
 * - Street and city (nearly) match: that address, with its ZIP.
 * - A ZIP that matches no street: not available. No ZIP and no match: ask for the ZIP.
 * @param {object} address Typed address
 * @param {string} address.addressLine1 Street line, may include city, state and ZIP
 * @param {string} [address.addressLine2] Unit
 * @returns {Promise<{status: string, address: object|null, plans: string[]}>}
 *   status: "available", "unavailable", "need-zip" (no ZIP and no match), or "need-street"
 *   (a ZIP alone; then place holds its city, region and postalCode)
 */
export async function checkCoverage({ addressLine1 = '', addressLine2 = '' } = {}) {
  const rows = await loadRows(COVERAGE_SHEET);
  const zip = findZip(addressLine1);
  const zipOf = (row) => text(row.postal_code).padStart(5, '0');
  const typed = words(addressLine1).filter((word) => word !== zip);
  const byScore = (a, b) => a.score - b.score;
  if (zip && !/[a-z]/.test(normalize(addressLine1))) {
    const known = rows.find((r) => zipOf(r) === zip);
    if (!known) return { status: 'unavailable', address: null, plans: [] };
    const place = {
      city: text(known.city),
      region: text(known.region).toUpperCase(),
      postalCode: zip,
    };
    return {
      status: 'need-street', address: null, place, plans: [],
    };
  }
  const streets = rows.map((r) => compareRow(r, typed)).filter((match) => match.streetOk);
  const withZip = streets.filter((match) => zip && zipOf(match.row) === zip).sort(byScore);
  const withCity = streets.filter((match) => match.cityOk).sort(byScore);
  const row = (withZip[0] || withCity[0])?.row;
  if (!row && !zip) return { status: 'need-zip', address: null, plans: [] };
  if (!row) return { status: 'unavailable', address: null, plans: [] };
  const zip4 = text(row.zip4).padStart(4, '0');
  const address = {
    street: text(row.street),
    unit: text(addressLine2),
    city: text(row.city),
    region: text(row.region).toUpperCase(),
    postalCode: text(row.zip4) ? `${zipOf(row)}-${zip4}` : zipOf(row),
  };
  if (text(row.available).toLowerCase() !== 'yes') return { status: 'unavailable', address, plans: [] };
  return { status: 'available', address, plans: list(row.plans) };
}

/**
 * Upcoming installation dates, soonest first. A scheduling service would replace this.
 * @returns {Promise<{date: string, full: boolean, windows: object[]}[]>}
 */
export async function getInstallDates() {
  const [rows, { default: upcomingDates }] = await Promise.all([
    loadRows(INSTALL_DATES_SHEET),
    import('./date-slots.js'),
  ]);
  return upcomingDates(rows);
}

/**
 * Demo order: returns a reference and sends nothing anywhere.
 * @returns {Promise<{orderNumber: string}>}
 */
export async function placeOrder() {
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);
  return { orderNumber: `DEMO-${stamp}` };
}

/**
 * Reads an attribute value from a ProductView.
 * @param {object} product ProductView
 * @param {string} name Attribute name
 * @returns {string}
 */
export function attribute(product, name) {
  return product?.attributes?.find((attr) => attr.name === name)?.value || '';
}

export { list as splitList };
