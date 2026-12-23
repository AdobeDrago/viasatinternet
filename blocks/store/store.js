import { toCamelCase } from '../../scripts/aem.js';
import { replaceLinkWithAddressForm } from '../../scripts/address-lookup.js';
import { fetchPlaceholders } from '../../scripts/placeholders.js';
import { askedForDates, getConfigValue, loadStoreConfig } from '../../scripts/store-config.js';
import {
  attribute, checkCoverage, getBroadbandLabels, getInstallDates, getProducts, placeOrder, splitList,
} from '../../scripts/store-data.js';
import {
  clearCart, getCart, saveCart, startIdleTimer,
} from '../../scripts/store-cart.js';

/*
 * Store: simulated one-page shopping and checkout (issue #51, docs/store.md).
 * Authored cell = introduction; its link becomes the address form (scripts/address-lookup.js).
 * The plans, add-ons, summary, checkout and confirmation are built from scripts/store-data.js,
 * which returns Catalog Service ProductView objects. Nothing is ordered or sent.
 * Every visible text comes from the DA placeholders sheet (/placeholders), keys in TEXT_KEYS.
 */

// addressLine1 holds the whole typed address, or only the street when an address suggestion
// was picked; then the city, state and ZIP come as municipality, region and postalCode
const PLACE_PARAMS = ['municipality', 'region', 'postalCode'];
const ADDRESS_PARAMS = ['addressLine1', 'addressLine2', 'countryCode', ...PLACE_PARAMS];
const usd = (value) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const finalPrice = (product) => product?.price?.final?.amount?.value ?? 0;
const regularPrice = (product) => product?.price?.regular?.amount?.value ?? 0;
const isMonthly = (product) => attribute(product, 'billing') !== 'one_time';
const promoMonths = (product) => parseInt(attribute(product, 'promo_months'), 10) || 0;

/** The placeholders the store needs. A missing one stops the store and is named in the console. */
const TEXT_KEYS = [
  'store-check-availability',
  'store-unavailable-title',
  'store-unavailable-text',
  'store-confirm-heading',
  'store-confirm-recommended',
  'store-confirm-original',
  'store-confirm-edit',
  'store-confirm-continue',
  'store-coverage-found',
  'store-coverage-found-text',
  'store-not-available',
  'store-not-available-text',
  'store-this-address',
  'store-need-zip-text',
  'store-need-street',
  'store-need-street-text',
  'store-plans-heading',
  'store-plan-price-lock',
  'store-price-lock-note',
  'store-label-link',
  'store-labels-heading',
  'store-labels-intro',
  'store-labels-note',
  'store-label-per-month',
  'store-label-monthly-price',
  'store-label-intro',
  'store-label-after',
  'store-label-contract',
  'store-label-terms',
  'store-label-charges',
  'store-label-monthly-fees',
  'store-label-one-time-fees',
  'store-label-speeds',
  'store-label-download',
  'store-label-upload',
  'store-label-latency',
  'store-label-speeds-note',
  'store-label-data',
  'store-label-data-charges',
  'store-label-network',
  'store-label-privacy',
  'store-label-support',
  'store-label-fcc',
  'store-label-fcc-link',
  'store-label-fcc-url',
  'store-addons-heading',
  'store-no-addon',
  'store-included-with-plan',
  'store-per-month',
  'store-promo',
  'store-promo-free',
  'store-promo-first-month',
  'store-promo-months',
  'store-checkout-heading',
  'store-first-name',
  'store-last-name',
  'store-email',
  'store-phone',
  'store-service-address',
  'store-change-address',
  'store-install-date',
  'store-demo-notice',
  'store-place-order',
  'store-summary-heading',
  'store-included',
  'store-free',
  'store-total-flat',
  'store-total-month',
  'store-total-months',
  'store-total-after',
  'store-total-after-one',
  'store-total-due',
  'store-idle-title',
  'store-idle-text',
  'store-idle-button',
  'store-idle-dismiss',
  'store-order-placed',
  'store-order-reference',
  'store-order-plan',
  'store-start-over',
];

/** Needed only with ?dates=1. A missing one keeps the plain date field. */
const DATES_TEXT_KEYS = [
  'store-dates-heading',
  'store-dates-note',
  'store-dates-soonest',
  'store-dates-full',
  'store-dates-more',
  'store-dates-windows',
  'store-dates-none',
  'store-dates-required',
  'store-dates-full-list',
  'store-dates-chosen',
  'store-dates-summary',
];

/** Shown only when the placeholders sheet itself cannot load, so it cannot come from there. */
const NO_TEXT = {
  title: 'Store unavailable',
  text: 'The store is unavailable right now. Please try again later.',
};

let words = null;

/**
 * Loads the placeholders sheet and checks that every key in TEXT_KEYS has text.
 * @returns {Promise<void>} Rejects naming the missing keys
 */
async function loadText() {
  const placeholders = await fetchPlaceholders();
  const missing = TEXT_KEYS.filter((key) => !placeholders[toCamelCase(key)]);
  if (missing.length === TEXT_KEYS.length) throw new Error('store: /placeholders.json did not load or has no store keys');
  if (missing.length) throw new Error(`store: /placeholders.json is missing ${missing.join(', ')}`);
  words = placeholders;
}

/**
 * Text for a placeholder key, with {name} slots filled from values.
 * @param {string} key Placeholder key, as in the sheet's Key column
 * @param {object} [values] Values for the {name} slots
 * @returns {string}
 */
