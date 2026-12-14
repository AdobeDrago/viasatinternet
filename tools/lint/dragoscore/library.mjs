import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { preview } from './browser.mjs';

const slug = (text) => text.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const textCell = (value) => (typeof value === 'string' ? value.trim() : '');

async function readSheet(api, url, kind) {
  const sheet = {
    url, status: null, entries: 0, rows: [],
  };
  let offset = 0;
  try {
    for (;;) {
      // EDS offsets count source rows, including empty ones.
      const pageUrl = offset ? `${url}?offset=${offset}` : url;
      // eslint-disable-next-line no-await-in-loop
      const response = await api.get(pageUrl, { timeout: 10000, maxRedirects: 0 });
      if (!offset) sheet.status = response.status();
      if (!response.ok()) {
        if (offset) sheet.error = `HTTP ${response.status()} at offset ${offset}`;
        break;
      }
      // eslint-disable-next-line no-await-in-loop
      const json = await response.json();
      const page = json?.[kind] ?? json;
      if (!Array.isArray(page?.data) || (offset && Number(page.offset) !== offset)) {
        sheet.error = 'Unexpected spreadsheet response';
        break;
      }
      page.data.forEach((row) => {
        if (!row || typeof row !== 'object' || Array.isArray(row)
          || !Object.values(row).some((cell) => textCell(cell))) return;
        sheet.rows.push({
          name: textCell(row.name) || textCell(row.key),
          path: textCell(row.path) || textCell(row.value),
        });
      });
      offset += page.data.length;
      if (!(offset < Number(page.total))) break;
      if (!page.data.length) {
        sheet.error = 'Incomplete spreadsheet';
        break;
      }
    }
  } catch {
    sheet.error = sheet.status === null ? 'Request failed' : 'Could not read spreadsheet';
  }
  sheet.entries = sheet.rows.length;
  return sheet;
}

export function inspectLibrarySheets(api, kind) {
  return Promise.all(['/library', '/tools/sidekick/library']
    .map((base) => readSheet(api, `${preview}${base}/${kind}.json`, kind)));
}

// Resolve author links to this project's EDS preview before opening a starter.
function previewPath(path, sheetUrl) {
  if (!path || !URL.canParse(path, sheetUrl)) return '';
  const url = new URL(path, sheetUrl);
  if ([preview, preview.replace('.aem.page', '.aem.live')].includes(url.origin)) return url.pathname;
  const prefix = '/adobedrago/viasatinternet/';
  let source = '';
  if (url.origin === 'https://content.da.live') source = url.pathname;
  if (url.origin === 'https://da.live' && url.pathname === '/edit') source = url.hash.slice(1);
  return source.toLowerCase().startsWith(prefix) ? source.slice(prefix.length - 1) : '';
}

async function readStarter(page, url) {
  const result = { previewUrl: url, status: null, templateIds: [] };
  try {
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
    result.status = response?.status() ?? null;
    if (response?.ok() && page.url() === url) {
      const names = await page.locator('head meta[name="template" i]').evaluateAll((tags) => (
        tags.map((tag) => tag.content)
      ));
      result.templateIds = names.flatMap((name) => name.split(',')).map(slug).filter(Boolean);
    }
  } catch { /* Keep the row and its status if the starter cannot be inspected. */ }
  return result;
}

export async function inspectLibraries(context) {
  const [blocks, templates] = await Promise.all(['blocks', 'templates']
    .map((kind) => inspectLibrarySheets(context.request, kind)));
  const starters = new Map();
  templates.forEach((sheet) => sheet.rows.forEach((row) => {
    const path = previewPath(row.path, sheet.url);
    if (!path) return;
    const url = preview + path;
    if (!starters.has(url)) starters.set(url, []);
    starters.get(url).push(row);
  }));
  if (starters.size) {
    const page = await context.newPage();
    try {
      const urls = [...starters.keys()];
      for (let i = 0; i < urls.length; i += 1) {
        const url = urls[i];
        // Visit each distinct starter once on the same browser tab.
        // eslint-disable-next-line no-await-in-loop
        const observation = await readStarter(page, url);
        starters.get(url).forEach((row) => { row.starter = observation; });
      }
    } finally {
      await page.close();
    }
  }
  return { blocks, templates };
}

export function codeTemplates(root, runtime, pages) {
  const folder = join(root, 'templates');
  const names = new Set();
  if (existsSync(folder)) {
    readdirSync(folder, { withFileTypes: true }).forEach((entry) => {
      const { name } = entry;
      if (entry.isDirectory() && ['css', 'js', 'html'].some((ext) => (
        existsSync(join(folder, name, `${name}.${ext}`))
      ))) names.add(name);
      if (entry.isFile() && /\.(css|js|html)$/.test(name)) names.add(name.replace(/\.[^.]+$/, ''));
    });
  }
  // This site implements its template in a named stylesheet selected by a body class.
  const bodyClasses = [...runtime.matchAll(/body\.classList\.contains\(['"]([\w-]+)['"]\)/g)]
    .map((match) => match[1]);
  const observed = pages.flatMap(({ candidate }) => (candidate.template || '').split(',').map(slug));
  [...bodyClasses, ...observed].forEach((name) => {
    if (name && existsSync(join(root, 'styles', `${name}.css`))) names.add(name);
  });
  return [...names].sort();
}

export function catalogCoverage(inventory, sheets) {
  const implemented = new Set(inventory);
  const matched = new Set();
  sheets.forEach((sheet) => (sheet.rows || []).forEach((row) => {
    if (row.starter?.templateIds.length) {
      row.starter.templateIds.filter((id) => implemented.has(id)).forEach((id) => matched.add(id));
      return;
    }
    const path = previewPath(row.path, sheet.url);
    const leaf = (path.split('/').filter(Boolean).pop() || '').replace(/(?:\.plain)?\.html$/i, '');
    const name = implemented.has(slug(leaf)) ? slug(leaf) : slug(row.name);
    if (implemented.has(name)) matched.add(name);
  }));
  const listed = [...matched].sort();
  const unlisted = [...implemented].filter((id) => !matched.has(id)).sort();
  return { total: implemented.size, listed, unlisted };
}
