/*
 * Address suggestions (mock).
 * The single data source for the address lookup suggestions (scripts/address-lookup.js).
 * A real address service later replaces this file only: keep getSuggestions() and the
 * suggestion shape, which match the live suggestion service:
 *   { text, address_lines: [street], municipality, region, postal_code, country }
 *
 * Mock data: the DA sheet /data/address-suggestions, so authors can add test addresses.
 * Its columns use the live service's field names: text, address_lines, municipality, region,
 * postal_code, country. A sheet cell can't hold a list, so address_lines holds the street and
 * becomes ["street"]; an empty text or country is filled in. When the sheet is missing or
 * fails to load, the built-in FALLBACK list below is used.
 * Test query with no matches: "zzzz".
 */

const SHEET_PATH = '/data/address-suggestions.json';
const MAX_RESULTS = 5;

// sample addresses, used when the DA sheet is not available
// (street, municipality, region, postal code)
const FALLBACK = [
  ['100 Main St', 'Ashford', 'AL', '36312'],
  ['100 Main St', 'Bigfork', 'MT', '59911'],
  ['100 Main St', 'Canyon', 'TX', '79015'],
  ['100 Main St Apt 4B', 'Durango', 'CO', '81301'],
  ['100 Main St Unit 2', 'Ely', 'NV', '89301'],
  ['1000 Main St', 'Fairfield', 'IA', '52556'],
  ['115 Oak Ridge Rd', 'Galax', 'VA', '24333'],
  ['250 Prairie View Ln', 'Hays', 'KS', '67601'],
  ['2400 County Road 12', 'Ione', 'WA', '99139'],
  ['31 Pine Hollow Dr', 'Jasper', 'AR', '72641'],
  ['3500 Mesa Verde Rd', 'Kayenta', 'AZ', '86033'],
  ['42 Lakeview Ct', 'Lander', 'WY', '82520'],
  ['450 Ranch Rd', 'Marfa', 'TX', '79843'],
  ['5 Mill Pond Way', 'Norway', 'ME', '04268'],
  ['560 Cedar Creek Dr', 'Ozark', 'MO', '65721'],
  ['600 Main St', 'Pagosa Springs', 'CO', '81147'],
  ['7 Sawmill Rd', 'Quincy', 'CA', '95971'],
  ['720 Birch Ave', 'Red Lodge', 'MT', '59068'],
  ['8800 Highway 9', 'Salida', 'CO', '81201'],
  ['90 River Bend Rd', 'Taos', 'NM', '87571'],
  ['123 Broadway', 'New York', 'NY', '10006'],
  ['1234 Market St', 'Philadelphia', 'PA', '19107'],
  ['12345 Lake City Way NE', 'Seattle', 'WA', '98125'],
];

const toSuggestion = (street, municipality, region, postalCode, country = 'USA', text = '') => ({
  text: text || `${street}, ${municipality}, ${region}, ${postalCode}, ${country}`,
  address_lines: [street],
  municipality,
  region,
  postal_code: postalCode,
  country,
});

let addressesPromise;

async function loadSheet() {
  const resp = await fetch(`${window.hlx?.codeBasePath || ''}${SHEET_PATH}`);
  if (!resp.ok) throw new Error(`address suggestions: HTTP ${resp.status}`);
  const { data } = await resp.json();
  const value = (v) => String(v ?? '').trim();
  const suggestions = (data || [])
    .filter((row) => value(row.address_lines) && value(row.municipality) && value(row.region))
    .map((row) => toSuggestion(
      value(row.address_lines),
      value(row.municipality),
      value(row.region),
      // a sheet may store ZIP 04268 as the number 4268: restore the leading zeros
      value(row.postal_code).replace(/^\d{1,4}$/, (zip) => zip.padStart(5, '0')),
      value(row.country) || 'USA',
      value(row.text),
    ));
  if (!suggestions.length) throw new Error('address suggestions: empty sheet');
  return suggestions;
}

/** All mock addresses, loaded once: the DA sheet, else the built-in list. */
function loadAddresses() {
  if (!addressesPromise) {
    addressesPromise = loadSheet().catch(() => FALLBACK.map((row) => toSuggestion(...row)));
  }
  return addressesPromise;
}

const normalize = (s) => s.toLowerCase().replace(/[.,#]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Whether the typed words match the address like an address service: every typed word starts a
 * word of the address, in order. Typing a number first anchors it to the house number.
 * "90 r" matches "90 River Bend Rd" but not "2400 County Road 12"; "main" matches the Main St
 * addresses and "ranch" matches "450 Ranch Rd", but letters inside a word ("ain") don't match.
 */
function matches(typed, address) {
  const anchored = /^\d/.test(typed[0]);
  if (anchored && !address[0].startsWith(typed[0])) return false;
  let i = anchored ? 1 : 0;
  return typed.slice(anchored ? 1 : 0).every((word) => {
    while (i < address.length && !address[i].startsWith(word)) i += 1;
    i += 1;
    return i <= address.length;
  });
}

/**
 * Returns up to 5 addresses matching the typed text (see matches), exact house numbers first:
 * "100 main" lists the 100 Main St addresses before 1000 Main St.
 * @param {string} query Text typed into the address field
 * @returns {Promise<object[]>} Suggestions in the live service's shape
 */
export default async function getSuggestions(query) {
  const q = normalize(query || '');
  if (!q) return [];
  const typed = q.split(' ');
  const addresses = await loadAddresses();
  return addresses
    .map((address) => ({ address, words: normalize(address.text).split(' ') }))
    .filter(({ words }) => matches(typed, words))
    .sort((a, b) => Number(b.words[0] === typed[0]) - Number(a.words[0] === typed[0]))
    .slice(0, MAX_RESULTS)
    .map(({ address }) => address);
}
