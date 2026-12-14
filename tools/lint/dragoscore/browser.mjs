/* global document, window -- Playwright evaluates DOM observations in the page. */
export const routes = [
  '/', '/satellite-internet', '/satellite-internet/add-ons',
  '/satellite-internet/add-ons/voip', '/satellite-internet/add-ons/voip/battery-backup',
  '/satellite-internet/add-ons/cyberprotect', '/satellite-internet/add-ons/easycare',
  '/satellite-internet/plans', '/satellite-internet/caf-ii', '/satellite-internet/tribal-connect',
  '/satellite-internet/faq', '/satellite-internet/installation', '/satellite-internet/rural-internet',
];

export const preview = 'https://main--viasatinternet--adobedrago.aem.page';
export const live = 'https://www.viasatinternet.com';
export const sizes = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };

// The manifest uses EDS paths. Live Viasat uses directory-style URLs for interior pages.
export function routeUrl(base, route) {
  return base + (base === live && route !== '/' ? `${route}/` : route);
}

// This function runs in Chromium on both sites.
function snapshot() {
  const main = document.querySelector('main, [role="main"]');
  const shown = (el) => el.checkVisibility({ visibilityProperty: true })
    && el.getClientRects().length;
  const headings = [...main.querySelectorAll('h1,h2')].filter(shown);
  const title = headings.find((h) => h.tagName === 'H1');
  const blocks = [...main.querySelectorAll('[data-block-status="loaded"]')];
  const links = [...document.querySelectorAll('main a[href], header nav a[href], footer a[href]')];
  const styles = [...document.querySelectorAll('link[rel="stylesheet"]')].map((el) => new URL(el.href).pathname);
  return {
    loadMs: window.performance.getEntriesByType('navigation')[0]?.loadEventEnd || null,
    text: main.innerText,
    headings: headings.map((el) => el.innerText),
    h1: title?.innerText || '',
    h1Top: title ? Math.round(title.getBoundingClientRect().top + window.scrollY) : null,
    fits: document.documentElement.scrollWidth <= window.innerWidth + 1,
    blocks: blocks.map((el) => el.dataset.blockName),
    variants: blocks.flatMap((el) => [...el.classList]
      .filter((cls) => cls !== 'block' && cls !== el.dataset.blockName)
      .map((cls) => `${el.dataset.blockName}.${cls}`)),
    template: document.querySelector('meta[name="template"]')?.content || '',
    styles,
    nav: Boolean(document.querySelector('header nav a[href]')),
    footer: Boolean(document.querySelector('footer a[href]')),
    links: links.length,
    legacyLinks: links.filter((el) => {
      const url = new URL(el.href, document.baseURI);
      return url.hostname === 'da.live' || url.pathname.startsWith('/viasatinternet/');
    }).length,
    forms: main.querySelectorAll('form.address-lookup-form input[name="addressLine1"]').length,
    orderLink: [...main.querySelectorAll('form[data-destination]')].some((el) => {
      const url = new URL(el.dataset.destination, document.baseURI);
      return url.protocol === 'https:' && url.hostname === 'buy.viasat.com';
    }),
    faq: main.querySelectorAll('details > summary').length,
    tables: main.querySelectorAll('.table-comparison table, .table-comparison [role="table"], .table-comparison .table-comparison-switcher').length,
    faqSchema: Boolean(document.getElementById('faq-jsonld')),
    eagerImage: Boolean(main.querySelector('img[loading="eager"], img[fetchpriority="high"]')),
    lazyImages: main.querySelectorAll('img[loading="lazy"]').length,
  };
}

async function keyboardChecks(page, route) {
  const result = {};
  if (route === '/satellite-internet/faq') {
    const summary = page.locator('main details:not([open]) > summary:visible').first();
    if (await summary.count()) {
      const button = await summary.elementHandle();
      await button.press('Enter');
      result.faqOpens = await button.evaluate((el) => el.parentElement.open);
    }
  }
  if (route === '/satellite-internet/plans') {
    const option = page.locator('main .table-comparison-switcher button[aria-pressed="false"]:visible').first();
    if (await option.count()) {
      // The selector stops matching after a successful toggle.
      const button = await option.elementHandle();
      await button.press('Enter');
      result.planChanges = await button.getAttribute('aria-pressed') === 'true';
    }
  }
  if (route === '/' || route === '/satellite-internet/plans') {
    const form = page.locator('main form.address-lookup-form:visible').first();
    if (await form.count()) {
      await form.locator('button[type="submit"]').press('Enter');
      result.blankRejected = await form.locator('input[name="addressLine1"]').evaluate((el) => (
        el.getAttribute('aria-invalid') === 'true' && document.activeElement === el
      ));
    }
  }
  return result;
}