function text(key, values = {}) {
  const raw = words?.[toCamelCase(key)] ?? '';
  return raw.replace(/\{(\w+)\}/g, (slot, name) => (name in values ? values[name] : slot));
}

let idCount = 0;
const nextId = (name) => {
  idCount += 1;
  return `store-${name}-${idCount}`;
};

/**
 * Creates an element.
 * @param {string} tag Tag name
 * @param {object} [props] DOM properties, or attributes for strings (class, for, aria-*, data-*)
 * @param {...(Node|string)} children Child nodes or text
 * @returns {HTMLElement}
 */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (value === undefined || value === null || value === false) return;
    if (key in node && !key.startsWith('aria') && key !== 'class' && typeof value !== 'string') {
      node[key] = value;
    } else {
      node.setAttribute(key === 'class' ? 'class' : key, value === true ? '' : value);
    }
  });
  node.append(...children.flat().filter((child) => child != null && child !== false));
  return node;
}

/** "$39.99/mo." or "$0.00" */
function priceText(value, monthly) {
  return monthly ? text('store-per-month', { price: usd(value) }) : usd(value);
}

/** "for 12 months, then $69.99/mo." or '' */
function promoText(product) {
  const months = promoMonths(product);
  if (!months || finalPrice(product) === regularPrice(product)) return '';
  const term = months === 1 ? text('store-promo-first-month') : text('store-promo-months', { months });
  const price = priceText(regularPrice(product), isMonthly(product));
  return text(finalPrice(product) === 0 ? 'store-promo-free' : 'store-promo', { term, price });
}

function formatAddress(address) {
  if (!address) return '';
  // the address as the visitor typed it, when they kept it instead of the recommended one
  if (address.original) return address.original;
  const street = [address.street, address.unit].filter(Boolean).join(', ');
  return `${street}, ${address.city}, ${address.region} ${address.postalCode}`;
}

