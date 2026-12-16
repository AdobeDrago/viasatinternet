/*
 * Shared address lookup form.
 * Used by the address-lookup block and the hero-lookup block.
 *
 * The authored link is the contract: its href is the destination, its text the submit label.
 *
 * Address suggestions (WAI-ARIA combobox with a listbox popup): from 3 typed characters (a space
 * counts, so "90 " searches) the
 * address field lists up to 5 matches from scripts/address-suggestions.js (mock data now, a
 * real address service later). Mouse, touch and keyboard (arrows, Enter, Escape) can pick one.
 *
 * On submit the address is passed through as query parameters:
 *   addressLine1 = address field (or the picked suggestion's street),
 *   municipality, region, postalCode = the picked suggestion's parts (only when one was picked),
 *   addressLine2 = unit field (when present and filled),
 *   countryCode=US is added for buy.viasat.com unless the destination already has one.
 * Cross-host destinations open in a new tab unless a target is set explicitly.
 * Simulated store (docs/store.md): the site config's store-entry can send buy.viasat.com
 * lookups to /store instead (resolveDestination).
 */

import { loadCSS } from './aem.js';
import getSuggestions from './address-suggestions.js';

const BUY_VIASAT_HOST = 'buy.viasat.com';
const REQUIRED_MESSAGE = 'Enter your address';
const NO_RESULTS_MESSAGE = 'No results found';
const MIN_QUERY_LENGTH = 3;
const SUGGEST_DELAY = 150;

let formCount = 0;

// simulated store (docs/store.md)
let storeEntryPromise;

/**
 * Sends lookups for Viasat's external buy flow to the simulated store when the site config's
 * store-entry allows it (scripts/store-entry.js, loaded on demand). Any other destination is
 * left alone.
 * @param {string} destination Authored destination
 * @returns {Promise<string>}
 */
export async function resolveDestination(destination) {
  storeEntryPromise = storeEntryPromise || import('./store-entry.js');
  try {
    const { storeDestination } = await storeEntryPromise;
    return await storeDestination(destination);
  } catch {
    return destination;
  }
}

/**
 * Builds the lookup URL from the destination and the entered address.
 * @param {string} destination Absolute or relative destination URL
 * @param {string} addressLine1 Street address
 * @param {string} [addressLine2] Unit / apartment
 * @param {object} [place] Parts of a picked suggestion
 * @param {string} [place.municipality] City
 * @param {string} [place.region] State
 * @param {string} [place.postalCode] ZIP code
 * @returns {URL}
 */
export function buildLookupUrl(destination, addressLine1, addressLine2 = '', place = {}) {
  const url = new URL(destination, window.location.href);
  if (url.hostname === BUY_VIASAT_HOST && !url.searchParams.has('countryCode')) {
    url.searchParams.set('countryCode', 'US');
  }
  url.searchParams.set('addressLine1', addressLine1);
  if (addressLine2) url.searchParams.set('addressLine2', addressLine2);
  ['municipality', 'region', 'postalCode'].forEach((key) => {
    if (place[key]) url.searchParams.set(key, place[key]);
  });
  return url;
}

/**
 * Resolves the window target for a destination.
 * @param {URL} url The lookup URL
 * @param {string} [target] Explicit target (`_self`, `_blank`), wins when set
 * @returns {string}
 */
export function resolveTarget(url, target) {
  if (target) return target;
  return url.host !== window.location.host ? '_blank' : '_self';
}

function createField(id, name, labelText, autocomplete) {
  const wrapper = document.createElement('div');
  wrapper.className = 'address-lookup-field';
  const label = document.createElement('label');
  label.htmlFor = id;
  label.className = 'address-lookup-label';
  label.textContent = labelText;
  const input = document.createElement('input');
  input.type = 'text';
  input.id = id;
  input.name = name;
  input.placeholder = labelText;
  input.autocomplete = autocomplete;
  wrapper.append(label, input);
  return { wrapper, input };
}

/** A suggestion as shown in the list and the field: its text without the trailing country. */
const suggestionLabel = (suggestion) => suggestion.text.replace(/,\s*USA$/i, '');

/**
 * Adds address suggestions to the address field (WAI-ARIA combobox with listbox popup).
 * @param {HTMLInputElement} input The address field
 * @param {string} idPrefix Unique id prefix of the form
 * @returns {{ picked: () => object|null, close: () => void }} The picked suggestion, while the
 *   field still holds its text, and a way to close the list
 */
