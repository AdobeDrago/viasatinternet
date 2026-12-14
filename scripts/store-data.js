/*
 * Store data (simulated store, see docs/store.md).
 * The only place the store reads data. The store block only sees what these functions return:
 *   getProducts()          Catalog Service ProductViews (SimpleProductView, ComplexProductView)
 *   checkCoverage(address) whether a test address is covered, and which plans it gets
 *   placeOrder(cart)       a demo confirmation; nothing is sent anywhere
 *
 * store-mode "mock" (default) reads the DA sheets in /data/mock/. When a sheet is missing or
 * fails to load, the built-in rows below are used, so the store also works before the sheets
 * are authored. store-mode "commerce" reads products from the Catalog Service instead.
 */

import { getConfigValue, getHeaders } from './store-config.js';

const PRODUCTS_SHEET = '/data/mock/store-products.json';
const COVERAGE_SHEET = '/data/mock/store-coverage.json';
const CURRENCY = 'USD';

// Built-in copy of /data/mock/store-products (same columns). Prices from the Plans and Add-ons
// pages on 2026-12-14. Rows with no price (activation fee, Viasat Voice) are left out until
// someone supplies one.
const PRODUCT_COLUMNS = ['sku', 'url_key', 'type', 'name', 'short_description', 'parent_sku', 'billing',
  'price_regular', 'price_promo', 'promo_months', 'data', 'contract', 'badge', 'includes', 'required',
  'excluded_regions'];
const FALLBACK_PRODUCTS = [
  ['VS-PLAN-ESSENTIALS', 'essentials', 'plan', 'Essentials', 'Reliable internet for lighter data users.', '', 'monthly',
    '69.99', '39.99', '12', '150 GB high-speed, unlimited standard', '24-month contract', 'Most affordable', '', '', ''],
  ['VS-PLAN-UNLEASHED', 'unleashed', 'plan', 'Unleashed', 'Faster internet for households who stream.', '', 'monthly',
    '99.99', '69.99', '12', 'Unlimited high-speed', 'No contract', 'Best value', '', '', ''],
  ['VS-PLAN-UNLEASHED-MAX', 'unleashed-max', 'plan', 'Unleashed Max', 'Max internet for super users & fully connected homes.', '', 'monthly',
    '179.99', '109.99', '12', 'Unlimited high-speed, priority network', 'No contract', 'Maximum performance', 'VS-EASYCARE', '', ''],
  ['VS-FEE-EQUIPMENT', 'equipment-lease', 'fee', 'Equipment lease', '', '', 'monthly',
    '15.00', '', '', '', '', '', '', 'yes', ''],
  ['VS-FEE-INSTALL', 'professional-installation', 'fee', 'Professional installation', '', '', 'one_time',
    '0.00', '', '', '', '', '', '', 'yes', ''],
  ['VS-CYBERPROTECT', 'cyberprotect', 'addon', 'Viasat CyberProtect', 'Cybersecurity powered by Bitdefender.', '', 'monthly',
    '6.99', '0.00', '1', '', '', '', '', '', ''],
  ['VS-EASYCARE-GROUP', 'easycare', 'addon', 'EasyCare', 'Enhanced support options.', '', 'monthly',
    '', '', '', '', '', '', '', '', ''],
  ['VS-EASYCARE', 'easycare-basic', 'addon', 'EasyCare', 'Basic support for your service and equipment.', 'VS-EASYCARE-GROUP', 'monthly',
    '9.99', '0.00', '3', '', '', '', '', '', 'AK, HI'],
  ['VS-EASYCARE-PLUS', 'easycare-plus', 'addon', 'EasyCare+', 'Adds a dedicated team of tech experts.', 'VS-EASYCARE-GROUP', 'monthly',
    '14.99', '0.00', '3', '', '', '', '', '', 'AK, HI'],
  ['VS-EASYCARE-PREMIUM', 'easycare-premium', 'addon', 'EasyCare Premium', 'Adds coverage for your eligible devices.', 'VS-EASYCARE-GROUP', 'monthly',
    '24.99', '9.99', '3', '', '', '', '', '', 'AK, HI, CA, FL'],
].map((values) => Object.fromEntries(PRODUCT_COLUMNS.map((column, i) => [column, values[i]])));