/** Address text reduced for comparing what was typed with a found address. */
const addressKey = (value) => String(value || '')
  .toLowerCase()
  .replace(/[.,#]/g, ' ')
  .replace(/\s+/g, ' ')
  .replace(/ usa$/, '')
  .trim();

/**
 * Focuses an element once it can take focus. While the page loads, the block's section stays
 * hidden until all its blocks are done, so wait for the section to be marked loaded.
 */
function focusWhenShown(element) {
  const section = element.closest('.section');
  const shown = () => !section || section.dataset.sectionStatus === 'loaded';
  if (shown()) {
    element.focus({ preventScroll: true });
    return;
  }
  const observer = new MutationObserver(() => {
    if (!shown()) return;
    observer.disconnect();
    if (element.isConnected) element.focus({ preventScroll: true });
  });
  observer.observe(section, { attributes: true, attributeFilter: ['data-section-status'] });
}

/** Earliest installation date: tomorrow, as YYYY-MM-DD in local time. */
function tomorrow() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * The suggested installation dates (?dates=1).
 * @param {{date: string, window: string}} [value] Date chosen earlier in this tab
 * @param {() => void} onChange
 * @returns {Promise<object|null>} The date picker, or null to keep the plain date field
 */
async function loadDatePicker(value, onChange) {
  if (!askedForDates()) return null;
  try {
    const missing = DATES_TEXT_KEYS.filter((key) => !text(key));
    if (missing.length) throw new Error(`store: /placeholders.json is missing ${missing.join(', ')}`);
    const [dates, { default: buildDatePicker }] = await Promise.all([
      getInstallDates(),
      import('../../scripts/date-picker.js'),
    ]);
    return await buildDatePicker({
      dates,
      value,
      onChange,
      labels: {
        heading: text('store-dates-heading'),
        note: text('store-dates-note'),
        soonest: text('store-dates-soonest'),
        full: text('store-dates-full'),
        more: text('store-dates-more'),
        windows: text('store-dates-windows'),
        none: text('store-dates-none'),
        required: text('store-dates-required'),
        fullDates: text('store-dates-full-list'),
        chosen: text('store-dates-chosen'),
      },
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('store: could not load the installation dates', error);
    return null;
  }
}

/** Reads the address passed in the URL by an address lookup and removes it from the URL. */
function takeAddressFromUrl() {
  const url = new URL(window.location.href);
  const read = (name) => (url.searchParams.get(name) || '').trim();
  const [municipality, region, postalCode] = PLACE_PARAMS.map(read);
  const regionZip = [region, postalCode].filter(Boolean).join(' ');
  const addressLine1 = [read('addressLine1'), municipality, regionZip].filter(Boolean).join(', ');
  const addressLine2 = read('addressLine2');
  if (!ADDRESS_PARAMS.some((name) => url.searchParams.has(name))) return null;
  ADDRESS_PARAMS.forEach((param) => url.searchParams.delete(param));
  window.history.replaceState(window.history.state, '', url.href);
  return addressLine1 ? { addressLine1, addressLine2 } : null;
}

/**
 * Reads the plan asked for in the URL (?plan= its URL key or SKU, from a plan button) and removes
 * it from the URL.
 * @returns {string} What was asked for, or ''
 */
function takePlanFromUrl() {
  const url = new URL(window.location.href);
  const asked = (url.searchParams.get('plan') || '').trim();
  if (!url.searchParams.has('plan')) return '';
  url.searchParams.delete('plan');
  window.history.replaceState(window.history.state, '', url.href);
  return asked;
}

/**
 * A selectable card: a visually hidden input named by `name` and described by the rest,
 * inside a label so the whole card is clickable.
 */
function buildCard(className, input, nameNode, parts) {
  const nameId = nextId('name');
  nameNode.id = nameId;
  const described = parts.filter(Boolean);
  described.forEach((part) => {
    part.id = nextId('desc');
  });
  input.setAttribute('aria-labelledby', nameId);
  if (described.length) input.setAttribute('aria-describedby', described.map((part) => part.id).join(' '));
  return el('label', { class: className, for: input.id }, input, nameNode, described);
}

/** A link that opens in a new tab, or null without a URL. */
function newTabLink(href, label) {
  if (!href) return null;
  return el('a', { href, target: '_blank', rel: 'noopener' }, label || href);
}

const RICH_TEXT_TAGS = ['P', 'BR', 'STRONG', 'EM', 'U', 'S', 'SUB', 'SUP', 'UL', 'OL', 'LI', 'A'];
const RICH_TEXT_DROP = ['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'SVG', 'MATH'];

/**
 * Rich text from a broadband label document as nodes: only the structured content rich-text
 * tags are kept, links only with an https, mailto or tel address; other tags are unwrapped, and
 * scripts, styles and embeds are dropped with their content. Plain text stays text.
 * @param {string} value Stored rich text (HTML) or plain text
 * @returns {Node[]}
 */
function richText(value) {
  const template = document.createElement('template');
  template.innerHTML = String(value || '');
  const clean = (node) => [...node.childNodes].flatMap((child) => {
    if (child.nodeType === Node.TEXT_NODE) return [document.createTextNode(child.textContent)];
    if (child.nodeType !== Node.ELEMENT_NODE) return [];
    if (RICH_TEXT_DROP.includes(child.tagName.toUpperCase())) return [];
    if (!RICH_TEXT_TAGS.includes(child.tagName)) return clean(child);
    const href = child.getAttribute('href') || '';
    if (child.tagName === 'A' && !/^(https:|mailto:|tel:)/i.test(href)) return clean(child);
    const copy = child.tagName === 'A'
      ? el('a', { href, target: '_blank', rel: 'noopener' })
      : document.createElement(child.tagName);
    copy.append(...clean(child));
    return [copy];
  });
  return clean(template.content);
}

/**
 * The plan's broadband facts label, laid out like Viasat's: the plan's label document,
 * with the Monthly Service Fee and the price after the promotion from the catalog. Null when the
 * plan has no label in its document.
 * @param {object} plan Plan (ProductView)
 * @param {object} [label] The data of the plan's broadband label document
 */
function buildBroadbandLabel(plan, label, id) {
  if (!label?.labelId) return null;
  const row = (term, value, className = '') => (value
    ? el('div', { class: `store-label-row ${className}`.trim() }, el('dt', {}, term), el('dd', {}, value))
    : null);
  const link = (target) => newTabLink(target?.url, target?.text);
  const fees = (list) => (list || []).filter((fee) => fee?.item)
    .map((fee) => row(fee.item, fee.amount, 'store-label-indent'));
  const section = (className, ...children) => {
    const shown = children.flat().filter(Boolean);
    return shown.length ? el('dl', { class: `store-label-section ${className}` }, shown) : null;
  };
  const heading = (value) => el('div', { class: 'store-label-heading' }, el('dt', {}, value));
  const months = promoMonths(plan);
  const intro = months && finalPrice(plan) !== regularPrice(plan);
  const monthly = (value) => text('store-label-per-month', { price: usd(value) });
  const { speeds = {} } = label;
  const supportParts = [link(label.support), label.supportPhone
    ? el('a', { href: `tel:${label.supportPhone.replace(/[^0-9+]/g, '')}` }, label.supportPhone)
    : null].filter(Boolean);
  return el(
    'article',
    {
      class: 'store-label', id, tabindex: '-1', 'data-sku': plan.sku,
    },
    el(
      'div',
      { class: 'store-label-body' },
      el('h3', { class: 'store-label-title' }, label.planTitle),
      label.headline ? el('p', { class: 'store-label-headline' }, label.headline) : null,
      el('p', { class: 'store-label-disclosure' }, label.disclosure),
      section(
        'store-label-price',
        row(text('store-label-monthly-price'), monthly(finalPrice(plan)), 'store-label-strong'),
        intro ? el('div', { class: 'store-label-note' }, el('dd', {}, text('store-label-intro'))) : null,
        intro ? el('div', { class: 'store-label-note' }, el('dd', {}, text('store-label-after', {
          price: usd(regularPrice(plan)), months,
        }))) : null,
        row(text('store-label-contract'), label.contractTerm, 'store-label-indent'),
        row(text('store-label-terms'), link(label.contractTerms), 'store-label-indent'),
      ),
      section(
        'store-label-charges',
        heading(text('store-label-charges')),
        label.monthlyFees?.length ? el('div', { class: 'store-label-sub' }, el('dt', {}, text('store-label-monthly-fees'))) : null,
        fees(label.monthlyFees),
        label.oneTimeFees?.length ? el('div', { class: 'store-label-sub' }, el('dt', {}, text('store-label-one-time-fees'))) : null,
        fees(label.oneTimeFees),
      ),
      section(
        'store-label-speeds',
        heading(text('store-label-speeds')),
        row(text('store-label-download'), speeds.download, 'store-label-indent'),
        row(text('store-label-upload'), speeds.upload, 'store-label-indent'),
        row(text('store-label-latency'), speeds.latency, 'store-label-indent'),
        el('div', { class: 'store-label-note store-label-indent' }, el('dd', {}, text('store-label-speeds-note'))),
      ),
      section(
        'store-label-data',
        row(text('store-label-data'), label.dataIncluded, 'store-label-strong'),
        label.dataPolicy ? el('div', { class: 'store-label-note' }, el('dd', {}, richText(label.dataPolicy))) : null,
        row(text('store-label-data-charges'), label.additionalDataCharges, 'store-label-indent'),
      ),
      section(
        'store-label-policies',
        row(text('store-label-network'), link(label.networkManagement), 'store-label-strong'),
        row(text('store-label-privacy'), link(label.privacy), 'store-label-strong'),
        row(
          text('store-label-support'),
          supportParts.length ? el('span', { class: 'store-label-support' }, supportParts) : null,
          'store-label-strong',
        ),
      ),
      el(
        'p',
        { class: 'store-label-fcc' },
        `${text('store-label-fcc')} `,
        newTabLink(text('store-label-fcc-url'), text('store-label-fcc-link')),
      ),
      el('p', { class: 'store-label-id' }, label.labelId),
    ),
  );
}

function buildPlanCard(plan, name) {
  const badge = attribute(plan, 'badge');
  const features = splitList(attribute(plan, 'features'));
  const promo = promoText(plan);
  const input = el('input', {
    type: 'radio', id: nextId('plan'), name, value: plan.sku, class: 'store-choice-input',
  });
  const card = buildCard('store-plan', input, el('span', { class: 'store-plan-name' }, plan.name), [
    el('span', { class: 'store-plan-price' }, priceText(finalPrice(plan), true)),
    promo ? el('span', { class: 'store-plan-promo' }, promo) : null,
    features.length
      ? el('span', { class: 'store-plan-features', role: 'list' }, features
        .map((feature) => el('span', { class: 'store-plan-feature', role: 'listitem' }, feature)))
      : null,
    plan.shortDescription ? el('span', { class: 'store-plan-description' }, plan.shortDescription) : null,
    attribute(plan, 'price_lock') === 'yes'
      ? el(
        'span',
        { class: 'store-plan-note' },
        el('span', { class: 'store-icon store-icon-lock', 'aria-hidden': 'true' }),
        text('store-plan-price-lock'),
      )
      : null,
  ]);
  if (badge) card.querySelector('.store-plan-name').before(el('span', { class: 'store-plan-badge' }, badge));
  // highlight tab on the card's top edge, such as "Priority Network" on buy.viasat.com
  const highlight = attribute(plan, 'highlight');
  if (highlight) {
    card.classList.add('store-plan-highlighted');
    card.prepend(el('span', { class: 'store-plan-highlight' }, highlight));
  }
  return card;
}

function buildChoice(type, name, value, label, price, note) {
  const input = el('input', {
    type, id: nextId('choice'), name, value, class: 'store-choice-input',
  });
  return buildCard('store-choice', input, el('span', { class: 'store-choice-name' }, label), [
    price ? el('span', { class: 'store-choice-price' }, price) : null,
    note ? el('span', { class: 'store-choice-note' }, note) : null,
  ]);
}

/**
 * Monthly totals over time: a new stretch starts wherever a promotion ends, and the last one is
 * the price once every promotion has ended.
 * @param {{now: number, later: number, months: number}[]} charges Monthly charges
 * @returns {{from: number, to: number, total: number}[]} to is 0 on the last stretch
 */
function monthlyTimeline(charges) {
  const ends = [...new Set(charges
    .filter((charge) => charge.months && charge.now !== charge.later)
    .map((charge) => charge.months))]
    .sort((a, b) => a - b);
  const totalIn = (month) => charges.reduce(
    (sum, charge) => sum + (month <= charge.months ? charge.now : charge.later),
    0,
  );
  let from = 1;
  const stretches = ends.map((to) => {
    const stretch = { from, to, total: totalIn(from) };
    from = to + 1;
    return stretch;
  });
  stretches.push({ from, to: 0, total: totalIn(from) });
  return stretches;
}

/** "Months 1–3", "Month 1", "After 12 months", or "Monthly" with no promotion. */
function stretchLabel({ from, to }, only) {
  if (only) return text('store-total-flat');
  if (to === from) return text('store-total-month', { month: from });
  if (to) return text('store-total-months', { from, to });
  return from === 2 ? text('store-total-after-one') : text('store-total-after', { months: from - 1 });
}

function addonPrice(product, included) {
  if (included) return text('store-included-with-plan');
  const promo = promoText(product);
  if (promo && finalPrice(product) === 0) return promo;
  return [priceText(finalPrice(product), isMonthly(product)), promo].filter(Boolean).join(' ');
}

/**
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  // authored introduction: one cell, kept as-is; its link becomes the address form
  const intro = el('div', { class: 'store-intro' });
  [...block.children].forEach((row) => {
    [...row.children].forEach((cell) => intro.append(...cell.childNodes));
  });
  block.replaceChildren(intro);

  let textError = null;
  try {
    await loadText();
  } catch (error) {
    textError = error;
  }

  let link = intro.querySelector('a[href]');
  if (!link) {
    link = el('a', { href: window.location.pathname }, text('store-check-availability'));
    intro.append(el('p', {}, link));
  }
  const addressForm = replaceLinkWithAddressForm(link, { unitField: true });
  const addressInput = addressForm.querySelector('input[name="addressLine1"]');
  const unitInput = addressForm.querySelector('input[name="addressLine2"]');

  const coverage = el('div', { class: 'store-coverage', role: 'status', tabindex: '-1' });
  const confirmPanel = el('section', { class: 'store-confirm', hidden: true });
  block.append(coverage, confirmPanel);

  // the store's text or data could not load (a missing or empty sheet, or no catalog):
  // say so, log why
  const showUnavailable = (error) => {
    // eslint-disable-next-line no-console
    console.error('store: could not load', error);
    coverage.replaceChildren(
      el('p', { class: 'store-coverage-title store-coverage-none' }, text('store-unavailable-title') || NO_TEXT.title),
      el('p', {}, text('store-unavailable-text') || NO_TEXT.text),
    );
  };

  await loadStoreConfig();
  let products;
  try {
    if (textError) throw textError;
    products = await getProducts();
  } catch (error) {
    // still move an address out of the URL, kept for this tab so a reload tries again
    const fromUrl = takeAddressFromUrl();
    if (fromUrl) {
      const saved = getCart();
      saveCart(fromUrl.addressLine1 === saved.lookup?.addressLine1
        ? { ...saved, lookup: fromUrl } : { lookup: fromUrl, plan: '', addons: [] });
      addressInput.value = fromUrl.addressLine1;
      if (unitInput) unitInput.value = fromUrl.addressLine2 || '';
    }
    // without the text there is no checkout to reach, so hide the address form too
    if (textError) addressForm.hidden = true;
    showUnavailable(error);
    return;
  }
  const bySku = new Map();
  const groupOf = new Map(); // tier SKU -> SKUs of all tiers in its group
  products.forEach((product) => {
    bySku.set(product.sku, product);
    product.options?.forEach((option) => {
      const tiers = option.values.map((v) => v.product.sku);
      option.values.forEach((v) => {
        bySku.set(v.product.sku, v.product);
        groupOf.set(v.product.sku, tiers);
      });
    });
  });
  const plans = products.filter((p) => attribute(p, 'product_type') === 'plan');
  const fees = products.filter((p) => attribute(p, 'product_type') === 'fee' && attribute(p, 'required') === 'yes');
  const addons = products.filter((p) => attribute(p, 'product_type') === 'addon');
  let onInstallChange;
  const [labels, datePicker] = await Promise.all([
    // a broadband label per plan; a plan without one still sells
    getBroadbandLabels(plans),
    loadDatePicker(getCart().install, () => onInstallChange()),
  ]);

  // order form: plans, add-ons and checkout; the summary sits beside it
  const orderForm = el('form', { class: 'store-order', hidden: true });
  const planName = nextId('plan-group');
  const plansHeading = nextId('heading');
  const planList = el('div', { class: 'store-plan-list' });
  const plansFieldset = el(
    'fieldset',
    { class: 'store-step store-plans' },
    el('legend', { id: plansHeading }, el('h2', {}, text('store-plans-heading'))),
    planList,
  );
  const priceLockNote = el('p', { class: 'store-plans-note', hidden: true }, text('store-price-lock-note'));
  plansFieldset.append(priceLockNote);
  const addonsFieldset = el(
    'fieldset',
    { class: 'store-step store-addons', hidden: true },
    el('legend', {}, el('h2', {}, text('store-addons-heading'))),
  );
  const addonList = el('div', { class: 'store-addon-list' });
  addonsFieldset.append(addonList);

  const field = (label, props) => {
    const id = nextId('field');
    return el(
      'div',
      { class: 'store-field' },
      el('label', { for: id }, label),
      el('input', { id, ...props }),
    );
  };
  const serviceAddress = el('p', { class: 'store-service-address' });
  const changeAddress = el('button', { type: 'button', class: 'store-link-button' }, text('store-change-address'));
  const checkoutFieldset = el(
    'fieldset',
    { class: 'store-step store-checkout', hidden: true },
    el('legend', {}, el('h2', {}, text('store-checkout-heading'))),
    el(
      'div',
      { class: 'store-fields' },
      field(text('store-first-name'), {
        name: 'firstName', autocomplete: 'given-name', required: true, type: 'text',
      }),
      field(text('store-last-name'), {
        name: 'lastName', autocomplete: 'family-name', required: true, type: 'text',
      }),
      field(text('store-email'), {
        name: 'email', autocomplete: 'email', required: true, type: 'email',
      }),
      field(text('store-phone'), {
        name: 'phone', autocomplete: 'tel', required: true, type: 'tel',
      }),
    ),
    el('div', { class: 'store-field store-field-address' }, el('span', { class: 'store-field-label' }, text('store-service-address')), serviceAddress, changeAddress),
    datePicker ? datePicker.element : field(text('store-install-date'), {
      name: 'installDate', type: 'date', required: true, min: tomorrow(),
    }),
    el('p', { class: 'store-demo-notice' }, text('store-demo-notice')),
    el('button', { type: 'submit', class: 'button primary' }, text('store-place-order')),
  );
  orderForm.append(plansFieldset, addonsFieldset, checkoutFieldset);

  const summaryLines = el('ul', { class: 'store-summary-lines' });
  const summaryTotals = el('dl', { class: 'store-summary-totals' });
  const summary = el(
    'aside',
    { class: 'store-summary', 'aria-label': text('store-summary-heading'), hidden: true },
    el('h2', {}, text('store-summary-heading')),
    summaryLines,
    summaryTotals,
  );
  const layout = el('div', { class: 'store-layout' }, orderForm, summary);

  // broadband labels of the offered plans, side by side under the store (as on buy.viasat.com)
  const labelsHeading = nextId('heading');
  const labelList = el('div', { class: 'store-label-list' });
  const labelsSection = el(
    'section',
    { class: 'store-labels', 'aria-labelledby': labelsHeading, hidden: true },
    el('h2', { id: labelsHeading }, text('store-labels-heading')),
    el('p', {}, text('store-labels-intro')),
    labelList,
    el('p', { class: 'store-labels-note' }, text('store-labels-note')),
  );

  const confirmation = el('section', { class: 'store-confirmation', tabindex: '-1', hidden: true });

  const idleTitle = nextId('heading');
  const idleCta = el('button', { type: 'button', class: 'button primary' }, text('store-idle-button'));
  const idleClose = el('button', { type: 'button', class: 'store-idle-close', 'aria-label': text('store-idle-dismiss') });
  const idle = el(
    'div',
    {
      class: 'store-idle', role: 'region', 'aria-labelledby': idleTitle, hidden: true,
    },
    el('p', { class: 'store-idle-title', id: idleTitle }, text('store-idle-title')),
    el('p', {}, text('store-idle-text')),
    idleCta,
    idleClose,
  );
  block.append(layout, labelsSection, confirmation, idle);

  // state
  let cart = getCart();
  // a plan asked for by a plan button: chosen once an address offers it, kept for this tab
  const askedPlan = takePlanFromUrl().toLowerCase();
  const asked = products.find((product) => product.sku.toLowerCase() === askedPlan
    || product.urlKey.toLowerCase() === askedPlan);
  if (asked) {
    cart.wanted = asked.sku;
    saveCart(cart);
  }
  let result = null; // coverage result
  let stopIdle = null;
  let idleShown = false;

  const sellable = (product) => !splitList(attribute(product, 'excluded_regions'))
    .map((r) => r.toUpperCase()).includes(result?.address?.region);
  // what the plan includes, minus anything not sold in the address's state
  const includedSkus = () => splitList(attribute(bySku.get(cart.plan), 'includes'))
    .filter((sku) => bySku.has(sku) && sellable(bySku.get(sku)));

  const selectedItems = () => {
    const plan = bySku.get(cart.plan);
    if (!plan) return [];
    const included = includedSkus();
    const items = [{ product: plan }];
    fees.forEach((product) => items.push({ product }));
    // an included tier is replaced when the visitor picks another tier of the same group
    const upgraded = (sku) => (groupOf.get(sku) || []).some((tier) => cart.addons.includes(tier));
    included
      .filter((sku) => bySku.has(sku) && !upgraded(sku))
      .forEach((sku) => items.push({ product: bySku.get(sku), included: true }));
    cart.addons
      .filter((sku) => bySku.has(sku) && !included.includes(sku))
      .forEach((sku) => items.push({ product: bySku.get(sku) }));
    return items;
  };

  const renderSummary = () => {
    const items = selectedItems();
    summary.hidden = !items.length;
    if (!items.length) return;
    const charges = [];
    let oneTime = 0;
    summaryLines.replaceChildren(...items.map(({ product, included }) => {
      const monthly = isMonthly(product);
      const now = included ? 0 : finalPrice(product);
      const later = included ? 0 : regularPrice(product);
      if (monthly) {
        // a promotional price without a length lasts as long as the product
        const months = promoMonths(product);
        charges.push({ now, later: months ? later : now, months });
      } else {
        oneTime += now;
      }
      let price = priceText(now, monthly);
      if (included) price = text('store-included');
      else if (!monthly && now === 0) price = text('store-free');
      return el(
        'li',
        {},
        el('span', { class: 'store-summary-name' }, product.name),
        el('span', { class: 'store-summary-price' }, price),
      );
    }));
    const install = datePicker?.getValue();
    if (install) {
      summaryLines.append(el(
        'li',
        { class: 'store-summary-install' },
        el('span', { class: 'store-summary-name' }, text('store-dates-summary')),
        el('span', { class: 'store-summary-price' }, install.label),
      ));
    }
    const stretches = monthlyTimeline(charges);
    summaryTotals.replaceChildren(
      ...stretches.map((stretch) => el(
        'div',
        {},
        el('dt', {}, stretchLabel(stretch, stretches.length === 1)),
        el('dd', {}, priceText(stretch.total, true)),
      )),
      el('div', {}, el('dt', {}, text('store-total-due')), el('dd', {}, usd(oneTime))),
    );
  };

  onInstallChange = () => {
    const { date, window: time } = datePicker.getValue();
    cart.install = { date, window: time };
    saveCart(cart);
    renderSummary();
  };

  const renderAddons = () => {
    const included = includedSkus();
    const nodes = addons.filter(sellable).map((product) => {
      if (product.options?.length) {
        const name = nextId('addon-group');
        const values = product.options[0].values.map((v) => v.product).filter(sellable);
        if (!values.length) return null;
        const includedTier = values.find((v) => included.includes(v.sku));
        const choices = values.map((tier) => {
          const choice = buildChoice('radio', name, tier.sku, tier.name, addonPrice(tier, tier === includedTier), tier.shortDescription);
          choice.querySelector('input').checked = cart.addons.includes(tier.sku)
            || (tier === includedTier && !values.some((v) => cart.addons.includes(v.sku)));
          return choice;
        });
        if (!includedTier) {
          const none = buildChoice('radio', name, '', text('store-no-addon', { name: product.name }));
          none.querySelector('input').checked = !values.some((v) => cart.addons.includes(v.sku));
          choices.unshift(none);
        }
        return el(
          'fieldset',
          { class: 'store-addon-group' },
          el('legend', {}, product.name),
          product.shortDescription ? el('p', { class: 'store-choice-note' }, product.shortDescription) : null,
          choices,
        );
      }
      const choice = buildChoice('checkbox', 'addon', product.sku, product.name, addonPrice(product, included.includes(product.sku)), product.shortDescription);
      const input = choice.querySelector('input');
      input.checked = cart.addons.includes(product.sku) || included.includes(product.sku);
      input.disabled = included.includes(product.sku);
      return choice;
    }).filter(Boolean);
    addonList.replaceChildren(...nodes);
  };

  const readSelection = () => {
    const included = includedSkus();
    cart.addons = [...addonList.querySelectorAll('input:checked')]
      .map((input) => input.value)
      .filter((sku) => sku && !included.includes(sku));
  };

  // the notice does not take focus, so Escape closes it from anywhere on the page
  let hideIdle;
  const onIdleKey = (e) => {
    if (e.key === 'Escape') hideIdle();
  };

  const showIdle = () => {
    if (idleShown || !cart.plan || !confirmation.hidden) return;
    idleShown = true;
    idle.hidden = false;
    document.addEventListener('keydown', onIdleKey);
    requestAnimationFrame(() => idle.classList.add('store-idle-open'));
  };

  hideIdle = () => {
    document.removeEventListener('keydown', onIdleKey);
    idle.classList.remove('store-idle-open');
    idle.hidden = true;
  };

  const watchIdle = () => {
    if (stopIdle || idleShown) return;
    const seconds = Number(getConfigValue('store-abandon-delay-seconds')) || 45;
    stopIdle = startIdleTimer(seconds * 1000, () => {
      stopIdle = null;
      showIdle();
    });
  };

  const choosePlan = (sku) => {
    cart.plan = sku;
    planList.querySelectorAll('input').forEach((input) => {
      input.checked = input.value === sku;
    });
    addonsFieldset.hidden = false;
    checkoutFieldset.hidden = false;
    renderAddons();
    readSelection();
    renderSummary();
    saveCart(cart);
    watchIdle();
  };

  const renderCoverage = () => {
    coverage.replaceChildren();
    orderForm.hidden = true;
    summary.hidden = true;
    labelsSection.hidden = true;
    if (!result) return;
    const { status, address } = result;
    if (status === 'available') {
      coverage.append(
        el('p', { class: 'store-coverage-title store-coverage-found' }, text('store-coverage-found')),
        el('p', {}, text('store-coverage-found-text', { address: formatAddress(address) })),
      );
      // an address's plan list wins; without one, every plan not marked address_only
      const offered = plans.filter((plan) => (result.plans.length
        ? result.plans.includes(plan.sku)
        : attribute(plan, 'address_only') !== 'yes'));
      const planLabels = offered
        .map((plan) => buildBroadbandLabel(plan, labels.get(plan.sku), nextId('label')))
        .filter(Boolean);
      planList.replaceChildren(...offered.map((plan) => {
        const label = planLabels.find((node) => node.dataset.sku === plan.sku);
        return el(
          'div',
          { class: 'store-plan-item' },
          buildPlanCard(plan, planName),
          label ? el('a', { class: 'store-label-link', href: `#${label.id}` }, text('store-label-link')) : null,
        );
      }));
      labelList.replaceChildren(...planLabels);
      labelsSection.hidden = !planLabels.length;
      priceLockNote.hidden = !offered.some((plan) => attribute(plan, 'price_lock') === 'yes');
      serviceAddress.textContent = formatAddress(address);
      orderForm.hidden = false;
      const wanted = offered.find((plan) => plan.sku === cart.wanted);
      if (wanted) {
        delete cart.wanted;
        if (cart.plan !== wanted.sku) cart.addons = [];
        choosePlan(wanted.sku);
      } else if (offered.some((plan) => plan.sku === cart.plan)) {
        choosePlan(cart.plan);
      } else {
        cart.plan = '';
        cart.addons = [];
        addonsFieldset.hidden = true;
        checkoutFieldset.hidden = true;
      }
      return;
    }
    if (status === 'need-street') {
      // ZIP first: the city and state are filled in, the street goes in front of them
      const { city, region, postalCode } = result.place;
      const place = `${city}, ${region} ${postalCode}`;
      addressInput.value = place;
      coverage.append(
        el('p', { class: 'store-coverage-title' }, text('store-need-street')),
        el('p', {}, text('store-need-street-text', { place })),
      );
      focusWhenShown(addressInput);
      addressInput.setSelectionRange(0, 0);
      return;
    }
    const where = address ? formatAddress(address) : result.typed || text('store-this-address');
    const message = status === 'need-zip'
      ? text('store-need-zip-text')
      : text('store-not-available-text', { address: where });
    coverage.append(
      el('p', { class: 'store-coverage-title store-coverage-none' }, text('store-not-available')),
      el('p', {}, message),
    );
  };

  // "Please confirm your address": the found (recommended) address or what was typed (original)
  const confirmAddress = (lookup) => {
    const found = result;
    const typed = [lookup.addressLine1, lookup.addressLine2].filter(Boolean).join(', ');
    const recommended = formatAddress(found.address);
    const same = addressKey(typed) === addressKey(recommended);

    result = null;
    renderCoverage();

    const titleId = nextId('confirm-title');
    const title = el('h3', { class: 'store-confirm-title', id: titleId, tabindex: '-1' }, text('store-confirm-heading'));
    const optionsName = nextId('confirm');
    const options = same
      ? el('p', { class: 'store-confirm-address' }, recommended)
      : el(
        'fieldset',
        { class: 'store-confirm-options', 'aria-labelledby': titleId },
        buildChoice('radio', optionsName, 'recommended', text('store-confirm-recommended'), recommended),
        buildChoice('radio', optionsName, 'original', text('store-confirm-original'), typed),
      );
    if (!same) options.querySelector('input[value="recommended"]').checked = true;

    const showResult = () => {
      confirmPanel.hidden = true;
      confirmPanel.replaceChildren();
      renderCoverage();
      coverage.focus({ preventScroll: true });
    };
    const edit = el('button', { type: 'button', class: 'button secondary' }, text('store-confirm-edit'));
    const next = el('button', { type: 'button', class: 'button primary' }, text('store-confirm-continue'));
    edit.addEventListener('click', () => {
      confirmPanel.hidden = true;
      confirmPanel.replaceChildren();
      addressInput.focus();
      addressInput.select();
    });
    next.addEventListener('click', () => {
      const choice = same ? 'recommended' : options.querySelector('input:checked')?.value;
      if (choice === 'original') {
        // keeping the typed wording does not change the location, so its plans stay
        result = { ...found, address: { ...found.address, original: typed } };
        cart.original = typed;
        cart.confirmed = true;
        saveCart(cart);
      } else {
        // the accepted address replaces what was typed, in the field and in the saved lookup
        const {
          street, city, region, postalCode,
        } = found.address;
        const line1 = `${street}, ${city}, ${region} ${postalCode}`;
        addressInput.value = line1;
        result = found;
        cart.lookup = { ...lookup, addressLine1: line1 };
        cart.original = '';
        cart.confirmed = true;
        saveCart(cart);
      }
      showResult();
    });

    confirmPanel.replaceChildren(
      title,
      options,
      el('div', { class: 'store-confirm-actions' }, edit, next),
    );
    confirmPanel.hidden = false;
    focusWhenShown(title);
  };

  const lookUp = async (lookup) => {
    try {
      result = await checkCoverage(lookup);
    } catch (error) {
      result = null;
      renderCoverage();
      showUnavailable(error);
      return;
    }
    const sameAddress = cart.lookup?.addressLine1 === lookup.addressLine1;
    cart = sameAddress ? { ...cart, lookup } : {
      lookup, plan: '', addons: [], wanted: cart.wanted,
    };
    if (!sameAddress) datePicker?.clear();
    if (result.status !== 'available') {
      cart.plan = '';
      cart.addons = [];
    }
    saveCart(cart);
    if (result.address && !cart.confirmed) {
      confirmAddress(lookup);
      return;
    }
    if (result.address && cart.original) {
      result = { ...result, address: { ...result.address, original: cart.original } };
    }
    renderCoverage();
  };

  // events
  planList.addEventListener('change', (e) => {
    if (e.target.name === planName) {
      cart.addons = [];
      choosePlan(e.target.value);
    }
  });

  addonList.addEventListener('change', () => {
    readSelection();
    renderSummary();
    saveCart(cart);
  });

  changeAddress.addEventListener('click', () => {
    addressInput.focus();
    addressForm.scrollIntoView({ block: 'center' });
  });

  orderForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!cart.plan || !orderForm.reportValidity()) return;
    const install = datePicker?.getValue();
    if (datePicker && !install) {
      datePicker.focus();
      return;
    }
    const plan = bySku.get(cart.plan);
    const items = selectedItems();
    const { orderNumber } = await placeOrder(cart);
    if (stopIdle) stopIdle();
    hideIdle();
    clearCart();
    cart = { lookup: null, plan: '', addons: [] };
    orderForm.reset();
    layout.hidden = true;
    labelsSection.hidden = true;
    coverage.hidden = true;
    addressForm.hidden = true;
    confirmation.replaceChildren(
      el('h2', {}, text('store-order-placed')),
      el('p', { class: 'store-demo-notice' }, text('store-demo-notice')),
      el('p', {}, `${text('store-order-reference')} `, el('strong', {}, orderNumber)),
      el('p', {}, text('store-order-plan', { plan: plan.name, address: formatAddress(result.address) })),
      ...(install ? [el('p', {}, `${text('store-dates-summary')}: `, el('strong', {}, install.label))] : []),
      el('ul', { class: 'store-confirmation-items' }, items.slice(1).map(({ product }) => el('li', {}, product.name))),
      el('p', {}, el('a', { href: window.location.pathname, class: 'button secondary' }, text('store-start-over'))),
    );
    confirmation.hidden = false;
    confirmation.scrollIntoView({ block: 'start' });
    confirmation.focus({ preventScroll: true });
  });

  idleCta.addEventListener('click', () => {
    hideIdle();
    checkoutFieldset.scrollIntoView({ block: 'start' });
    const first = [...checkoutFieldset.querySelectorAll('input')].find((input) => !input.value || input.validity.customError);
    (first || checkoutFieldset.querySelector('button[type="submit"]')).focus({ preventScroll: true });
  });

  idleClose.addEventListener('click', hideIdle);

  // checking an empty address: the shared form asks for one; the old result and cart go
  addressForm.addEventListener('submit', () => {
    if (addressInput.value.trim()) return;
    result = null;
    confirmPanel.hidden = true;
    confirmPanel.replaceChildren();
    renderCoverage();
    cart = {
      lookup: null, plan: '', addons: [], wanted: cart.wanted,
    };
    datePicker?.clear();
    saveCart(cart);
  });

  // start: an address in the URL wins, else the address saved for this tab
  const fromUrl = takeAddressFromUrl();
  const lookup = fromUrl || cart.lookup;
  if (lookup?.addressLine1) {
    addressInput.value = lookup.addressLine1;
    if (unitInput) unitInput.value = lookup.addressLine2 || '';
    await lookUp(lookup);
  }
}
