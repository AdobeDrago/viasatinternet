import {
  loadHeader,
  loadFooter,
  decorateIcons,
  decorateSections,
  decorateBlocks,
  decorateTemplateAndTheme,
  getMetadata,
  waitForFirstImage,
  loadSection,
  loadSections,
  loadCSS,
  buildBlock,
  readBlockConfig,
  toCamelCase,
  toClassName,
} from './aem.js';

if (window.trustedTypes && window.trustedTypes.createPolicy) {
  const innerTT = window.trustedTypes.createPolicy('tt-inner', {
    createHTML: (s) => s, // avoid stack overflow
  });

  window.trustedTypes.createPolicy('default', {
    createHTML: (input, type, sink) => {
      let processedInput = input;
      if (/srcdoc\s*=/i.test(processedInput)) {
        const doc = new DOMParser().parseFromString(innerTT.createHTML(processedInput), 'text/html');
        doc.querySelectorAll('iframe[srcdoc]').forEach((el) => el.removeAttribute('srcdoc'));
        processedInput = doc.body.innerHTML;
      }
      if (sink.includes('createContextualFragment') || sink.includes('Document write')) {
        const doc = new DOMParser().parseFromString(innerTT.createHTML(processedInput), 'text/html');
        doc.querySelectorAll('script').forEach((el) => el.remove());
        processedInput = doc.body.innerHTML;
      }
      return processedInput;
    },
    createScriptURL: (input) => input,
    createScript: (input) => input,
  });
}

/*
 * DA WYSIWYG (quick-edit) only: load DA's own loader before anything else starts quick-edit.
 * With it, DA re-decorates each edit and closes the inline editor once the author moves on.
 * Without it, DA keeps edited paragraphs as raw editors, so ":icon:" tokens show as text
 * until the page is refreshed. Published pages never load it.
 */
if (new URLSearchParams(window.location.search).has('quick-edit')) {
  // eslint-disable-next-line import/no-unresolved -- DA serves it; it can't be installed locally
  import('https://da.live/nx/public/plugins/quick-edit/quick-edit-init.js');
}

/**
 * load fonts.css and set a session storage flag
 */
async function loadFonts() {
  await loadCSS(`${window.hlx.codeBasePath}/styles/fonts.css`);
  try {
    if (!window.location.hostname.includes('localhost')) sessionStorage.setItem('fonts-loaded', 'true');
  } catch (e) {
    // do nothing
  }
}

/**
 * Turns `/widgets/...` links into widget blocks.
 * @param {Element} main The container element
 */
function buildWidgetAutoBlocks(main) {
  const widgetLinks = [...main.querySelectorAll('a[href*="/widgets/"]')];
  widgetLinks.forEach((link) => {
    if (link.closest('.widget')) return;
    const newLink = link.cloneNode(true);
    const widgetBlock = buildBlock('widget', { elems: [newLink] });
    const p = link.closest('p');
    if (
      p
      && p.querySelectorAll('a').length === 1
      && p.querySelector('a') === link
      && p.textContent.trim() === link.textContent.trim()
    ) {
      p.replaceWith(widgetBlock);
    } else {
      link.replaceWith(widgetBlock);
    }
  });
}

/**
 * Turns standalone `/fragments/...` links into fragment blocks so host sections
 * stay hidden until their fragments finish loading (preventing CLS).
 * (accordion-faq resolves its own /fragments/faq/<topic>#<slug> reference rows)
 * @param {Element} main The container element
 */
function buildFragmentAutoBlocks(main) {
  const fragments = [...main.querySelectorAll('a[href*="/fragments/"]')]
    .filter((f) => !f.closest('.fragment') && !f.closest('.accordion-faq'));
  fragments.forEach((link) => {
    const p = link.closest('p');
    if (
      p
      && p.parentElement?.parentElement === main
      && p.querySelectorAll('a').length === 1
      && p.querySelector('a') === link
      && p.textContent.trim() === link.textContent.trim()
    ) {
      const newLink = link.cloneNode(true);
      p.replaceWith(buildBlock('fragment', { elems: [newLink] }));
    }
  });
}

/**
 * Builds all synthetic blocks in a container element.
 * @param {Element} main The container element
 */
function buildAutoBlocks(main) {
  try {
    buildFragmentAutoBlocks(main);
    buildWidgetAutoBlocks(main);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Auto Blocking failed', error);
  }
}

/**
 * Decorates formatted links to style them as buttons.
 * @param {HTMLElement} main The main container element
 */
function decorateButtons(main) {
  main.querySelectorAll('p a[href]').forEach((a) => {
    a.title = a.title || a.textContent;
    const p = a.closest('p');
    const text = a.textContent.trim();

    // quick structural checks: image links stay links, but an :icon: (decorated before
    // this runs) is part of the label, so a link like ":phone: Call ..." still becomes a button
    const hasImage = [...a.querySelectorAll('img')].some((img) => !img.closest('.icon'));
    if (hasImage || p.textContent.trim() !== text) return;

    // skip URL display links
    try {
      if (new URL(a.href).href === new URL(text, window.location).href) return;
    } catch { /* continue */ }

    // require authored formatting for buttonization
    const strong = a.closest('strong');
    const em = a.closest('em');
    if (!strong && !em) return;

    p.className = 'button-wrapper';
    a.className = 'button';
    if (strong && em) { // high-impact call-to-action
      a.classList.add('accent');
      const outer = strong.contains(em) ? strong : em;
      outer.replaceWith(a);
    } else if (strong) {
      a.classList.add('primary');
      strong.replaceWith(a);
    } else {
      a.classList.add('secondary');
      em.replaceWith(a);
    }
  });
}

