/*
 * Store data (simulated store, see docs/store.md).
 * The only place the store reads data. The store block only sees what these functions return:
 *   getProducts()          Catalog Service ProductViews (SimpleProductView, ComplexProductView)
 *   checkCoverage(address) whether a test address is covered, and which plans it gets
 *   placeOrder(cart)       a demo confirmation; nothing is sent anywhere
 *
 * store-mode "mock" (default) reads the DA sheets in /data/mock/, the only copy of the mock data.
 * A sheet that is missing or empty is an error, which the store block shows to the visitor.
 * store-mode "commerce" reads products from the Catalog Service instead.
 */

import { getConfigValue, getHeaders } from './store-config.js';

const PRODUCTS_SHEET = '/data/mock/store-products.json';
const COVERAGE_SHEET = '/data/mock/store-coverage.json';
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
  ['data', 'data', 'Data'],
  ['contract', 'contract', 'Contract'],
  ['badge', 'badge', 'Badge'],
  ['includes', 'includes', 'Includes'],
  ['required', 'required', 'Required'],
  ['excluded_regions', 'excluded_regions', 'Not sold in'],
  ['address_only', 'address_only', 'Only where an address lists it'],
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

const normalize = (value) => text(value).toLowerCase().replace(/[.,#]/g, ' ').replace(/\s+/g, ' ')
  .trim();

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

/**
 * Looks a typed address up in the coverage sheet: by ZIP, else by street and city.
 * @param {object} address Typed address
 * @param {string} address.addressLine1 Street line, may include city, state and ZIP
 * @param {string} [address.addressLine2] Unit
 * @returns {Promise<{status: string, address: object|null, plans: string[]}>}
 *   status: "available", "unavailable", or "need-zip" (no ZIP and no single match)
 */
export async function checkCoverage({ addressLine1 = '', addressLine2 = '' } = {}) {
  const rows = await loadRows(COVERAGE_SHEET);
  const zip = findZip(addressLine1);
  const typed = normalize(addressLine1);
  let matches;
  if (zip) {
    matches = rows.filter((row) => text(row.postal_code).padStart(5, '0') === zip);
  } else {
    matches = rows.filter((row) => normalize(row.street) && typed.startsWith(normalize(row.street))
      && typed.includes(normalize(row.city)));
    if (matches.length !== 1) {
      return { status: 'need-zip', address: null, plans: [] };
    }
  }
  const row = matches[0];
  if (!row) return { status: 'unavailable', address: null, plans: [] };
  const address = {
    street: text(row.street),
    unit: text(addressLine2),
    city: text(row.city),
    region: text(row.region).toUpperCase(),
    postalCode: text(row.postal_code).padStart(5, '0'),
  };
  if (text(row.available).toLowerCase() !== 'yes') return { status: 'unavailable', address, plans: [] };
  return { status: 'available', address, plans: list(row.plans) };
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
