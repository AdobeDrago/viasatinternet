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
 * Returns up to 5 addresses matching the typed text, best matches first:
 * addresses that start with the text, then addresses containing every typed word.
 * @param {string} query Text typed into the address field
 * @returns {Promise<object[]>} Suggestions in the live service's shape
 */
export default async function getSuggestions(query) {
  const q = normalize(query || '');
  if (!q) return [];
  const words = q.split(' ');
  const addresses = await loadAddresses();
  const scored = addresses
    .map((address) => {
      const text = normalize(address.text);
      if (text.startsWith(q)) return { address, score: 0 };
      return { address, score: words.every((w) => text.includes(w)) ? 1 : -1 };
    })
    .filter(({ score }) => score >= 0)
    .sort((a, b) => a.score - b.score);
  return scored.slice(0, MAX_RESULTS).map(({ address }) => address);
}
