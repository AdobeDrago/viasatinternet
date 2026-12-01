/*
 * Icon picker: DA Library plugin.
 * Lists the SVGs in the site's /icons content folder as a thumbnail grid and inserts
 * the matching ":name:" icon token into the open document. Reads the folder each time
 * it opens, so newly uploaded icons appear without a code or config change.
 * Thumbnails load from DA itself; icons that aren't previewed yet are labelled, because
 * pages only render previewed icons.
 */
// eslint-disable-next-line import/no-unresolved -- DA serves the SDK; it can't be installed locally
import DA_SDK from 'https://da.live/nx/utils/sdk.js';

const DA_ADMIN = 'https://admin.da.live';
const ICON_FOLDER = 'icons';
const SDK_TIMEOUT = 5000;
const NOT_PREVIEWED = 'Not previewed';

const picker = document.querySelector('.icon-picker');
const grid = picker.querySelector('.icon-picker-grid');
const status = picker.querySelector('.icon-picker-status');
const search = picker.querySelector('.icon-picker-search input');
const previewImage = picker.querySelector('.icon-picker-preview-image');
const previewToken = picker.querySelector('.icon-picker-preview-token');
const previewNote = picker.querySelector('.icon-picker-preview-note');

let unpreviewedCount = 0;

/**
 * Waits for DA to hand the plugin its context. Outside the DA Library the SDK never
 * resolves, so give up after a few seconds and say how to open the picker.
 */
function connect() {
  return Promise.race([
    DA_SDK,
    new Promise((resolve) => { setTimeout(() => resolve(null), SDK_TIMEOUT); }),
  ]);
}

/**
 * Lists the SVG files in /icons, sorted by name.
 * @returns {Promise<string[]>} icon names without the .svg extension
 */
async function listIcons(org, repo, daFetch) {
  const resp = await daFetch(`${DA_ADMIN}/list/${org}/${repo}/${ICON_FOLDER}`);
  if (!resp.ok) throw new Error(`Could not list /${ICON_FOLDER} (HTTP ${resp.status})`);
  const items = await resp.json();
  return (Array.isArray(items) ? items : [])
    .map((item) => {
      const file = (item.path || item.name || '').split('/').pop();
      if (item.ext === 'svg') return item.name || file.replace(/\.svg$/i, '');
      return /\.svg$/i.test(file) ? file.replace(/\.svg$/i, '') : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
}

/**
 * Loads the SVG from DA (works before the icon is previewed). Falls back to the preview URL.
 */
async function loadThumbnail(img, sourceUrl, previewUrl, daFetch) {
  try {
    const resp = await daFetch(sourceUrl);
    if (!resp.ok) throw new Error(resp.status);
    const svg = await resp.text();
    img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  } catch {
    img.src = previewUrl;
  }
}

/**
 * Resolves false when the icon's preview URL doesn't load, i.e. pages can't render it yet.
 * Uses an image probe, so no CORS access to the preview site is needed.
 */
function isPreviewed(previewUrl) {
  return new Promise((resolve) => {
    const probe = new Image();
    probe.onload = () => resolve(true);
    probe.onerror = () => resolve(false);
    probe.src = previewUrl;
  });
}

function updateStatus() {
  const total = grid.children.length;
  const shown = [...grid.children].filter((li) => !li.hidden).length;
  const note = unpreviewedCount ? `, ${unpreviewedCount} not previewed` : '';
  status.textContent = `${shown} of ${total} icons${note}`;
}

function showPreview(li) {
  const img = li.querySelector('img');
  previewImage.src = img.src;
  previewImage.hidden = !img.src;
  previewToken.textContent = `:${li.dataset.name}:`;
  const unpreviewed = li.classList.contains('is-unpreviewed');
  previewNote.hidden = !unpreviewed;
}

function markUnpreviewed(li) {
  li.classList.add('is-unpreviewed');
  const badge = document.createElement('span');
  badge.className = 'icon-picker-badge';
  badge.textContent = NOT_PREVIEWED;
  li.querySelector('button').append(badge);
  li.querySelector('button').title = `Insert :${li.dataset.name}: (${NOT_PREVIEWED.toLowerCase()})`;
  unpreviewedCount += 1;
}

function renderIcons(names, { org, repo }, actions) {
  const previewBase = `https://main--${repo}--${org}.aem.page/${ICON_FOLDER}`;
  const sourceBase = `${DA_ADMIN}/source/${org}/${repo}/${ICON_FOLDER}`;

  const tiles = names.map((name) => {
    const li = document.createElement('li');
    li.dataset.name = name;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon-picker-tile';
    button.title = `Insert :${name}:`;

    const img = document.createElement('img');
    img.alt = '';
    img.width = 32;
    img.height = 32;

    const label = document.createElement('span');
    label.className = 'icon-picker-name';
    label.textContent = name;

    button.append(img, label);
    button.addEventListener('pointerenter', () => showPreview(li));
    button.addEventListener('focus', () => showPreview(li));
    button.addEventListener('click', () => {
      actions.sendText(`:${name}:`);
      actions.closeLibrary();
    });

    li.append(button);
    return li;
  });
  grid.replaceChildren(...tiles);

  // thumbnails and preview checks load after the grid is on screen
  return Promise.all(tiles.map(async (li) => {
    const { name } = li.dataset;
    const previewUrl = `${previewBase}/${name}.svg`;
    const [previewed] = await Promise.all([
      isPreviewed(previewUrl),
      loadThumbnail(li.querySelector('img'), `${sourceBase}/${name}.svg`, previewUrl, actions.daFetch),
    ]);
    if (!previewed) markUnpreviewed(li);
  }));
}

function filterIcons() {
  const term = search.value.trim().toLowerCase();
  [...grid.children].forEach((li) => {
    li.hidden = !li.dataset.name.includes(term);
  });
  updateStatus();
}

async function init() {
  const sdk = await connect();
  if (!sdk?.context) {
    status.textContent = 'Open this picker from the Library in the DA editor.';
    return;
  }

  const { context, actions } = sdk;
  try {
    const names = await listIcons(context.org, context.repo, actions.daFetch);
    if (!names.length) {
      status.textContent = `No icons found in /${ICON_FOLDER}.`;
      return;
    }
    const loaded = renderIcons(names, context, actions);
    updateStatus();
    search.addEventListener('input', filterIcons);
    search.focus();
    await loaded;
    updateStatus();
  } catch (error) {
    status.textContent = error.message;
  }
}

init();