function addSuggestions(input, idPrefix) {
  const listId = `${idPrefix}-suggestions`;
  const list = document.createElement('ul');
  list.className = 'address-lookup-suggestions';
  list.id = listId;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Address suggestions');
  list.hidden = true;

  // screen reader announcements ("5 suggestions available", "No results found")
  const status = document.createElement('p');
  status.className = 'address-lookup-status';
  status.setAttribute('role', 'status');

  input.parentElement.append(list, status);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', listId);
  // the browser's own address autofill list would cover the suggestions
  input.autocomplete = 'off';

  let items = [];
  let active = -1;
  let picked = null;
  let timer;
  let request = 0;

  const announce = (text) => { status.textContent = text; };

  // Picks the list's side once, when it opens, and keeps it until it closes (so it doesn't
  // jump while typing): below the field if it fits there, else on the side with more room.
  // Room above starts under the fixed header (menu, address bar, offer strip) so the list never
  // slides under it; the list's max-height is capped to the room on its side.
  const GAP = 8;
  const headerBottom = () => {
    const header = document.querySelector('header');
    if (!header || header.contains(input)) return 0;
    return [header, ...header.querySelectorAll('nav, .nav-sticky-bar')]
      .filter((el) => getComputedStyle(el).visibility !== 'hidden')
      .reduce((bottom, el) => Math.max(bottom, el.getBoundingClientRect().bottom), 0);
  };
  const place = () => {
    list.classList.remove('address-lookup-suggestions-above');
    list.style.maxHeight = '';
    const field = input.getBoundingClientRect();
    const below = window.innerHeight - field.bottom - GAP;
    const above = field.top - Math.max(headerBottom(), 0) - GAP;
    const up = list.offsetHeight > below && above > below;
    list.classList.toggle('address-lookup-suggestions-above', up);
    list.style.maxHeight = `${Math.max(Math.floor(up ? above : below), 120)}px`;
  };

  const setActive = (index) => {
    active = index;
    [...list.querySelectorAll('[role="option"]')].forEach((option, i) => {
      option.setAttribute('aria-selected', String(i === index));
    });
    if (index >= 0) {
      const option = list.children[index];
      input.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  };

  const close = () => {
    clearTimeout(timer);
    request += 1;
    items = [];
    active = -1;
    list.hidden = true;
    list.replaceChildren();
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };

  const pick = (index) => {
    const suggestion = items[index];
    if (!suggestion) return;
    picked = suggestion;
    input.value = suggestionLabel(suggestion);
    close();
    announce('');
  };

  const render = (suggestions) => {
    items = suggestions;
    active = -1;
    input.removeAttribute('aria-activedescendant');
    if (suggestions.length) {
      list.replaceChildren(...suggestions.map((suggestion, i) => {
        const option = document.createElement('li');
        option.id = `${listId}-${i}`;
        option.className = 'address-lookup-option';
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        option.textContent = suggestionLabel(suggestion);
        // keep focus in the field while picking with the mouse
        option.addEventListener('mousedown', (e) => e.preventDefault());
        option.addEventListener('click', () => pick(i));
        option.addEventListener('mousemove', () => { if (active !== i) setActive(i); });
        return option;
      }));
      const count = suggestions.length;
      announce(`${count} ${count === 1 ? 'suggestion' : 'suggestions'} available. Use the up and down arrows to review.`);
    } else {
      const empty = document.createElement('li');
      empty.className = 'address-lookup-no-results';
      empty.setAttribute('role', 'option');
      empty.setAttribute('aria-disabled', 'true');
      empty.setAttribute('aria-selected', 'false');
      empty.textContent = NO_RESULTS_MESSAGE;
      empty.addEventListener('mousedown', (e) => e.preventDefault());
      list.replaceChildren(empty);
      announce(NO_RESULTS_MESSAGE);
    }
    const opening = list.hidden;
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (opening) place();
  };

  input.addEventListener('input', () => {
    picked = null;
    // count a typed space, so "90 " (two characters and a space) already searches
    const query = input.value.trimStart();
    if (query.length < MIN_QUERY_LENGTH) {
      close();
      announce('');
      return;
    }
    clearTimeout(timer);
    request += 1;
    const current = request;
    timer = setTimeout(async () => {
      let suggestions = [];
      try {
        suggestions = await getSuggestions(query);
      } catch {
        suggestions = [];
      }
      // a newer keystroke, a pick or leaving the field makes this answer outdated
      if (current !== request || document.activeElement !== input) return;
      render(suggestions);
    }, SUGGEST_DELAY);
  });

  input.addEventListener('keydown', (e) => {
    const open = !list.hidden && items.length > 0;
    switch (e.key) {
      case 'ArrowDown':
        if (open) {
          e.preventDefault();
          setActive((active + 1) % items.length);
        }
        break;
      case 'ArrowUp':
        if (open) {
          e.preventDefault();
          setActive(active <= 0 ? items.length - 1 : active - 1);
        }
        break;
      case 'Enter':
        // Enter picks the highlighted address; with none highlighted the form submits
        if (open && active >= 0) {
          e.preventDefault();
          pick(active);
        } else {
          close();
        }
        break;
      case 'Escape':
        if (!list.hidden) {
          e.preventDefault();
          close();
          announce('');
        } else if (input.value) {
          e.preventDefault();
          input.value = '';
          picked = null;
        }
        break;
      default:
    }
  });

  input.addEventListener('blur', () => close());

  return {
    picked: () => (picked && input.value === suggestionLabel(picked) ? picked : null),
    close,
  };
}

/**
 * Builds an address lookup form from an authored link.
 * @param {HTMLAnchorElement} link Link whose href is the destination and text the submit label
 * @param {object} [options]
 * @param {string} [options.target] Explicit window target; defaults to the link's target attribute
 * @param {boolean} [options.unitField] Adds the optional unit (addressLine2) field
 * @param {string} [options.placeholder] Address field label/placeholder
 * @param {string} [options.unitPlaceholder] Unit field label/placeholder
 * @returns {HTMLFormElement}
 */
export function buildAddressForm(link, options = {}) {
  loadCSS(`${window.hlx.codeBasePath}/styles/address-lookup.css`);
  formCount += 1;
  const idPrefix = `address-lookup-${formCount}`;
  let destination = link.href;
  const target = options.target || link.getAttribute('target') || '';

  const form = document.createElement('form');
  form.className = 'address-lookup-form';
  form.noValidate = true;
  form.dataset.destination = destination;

  // Simulated store: store-entry may send buy.viasat.com lookups to /store. Resolved on first
  // focus, so the submit handler below reads the final destination; a submit that comes first
  // waits for it and is sent again.
  let routed = null;
  let settled = false;
  const route = () => {
    routed = routed || resolveDestination(link.href).then((resolved) => {
      destination = resolved;
      form.dataset.destination = resolved;
      settled = true;
    });
    return routed;
  };
  form.addEventListener('focusin', route, { once: true });
  form.addEventListener('submit', (e) => {
    if (settled) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    route().then(() => form.requestSubmit(e.submitter));
  });
  if (target) form.dataset.target = target;

  const fields = document.createElement('div');
  fields.className = 'address-lookup-fields';

  const address = createField(`${idPrefix}-address`, 'addressLine1', options.placeholder || 'Enter your address', 'address-line1');
  address.input.required = true;
  fields.append(address.wrapper);
  const suggestions = addSuggestions(address.input, idPrefix);

  let unit;
  if (options.unitField) {
    unit = createField(`${idPrefix}-unit`, 'addressLine2', options.unitPlaceholder || 'Apt / Unit (optional)', 'address-line2');
    unit.wrapper.classList.add('address-lookup-field-unit');
    fields.append(unit.wrapper);
  }

  const message = document.createElement('p');
  message.className = 'address-lookup-message';
  message.id = `${idPrefix}-message`;
  message.setAttribute('aria-live', 'polite');
  message.hidden = true;
  address.input.setAttribute('aria-describedby', message.id);

  const action = document.createElement('div');
  action.className = 'address-lookup-action';
  const button = document.createElement('button');
  button.type = 'submit';
  button.className = 'button primary';
  button.textContent = link.textContent.trim() || 'Check availability';
  action.append(button);

  form.append(fields, action, message);

  const showError = (show) => {
    message.hidden = !show;
    message.textContent = show ? REQUIRED_MESSAGE : '';
    form.classList.toggle('address-lookup-invalid', show);
    if (show) address.input.setAttribute('aria-invalid', 'true');
    else address.input.removeAttribute('aria-invalid');
  };

  address.input.addEventListener('input', () => {
    if (address.input.value.trim()) showError(false);
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const addressLine1 = address.input.value.trim();
    if (!addressLine1) {
      showError(true);
      address.input.focus();
      return;
    }
    showError(false);
    suggestions.close();
    const place = suggestions.picked();
    const url = place
      ? buildLookupUrl(destination, place.address_lines[0], unit ? unit.input.value.trim() : '', {
        municipality: place.municipality,
        region: place.region,
        postalCode: place.postal_code,
      })
      : buildLookupUrl(destination, addressLine1, unit ? unit.input.value.trim() : '');
    if (resolveTarget(url, target) === '_blank') {
      window.open(url.href, '_blank', 'noopener');
    } else {
      window.location.assign(url.href);
    }
  });

  return form;
}

/**
 * Replaces a link (or the paragraph that only holds it) with an address lookup form.
 * @param {HTMLAnchorElement} link The authored link
 * @param {object} [options] See buildAddressForm
 * @returns {HTMLFormElement}
 */
export function replaceLinkWithAddressForm(link, options = {}) {
  const form = buildAddressForm(link, options);
  const holder = link.closest('p');
  if (holder && holder.textContent.trim() === link.textContent.trim()) holder.replaceWith(form);
  else link.replaceWith(form);
  return form;
}
