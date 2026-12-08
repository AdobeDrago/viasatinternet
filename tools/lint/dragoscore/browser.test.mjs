import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { inspectRoute, live, preview } from './browser.mjs';

const html = `<main><div class="section" data-section-status="loaded"><h1>Satellite internet</h1>
<h2>Compare plans</h2><h2 hidden>Unpublished heading</h2><p>Choose a plan today</p>
<details><summary>First question</summary>Answer</details><details><summary>Second question</summary>Answer</details>
<div class="table-comparison"><div class="table-comparison-switcher">
<button aria-pressed="false" onclick="this.setAttribute('aria-pressed','true')">Select</button>
</div></div></div></main>`;

test('Chromium collects visible content and verifies keyboard state on the same control', async () => {
  const browser = await chromium.launch();
  try {
    let fail = false;
    let denyMobileReference = false;
    const fixture = {
      async newPage(options) {
        const page = await browser.newPage(options);
        await page.route('**/*', (route) => {
          const url = route.request().url();
          if (denyMobileReference && url.startsWith(live) && options.viewport.width === 390) {
            return route.fulfill({ status: 403, body: 'Forbidden' });
          }
          return route.fulfill({
            status: fail && url.startsWith(preview) ? 404 : 200,
            contentType: 'text/html',
            body: html,
          });
        });
        return page;
      },
    };
    const captured = [];
    const recordCapture = async (page, base, route, size) => {
      assert.equal(page.url(), base + route);
      assert.equal(await page.locator('details[open]').count(), 0);
      captured.push([base, size.width].join('/'));
    };
    const faq = await inspectRoute(fixture, '/satellite-internet/faq', recordCapture);
    assert.equal(new Set(captured).size, 4);
    assert.equal(faq.mobile.faqOpens, true);
    assert.equal(faq.reference.text.includes('Unpublished heading'), false);
    assert.deepEqual(faq.candidate.headings, ['Satellite internet', 'Compare plans']);
    denyMobileReference = true;
    const plans = await inspectRoute(fixture, '/satellite-internet/plans');
    assert.equal(plans.mobile.planChanges, true);
    assert.ok(plans.reference.h1);
    assert.equal(plans.liveMobile, null);
    assert.match(plans.unavailable.mobile, /received 403/);
    fail = true;
    await assert.rejects(inspectRoute(fixture, '/'), /received 404/);
  } finally {
    await browser.close();
  }
});
