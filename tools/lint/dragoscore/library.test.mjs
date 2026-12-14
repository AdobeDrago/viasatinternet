import assert from 'node:assert/strict';
import {
  mkdir, mkdtemp, rm, writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { preview, routes } from './browser.mjs';
import { catalogCoverage, inspectLibraries } from './library.mjs';
import buildReport from './run.mjs';
import renderSummary from './summary.mjs';

test('catalogs combine paginated rows and inspect a DA starter once on the project preview', async () => {
  const starter = { key: 'Product details page', value: 'https://da.live/edit#/adobedrago/viasatinternet/library/templates/product-details' };
  const pages = {
    '/library/blocks.json': { total: 2, offset: 0, data: [{ name: 'Cards media' }] },
    '/library/blocks.json?offset=1': { total: 2, offset: 1, data: [{ name: 'Tabs' }] },
    '/tools/sidekick/library/blocks.json': { data: [{ name: 'Duplicate', path: '/samples/cards-media/' }] },
    '/library/templates.json': { data: [starter, { key: 'Elsewhere', value: 'https://da.live/edit#/other/repo/docs' }] },
    '/tools/sidekick/library/templates.json': { data: [starter] },
  };
  const visited = [];
  const libraries = await inspectLibraries({
    request: {
      get: async (url) => {
        const key = url.slice(preview.length);
        assert.ok(pages[key], key);
        return { status: () => 200, ok: () => true, json: () => pages[key] };
      },
    },
    newPage: async () => ({
      goto: async (url) => { visited.push(url); return { ok: () => true, status: () => 200 }; },
      url: () => visited.at(-1),
      locator: (selector) => {
        assert.equal(selector, 'head meta[name="template" i]');
        return { evaluateAll: (callback) => callback([{ content: 'ViasatInternet' }]) };
      },
      close: async () => {},
    }),
  });
  assert.deepEqual(visited, [`${preview}/library/templates/product-details`]);
  assert.deepEqual(catalogCoverage(['cards', 'tabs', 'cards-media'], libraries.blocks), {
    total: 3, listed: ['cards-media', 'tabs'], unlisted: ['cards'],
  });
  assert.deepEqual(catalogCoverage(['product-details', 'viasatinternet'], libraries.templates), {
    total: 2, listed: ['viasatinternet'], unlisted: ['product-details'],
  });
});

test('the report includes unused code, CSS-only blocks and template files in coverage and scoring', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dragoscore-catalog-'));
  try {
    const files = {
      'blocks/cards/cards.css': '',
      'blocks/tabs/tabs.js': '',
      'blocks/docs/README.md': '',
      'templates/landing/landing.css': '',
      'templates/checkout.js': '',
      'styles/site.css': '',
      'scripts/scripts.js': "document.body.classList.contains('site')",
    };
    await Promise.all(Object.entries(files).map(async ([path, contents]) => {
      const file = join(root, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, contents);
    }));
    const candidate = {
      blocks: [], variants: [], styles: [], template: 'unimplemented',
    };
    const observations = routes.map((route) => ({ route, candidate, mobile: candidate }));
    const sheet = (names) => [{
      url: `${preview}/library/catalog.json`, entries: names.length, rows: names.map((name) => ({ name })),
    }];
    const report = (blocks, templates) => buildReport(
      root,
      observations,
      true,
      { commit: 'abcdef' },
      { blocks: sheet(blocks), templates: sheet(templates) },
    );
    const partial = report(['cards', 'cards'], ['landing', 'site']);
    assert.deepEqual(partial.libraryCoverage.blocks, { total: 2, listed: ['cards'], unlisted: ['tabs'] });
    assert.deepEqual(partial.libraryCoverage.templates.unlisted, ['checkout']);
    partial.blockLibraries.push({
      url: `${preview}/tools/sidekick/library/blocks.json`, status: 404, entries: 0,
    });
    partial.templateLibraries[0].rows[0].starter = {
      previewUrl: `${preview}/library/templates/landing`, status: 200, templateIds: ['landing'],
    };
    const summary = renderSummary(partial);
    assert.ok(summary.includes('| templates | 2/3 | `landing`, `site` | `checkout` |'));
    assert.ok(summary.includes('| blocks | 1/2 | `cards` | `tabs` |'));
    assert.ok(summary.includes(`(<${preview}/tools/sidekick/library/blocks.json>) | 404 | 0 |`));
    assert.ok(summary.includes(`[landing](<${preview}/library/templates/landing>) | 200 | \`landing\` |`));
    assert.equal(partial.categories[1].checks[3].rating, 1.5);
    assert.equal(partial.categories[2].checks[3].rating, 1.67);
    const full = report(['cards', 'tabs'], ['site', 'checkout', 'landing']);
    assert.equal(full.categories[1].checks[3].rating, 2);
    assert.equal(full.categories[2].checks[3].rating, 2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
