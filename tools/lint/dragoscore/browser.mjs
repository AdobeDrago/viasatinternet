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
  await page.evaluate(() => document.fonts.ready.then(() => true));
  return { url: final.href, status: response.status() };
}

async function inspect(browser, base, route, viewport, capture) {
  const page = await browser.newPage({ viewport });
  try {
    const response = await loadPage(page, base, route);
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
  } finally {
    await page.close();
  }
}

async function inspectLive(browser, route, size, capture) {
  try {
    return await inspect(browser, live, route, size, capture);
  } catch (error) {
    if (error instanceof PageUnavailable || error.name === 'TimeoutError'
      || error.message.startsWith('page.goto: net::ERR_')) {
      return { unavailable: error.message.split('\n')[0] };
    }
    throw error;
  }
}

export async function inspectRoute(browser, route, capture) {
  // Keep one visit per host in flight while collecting both viewport results.
  const visit = (size) => Promise.allSettled([
    inspectLive(browser, route, size, capture), inspect(browser, preview, route, size, capture),
  ]);
  const desktop = await visit(sizes.desktop);
  const handheld = await visit(sizes.mobile);
  const results = [...desktop, ...handheld];
  const failures = results.filter((r) => r.status === 'rejected');
  if (failures.length) throw Error(failures.map((r) => r.reason.message).join('\n'));
  const [reference, candidate, liveMobile, mobile] = results.map((r) => r.value);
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