// Built-in copy of /data/mock/store-coverage (street, city, region, postal_code, available, plans).
const COVERAGE_COLUMNS = ['street', 'city', 'region', 'postal_code', 'available', 'plans'];
const FALLBACK_COVERAGE = [
  ['100 Main St', 'Ashford', 'AL', '36312', 'yes', ''],
  ['100 Main St', 'Bigfork', 'MT', '59911', 'yes', ''],
  ['100 Main St', 'Canyon', 'TX', '79015', 'yes', ''],
  ['100 Main St Apt 4B', 'Durango', 'CO', '81301', 'yes', ''],
  ['100 Main St Unit 2', 'Ely', 'NV', '89301', 'no', ''],
  ['1000 Main St', 'Fairfield', 'IA', '52556', 'yes', ''],
  ['115 Oak Ridge Rd', 'Galax', 'VA', '24333', 'yes', ''],
  ['250 Prairie View Ln', 'Hays', 'KS', '67601', 'yes', ''],
  ['2400 County Road 12', 'Ione', 'WA', '99139', 'yes', ''],
  ['31 Pine Hollow Dr', 'Jasper', 'AR', '72641', 'yes', ''],
  ['3500 Mesa Verde Rd', 'Kayenta', 'AZ', '86033', 'yes', 'VS-PLAN-ESSENTIALS, VS-PLAN-UNLEASHED'],
  ['42 Lakeview Ct', 'Lander', 'WY', '82520', 'yes', ''],
  ['450 Ranch Rd', 'Marfa', 'TX', '79843', 'yes', ''],
  ['5 Mill Pond Way', 'Norway', 'ME', '04268', 'no', ''],
  ['560 Cedar Creek Dr', 'Ozark', 'MO', '65721', 'yes', ''],
  ['600 Main St', 'Pagosa Springs', 'CO', '81147', 'yes', ''],
  ['7 Sawmill Rd', 'Quincy', 'CA', '95971', 'yes', ''],
  ['200 Ridgecrest Dr', 'Bethel', 'AK', '99559', 'yes', ''],
  ['720 Birch Ave', 'Red Lodge', 'MT', '59068', 'yes', ''],
  ['8800 Highway 9', 'Salida', 'CO', '81201', 'yes', ''],
  ['90 River Bend Rd', 'Taos', 'NM', '87571', 'yes', ''],
  ['123 Broadway', 'New York', 'NY', '10006', 'no', ''],
  ['1234 Market St', 'Philadelphia', 'PA', '19107', 'no', ''],
  ['12345 Lake City Way NE', 'Seattle', 'WA', '98125', 'no', ''],
].map((values) => Object.fromEntries(COVERAGE_COLUMNS.map((column, i) => [column, values[i]])));

const text = (value) => String(value ?? '').trim();
const list = (value) => text(value).split(',').map((item) => item.trim()).filter(Boolean);
const money = (value) => ({ amount: { value, currency: CURRENCY } });

const sheetCache = new Map();

/**
 * Loads a sheet's rows once; falls back to the built-in rows when it is missing or empty.
 * @param {string} path Sheet JSON path
 * @param {object[]} fallback Built-in rows
 * @returns {Promise<object[]>}
 */
function loadRows(path, fallback) {
  if (!sheetCache.has(path)) {
    sheetCache.set(path, fetch(`${window.hlx?.codeBasePath || ''}${path}`)
      .then((resp) => (resp.ok ? resp.json() : {}))
      .then(({ data } = {}) => (Array.isArray(data) && data.length ? data : fallback))
      .catch(() => fallback));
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
  const products = rowsToProductViews(await loadRows(PRODUCTS_SHEET, FALLBACK_PRODUCTS));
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
  const rows = await loadRows(COVERAGE_SHEET, FALLBACK_COVERAGE);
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
