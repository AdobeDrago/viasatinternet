import { decorateIcons, getMetadata } from './aem.js';
import { readFragment } from './fetch-plain.js';

const HERO_SELECTORS = '.hero-lookup, .hero-photo, .hero-lookup-wrapper, .hero-photo-wrapper';

/** Normalizes a pathname for route comparison (local `/content`, `/index`, trailing slash). */
export function normalizePath(pathname) {
  return pathname.replace(/^\/content(?=\/)/, '').replace(/\/index$|\/$/, '') || '/';
}

function hasLeadingHero() {
  const first = document.querySelector('main > div')?.firstElementChild;
  return Boolean(first?.matches(HERO_SELECTORS));
}

/**
 * Resolves the desktop header background style for the current page.
 * Honors optional page metadata (`Header Style`: `gradient`, `dark-gradient`, `transparent`,
 * `solid`), defaulting to `solid` when there is no leading hero, `gradient` (orange) on the
 * home page, and `dark-gradient` (black) on subpages with a hero.
 * @returns {'gradient' | 'dark-gradient' | 'transparent' | 'solid'}
 */
export function resolveHeaderStyle() {
  const style = getMetadata('header-style').trim().toLowerCase();
  if (style === 'gradient' || style === 'orange' || style === 'orange-gradient') return 'gradient';
  if (style === 'dark-gradient' || style === 'dark') return 'dark-gradient';
  if (style === 'transparent' || style === 'none') return 'transparent';
  if (style === 'solid' || style === 'light') return 'solid';
  if (!hasLeadingHero()) return 'solid';
  return normalizePath(window.location.pathname) === '/' ? 'gradient' : 'dark-gradient';
}

export function applyHeaderStyle(header) {
  if (!header) return;
  header.dataset.navStyle = resolveHeaderStyle();
}

/** Both the utility-first and the brand-first authoring layouts put the brand first after this. */
function arrangeNav(main) {
  const [utility, account, brand, links, tools] = main.children;
  const switches = utility?.querySelector(':scope > ul');
  if (!switches || !links?.querySelector('ul')) return;
  const accountList = document.createElement('ul');
  account.querySelectorAll('a').forEach((link) => {
    const item = document.createElement('li');
    item.append(link);
    accountList.append(item);
  });
  if (accountList.childElementCount) switches.after(accountList);
  account.remove();
  main.prepend(brand, links, tools || document.createElement('div'));
}

// Hide the whole alternative, including its link or picture wrapper if it has one.
function markVariant(image, other, name) {
  let element = image;
  while (!element.parentElement.contains(other)) element = element.parentElement;
  element.classList.add(name);
}

// A nav document can deliver a bare picture even when the logo was linked in the editor.
function prepareLogoLink(image, fallbackHref, fallbackAlt) {
  let link = image.closest('a[href]');
  if (!link) {
    const artwork = image.closest('picture, .icon') || image;
    link = document.createElement('a');
    link.href = fallbackHref;
    artwork.replaceWith(link);
    link.append(artwork);
  }
  if (!image.alt.trim()) image.alt = link.title || fallbackAlt;
}

function prepareBrand(brand, path) {
  if (!brand || brand.querySelector('ul')) return;
  decorateIcons(brand);
  const [first, second] = brand.querySelectorAll('img');
  if (!first) return;
  brand.classList.add('nav-brand-art');
  const base = new URL(path, window.location);
  brand.querySelectorAll('a[href], img, source[srcset]').forEach((el) => {
    ['href', 'src'].forEach((attr) => {
      if (el.hasAttribute(attr)) el.setAttribute(attr, new URL(el.getAttribute(attr), base).href);
    });
    if (el.hasAttribute('srcset')) {
      el.setAttribute('srcset', el.getAttribute('srcset').replace(/(^|,\s*)(data:\S+|[^\s,]+)/g, (match, prefix, url) => (
        prefix + new URL(url, base).href
      )));
    }
  });
  const fallbackHref = first.closest('a[href]')?.href || second?.closest('a[href]')?.href || '/';
  const fallbackAlt = first.alt.trim() || second?.alt.trim() || 'Viasat Internet Logo';
  prepareLogoLink(first, fallbackHref, fallbackAlt);
  first.loading = 'eager';
  if (second) {
    prepareLogoLink(second, fallbackHref, first.alt);
    second.loading = 'eager';
    markVariant(first, second, 'nav-logo-rest');
    markVariant(second, first, 'nav-logo-solid');
  } else if (first.closest('.icon-logo')) {
    // Existing documents use a single white :logo: token. Keep it legible on the solid bar.
    const icon = first.closest('.icon-logo');
    icon.classList.add('nav-logo-monochrome');
    icon.style.setProperty('--nav-logo-image', `url("${first.src}")`);
  }
  brand.querySelectorAll('a[href]').forEach((link) => {
    if (link.hasAttribute('aria-label') || link.textContent.trim()) return;
    const alt = link.querySelector('img[alt]:not([alt=""])')?.alt;
    link.setAttribute('aria-label', alt || link.title || (link.pathname === '/' ? 'Home' : link.pathname));
  });
}

let navRequest;
let requestedPath;

// The preview clones only the brand. The header decorates its own copy in loadLazy.
export function readViasatNav(path) {
  if (!navRequest || requestedPath !== path) {
    requestedPath = path;
    const request = readFragment(path).then((main) => {
      if (main) {
        arrangeNav(main);
        prepareBrand(main.firstElementChild, path);
      }
      return main;
    });
    navRequest = request;
    const clearFailedRequest = () => {
      if (navRequest === request) navRequest = null;
    };
    request.then((main) => {
      if (!main) clearFailedRequest();
    }, clearFailedRequest);
  }
  return navRequest;
}

const watchedHeaders = new WeakSet();

export function watchHeaderScroll(header) {
  if (watchedHeaders.has(header)) return;
  watchedHeaders.add(header);
  let lastY = 0;
  let frame = 0;
  const update = () => {
    frame = 0;
    const bar = header.querySelector('.header-brand-preview, nav');
    if (!bar) return;
    const y = window.scrollY;
    header.classList.toggle('is-scrolled', y > 0 && y > bar.clientHeight);
    if (y <= 10 || y < lastY) header.classList.remove('is-utility-hidden');
    else if (y > lastY) header.classList.add('is-utility-hidden');
    lastY = y;
  };
  const schedule = () => {
    if (!frame) frame = window.requestAnimationFrame(update);
  };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('pageshow', schedule);
  update();
}

export async function showHeaderBrand(header, path) {
  if (!header || header.querySelector('.header-brand-preview, nav')) return;
  applyHeaderStyle(header);
  const main = await readViasatNav(path);
  const brand = main?.firstElementChild;
  if (!brand?.classList.contains('nav-brand-art') || header.querySelector('.header-brand-preview, nav')) return;
  const preview = brand.cloneNode(true);
  preview.classList.add('header-brand-preview');
  preview.classList.toggle('has-utility', !!main.children[3]);
  header.prepend(preview);
  watchHeaderScroll(header);
}
