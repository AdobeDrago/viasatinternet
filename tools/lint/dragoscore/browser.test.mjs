import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import {
  inspectRoute, live, preview, routes, routeUrl, sizes,
} from './browser.mjs';

import { inspectLibrarySheets } from './library.mjs';

const html = `<main><div class="section" data-section-status="loaded"><h1>Satellite internet</h1>
<h2>Compare plans</h2><h2 hidden>Unpublished heading</h2><p>Choose a plan today</p>
<details><summary>First question</summary>Answer</details><details><summary>Second question</summary>Answer</details>
<div class="table-comparison"><div class="table-comparison-switcher">
<button aria-pressed="false" onclick="this.setAttribute('aria-pressed','true')">Select</button>
</div></div></div></main>`;

test('all audit routes use live directory URLs and EDS preview paths', () => {
  routes.forEach((route) => {
    assert.equal(routeUrl(preview, route), preview + route);
    assert.equal(routeUrl(live, route), live + (route === '/' ? '/' : `${route}/`));
  });
});

test('both standard preview sheets are checked and only nonempty data rows count', async () => {
  const root = `${preview}/library/blocks.json`;
  const sidekick = `${preview}/tools/sidekick/library/blocks.json`;
  const sheet = { data: [null, {}, { name: ' ' }, { name: 'Hero', path: '/library/hero' }] };
  const probe = (replies) => inspectLibrarySheets({
    async get(url) {
      const [status, body] = replies[url];
      if (status === null) throw Error('Timeout');
      return { status: () => status, ok: () => status === 200, json: () => JSON.parse(body) };
    },
  }, 'blocks');
  const results = await probe({ [root]: [200, JSON.stringify(sheet)], [sidekick]: [404, ''] });
  assert.deepEqual(results, [
    {
      url: root, status: 200, entries: 1, rows: [{ name: 'Hero', path: '/library/hero' }],
    },
    {
      url: sidekick, status: 404, entries: 0, rows: [],
    },
  ]);
  const fallback = await probe({
    [root]: [200, '<html>'], [sidekick]: [200, JSON.stringify({ blocks: sheet })],
  });
  assert.equal(fallback[0].error, 'Could not read spreadsheet');
  assert.equal(fallback[1].entries, 1);
  const empty = await probe({ [root]: [200, '{"total":12,"data":[]}'], [sidekick]: [null, ''] });
  assert.ok(empty.every((result) => result.entries === 0));
  assert.equal(empty[1].error, 'Request failed');
});

test('Chromium collects visible content and verifies keyboard state on the same control', async () => {
  const browser = await chromium.launch();
  try {
    let fail = false;
    const liveContext = await browser.newContext({ viewport: sizes.desktop });
    const liveRequests = [];
    await liveContext.route('**/*', (route) => {
      const url = route.request().url();
      liveRequests.push(url);
      if (url.endsWith('/plans/')) return route.fulfill({ status: 403, body: 'Forbidden' });
      return route.fulfill({ status: 200, contentType: 'text/html', body: html });
    });
    const fixture = {
      async newPage(options) {
        const page = await browser.newPage(options);
        await page.route('**/*', (route) => {
          const url = route.request().url();
          return route.fulfill({
            status: fail && url.startsWith(preview) ? 404 : 200,
            contentType: 'text/html',
            body: `${html}<footer></footer>
            <script>setTimeout(() => {
              document.querySelector('footer').innerHTML =
                '<div data-block-name="footer" data-block-status="loaded"><a href="/">Home</a></div>';
            }, 200);</script>`,
          });
        });
        return page;
      },
    };
    const captured = [];
    const recordCapture = async (page, base, route, size) => {
      assert.deepEqual(page.viewportSize(), size);
      assert.equal(page.url(), base === live ? `${live}/satellite-internet/faq/` : preview + route);
      assert.equal(await page.locator('details[open]').count(), 0);
      captured.push([base, size.width].join('/'));
    };
    const faq = await inspectRoute(fixture, liveContext, '/satellite-internet/faq', recordCapture);
    assert.ok(faq.candidate.loadMs > 0 && faq.mobile.loadMs > 0);
    assert.equal(new Set(captured).size, 4);
    assert.equal(faq.mobile.faqOpens, true);
    assert.equal(faq.reference.text.includes('Unpublished heading'), false);
    assert.deepEqual(faq.candidate.headings, ['Satellite internet', 'Compare plans']);
    assert.ok(faq.candidate.footer && faq.mobile.footer);
    assert.deepEqual(liveRequests, [`${live}/satellite-internet/faq/`]);
    const plans = await inspectRoute(fixture, liveContext, '/satellite-internet/plans');
    assert.equal(plans.mobile.planChanges, true);
    assert.equal(plans.reference, null);
    assert.equal(plans.liveMobile, null);
    const livePlans = `${live}/satellite-internet/plans/`;
    assert.equal(plans.unavailable.desktop, plans.unavailable.mobile);
    assert.deepEqual(liveRequests, [`${live}/satellite-internet/faq/`, livePlans]);
    assert.equal(plans.unavailable.mobile, `HTTP 403 | requested ${livePlans} | final ${livePlans}`);
    fail = true;
    await assert.rejects(inspectRoute(fixture, liveContext, '/'), /HTTP 404/);
  } finally {
    await browser.close();
  }
});