/**
 * Applies Section Metadata tables to their sections: "style" becomes section classes,
 * any other setting becomes a data attribute. Runs before blocks are decorated so the
 * table is never loaded as a block.
 * @param {Element} main The main element
 */
function decorateSectionMetadata(main) {
  main.querySelectorAll(':scope > .section > div > .section-metadata').forEach((sectionMeta) => {
    const section = sectionMeta.closest('.section');
    const meta = readBlockConfig(sectionMeta);
    Object.keys(meta).forEach((key) => {
      if (key === 'style') {
        String(meta.style).split(',').map((s) => toClassName(s.trim())).filter(Boolean)
          .forEach((style) => section.classList.add(style));
      } else {
        section.dataset[toCamelCase(key)] = meta[key];
      }
    });
    sectionMeta.parentElement.remove();
  });
}

/**
 * Lazy-loads video modal helpers when the container has links to a supported video provider.
 * @param {Element} main The main element
 */
export function decorateVideoModals(main) {
  const selector = 'a[href*="scene7.com/is/content/"], a[href*="youtu"], a[href*="vimeo.com"], a[href*="vidyard.com"]';
  if (main.querySelector(selector)) {
    import('./media.js').then(({ decorateVideoLinks }) => decorateVideoLinks(main));
  }
}

/**
 * Decorates the main element.
 * @param {Element} main The main element
 */
export function decorateMain(main) {
  decorateIcons(main);
  buildAutoBlocks(main);
  decorateSections(main);
  decorateSectionMetadata(main);
  decorateBlocks(main);
  decorateButtons(main);
  decorateVideoModals(main);
}

/** Resolve the authored nav to a local fragment path, defaulting to the root nav. */
export function getNavPath() {
  try {
    const { pathname } = new URL(getMetadata('nav') || '/nav', window.location);
    return /^\/(?![/\\])/.test(pathname) ? pathname : null;
  } catch {
    return null;
  }
}

/**
 * Loads everything needed to get to LCP.
 * @param {Element} doc The container element
 */
async function loadEager(doc) {
  document.documentElement.lang = 'en';
  decorateTemplateAndTheme();
  // site themes that only apply to some pages (Metadata "Template"), loaded before first paint
  if (document.body.classList.contains('studio-0101')) {
    await loadCSS(`${window.hlx.codeBasePath}/styles/studio-0101.css`);
  }
  if (document.body.classList.contains('viasatinternet')) {
    // The hero and nav fetch can proceed independently.
    import('./nav.js')
      .then(({ showHeaderBrand }) => showHeaderBrand(doc.querySelector('body > header'), getNavPath()))
      .catch(() => { /* The lazy header retries failed requests. */ });
    await loadCSS(`${window.hlx.codeBasePath}/styles/viasatinternet.css`);
  }
  const main = doc.querySelector('main');
  if (main) {
    decorateMain(main);
    document.body.classList.add('appear');
    await loadSection(main.querySelector('.section'), waitForFirstImage);
  }

  try {
    /* if desktop (proxy for fast connection) or fonts already loaded, load fonts.css */
    if (window.innerWidth >= 900 || sessionStorage.getItem('fonts-loaded')) {
      loadFonts();
    }
  } catch (e) {
    // do nothing
  }
}

/**
 * Loads everything that doesn't need to be delayed.
 * @param {Element} doc The container element
 */
async function loadLazy(doc) {
  const header = doc.querySelector('body > header');
  if (header) {
    loadHeader(header).then((block) => {
      const preview = header.querySelector(':scope > .header-brand-preview');
      const nav = block.querySelector('nav');
      if (!preview || !nav) return;
      if (preview.contains(doc.activeElement)) {
        const nextLink = [...nav.querySelectorAll('.nav-brand a[href]')]
          .find((link) => link.getClientRects().length) || nav.querySelector('button');
        nextLink?.focus({ preventScroll: true });
      }
      preview.remove();
    });
  }

  const main = doc.querySelector('main');
  await loadSections(main);

  const { hash } = window.location;
  const element = hash ? doc.getElementById(hash.substring(1)) : false;
  if (hash && element) element.scrollIntoView();

  loadFooter(doc.querySelector('body > footer'));

  loadCSS(`${window.hlx.codeBasePath}/styles/lazy-styles.css`);
  loadFonts();

  // simulated store: buy.viasat.com links may go to /store (docs/store.md)
  import('./store-entry.js').then(({ default: routeStoreLinks }) => routeStoreLinks());
}

/**
 * Loads everything that happens a lot later,
 * without impacting the user experience.
 */
function loadDelayed() {
  import('./consent-check.js');
  // load anything that can be postponed to the latest here
}

async function loadPage() {
  await loadEager(document);
  await loadLazy(document);
  loadDelayed();
}

loadPage();