class PageUnavailable extends Error {}

async function loadPage(page, base, route) {
  const url = routeUrl(base, route);
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  const final = new URL(page.url());
  const expected = new URL(url);
  if (!response?.ok() || final.hostname.replace(/^www\./, '') !== expected.hostname.replace(/^www\./, '')
    || (final.pathname.replace(/\/$/, '') || '/') !== route) {
    throw new PageUnavailable(`HTTP ${response?.status() ?? 'unknown'} | requested ${url} | final ${final.href}`);
  }
  await page.locator('main, [role="main"]').first().waitFor({ timeout: 15000 });
  if (base === preview) {
    // Empty/uninitialized EDS markup cannot establish a completed audit.
    await page.waitForFunction(() => {
      const sections = [...document.querySelectorAll('main > .section')];
      return sections.length && sections.every((el) => el.dataset.sectionStatus === 'loaded');
    }, null, { timeout: 30000 });
  }
  await page.waitForLoadState('load', { timeout: 30000 });
  if (base === preview) {
    // EDS starts the footer after the last section. Still grade a missing or slow fragment.
    try {
      await page.waitForFunction(() => ['header', 'footer'].every((tag) => {
        const region = document.querySelector(`body > ${tag}`);
        return !region || region.querySelector(`[data-block-name="${tag}"][data-block-status="loaded"]`);
      }), null, { timeout: 5000 });
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
    }
  }
  await page.evaluate(() => document.fonts.ready.then(() => true));
  return { url: final.href, status: response.status() };
}

async function observe(page, response, base, route, viewport, capture) {
  const data = await page.evaluate(snapshot);
  if (!data.text.trim() || (base === live && !data.h1.trim())) {
    throw new PageUnavailable(`Missing page content at ${response.url}`);
  }
  if (capture) await capture(page, base, route, viewport);
  const runControls = base === preview && viewport === sizes.mobile;
  const keys = runControls ? await keyboardChecks(page, route) : {};
  return {
    ...response, ...data, ...keys,
  };
}

async function inspectPreview(browser, route, viewport, capture) {
  // Fresh preview contexts preserve independent desktop and mobile load timings.
  const page = await browser.newPage({ viewport });
  try {
    const response = await loadPage(page, preview, route);
    return await observe(page, response, preview, route, viewport, capture);
  } finally {
    await page.close();
  }
}

async function inspectLive(context, route, capture) {
  const page = await context.newPage();
  let desktop;
  try {
    const response = await loadPage(page, live, route);
    desktop = await observe(page, response, live, route, sizes.desktop, capture);
    // Use the same live document for the two responsive captures.
    await page.setViewportSize(sizes.mobile);
    await page.evaluate(async () => {
      window.scrollTo({ top: 0, behavior: 'instant' });
      await new Promise((resolve) => {
        window.requestAnimationFrame(() => window.requestAnimationFrame(resolve));
      });
      await document.fonts.ready;
    });
    const mobile = await observe(page, response, live, route, sizes.mobile, capture);
    return { desktop, mobile };
  } catch (error) {
    if (error instanceof PageUnavailable || error.name === 'TimeoutError'
      || error.message.startsWith('page.goto: net::ERR_')) {
      const failure = { unavailable: error.message.split('\n')[0] };
      return { desktop: desktop || failure, mobile: failure };
    }
    throw error;
  } finally {
    await page.close();
  }
}

export async function inspectRoute(browser, liveContext, route, capture) {
  const results = await Promise.allSettled([
    inspectLive(liveContext, route, capture),
    inspectPreview(browser, route, sizes.desktop, capture),
  ]);
  const failures = results.filter((r) => r.status === 'rejected');
  if (failures.length) throw Error(failures.map((r) => r.reason.message).join('\n'));
  const { desktop: reference, mobile: liveMobile } = results[0].value;
  const candidate = results[1].value;
  const mobile = await inspectPreview(browser, route, sizes.mobile, capture);
  const unavailable = {};
  if (reference.unavailable) unavailable.desktop = reference.unavailable;
  if (liveMobile.unavailable) unavailable.mobile = liveMobile.unavailable;
  return {
    route,
    unavailable,
    reference: reference.unavailable ? null : reference,
    candidate,
    mobile,
    liveMobile: liveMobile.unavailable ? null
      : { url: liveMobile.url, status: liveMobile.status, h1Top: liveMobile.h1Top },
  };
}
