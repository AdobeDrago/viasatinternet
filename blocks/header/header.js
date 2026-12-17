import { getMetadata } from '../../scripts/aem.js';
import { getNavPath } from '../../scripts/scripts.js';
import {
  applyHeaderStyle,
  normalizePath,
  readViasatNav,
  watchHeaderScroll,
} from '../../scripts/nav.js';
import { decorateFragment, getFragmentSite, loadFragment } from '../fragment/fragment.js';

// media query match that indicates mobile/tablet width; the Viasat Internet header switches at
// 1024px like the source (its mobile header covers tablets), other sites at 900px
const isDesktop = window.matchMedia(document.body.classList.contains('viasatinternet')
  ? '(min-width: 1024px)'
  : '(min-width: 900px)');

/**
 * Closes the open nav dropdown (desktop) or the nav menu (mobile) on Escape
 * @param {KeyboardEvent} e keydown event
 */
function closeOnEscape(e) {
  if (e.code === 'Escape') {
    const nav = document.getElementById('nav');
    const navSections = nav.querySelector('.nav-sections');
    if (!navSections) return;
    const navSectionExpanded = navSections.querySelector('[aria-expanded="true"]');
    if (navSectionExpanded && isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleAllNavSections(navSections);
      navSectionExpanded.focus();
    } else if (!isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleMenu(nav, navSections);
      nav.querySelector('button').focus();
    }
  }
}

/**
 * Closes the open nav dropdown (desktop) or the nav menu (mobile) when focus leaves the nav
 * @param {FocusEvent} e focusout event
 */
function closeOnFocusLost(e) {
  const nav = e.currentTarget;
  if (!nav.contains(e.relatedTarget)) {
    const navSections = nav.querySelector('.nav-sections');
    if (!navSections) return;
    const navSectionExpanded = navSections.querySelector('[aria-expanded="true"]');
    if (navSectionExpanded && isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleAllNavSections(navSections, false);
    } else if (!isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleMenu(nav, navSections, false);
    }
  }
}

/**
 * Toggles all nav sections
 * @param {Element} sections The container element
 * @param {Boolean|string} expanded Whether the element should be expanded or collapsed
 */
function toggleAllNavSections(sections, expanded = false) {
  if (!sections) return;
  sections.querySelectorAll('.nav-drop > button').forEach((button) => {
    button.setAttribute('aria-expanded', expanded);
  });
}

/**
 * Toggles the entire nav
 * @param {Element} nav The container element
 * @param {Element} navSections The nav sections within the container element
 * @param {*} forceExpanded Optional param to force nav expand behavior when not null
 */
function toggleMenu(nav, navSections, forceExpanded = null) {
  const expanded = forceExpanded !== null ? !forceExpanded : nav.getAttribute('aria-expanded') === 'true';
  const button = nav.querySelector('.nav-hamburger button');
  document.body.style.overflowY = (expanded || isDesktop.matches) ? '' : 'hidden';
  // the desktop nav is always expanded, so aria-expanded only applies to the mobile menu
  if (isDesktop.matches) nav.removeAttribute('aria-expanded');
  else nav.setAttribute('aria-expanded', expanded ? 'false' : 'true');
  toggleAllNavSections(navSections, expanded || isDesktop.matches ? 'false' : 'true');
  button.setAttribute('aria-label', expanded ? 'Open navigation' : 'Close navigation');

  // enable menu collapse on escape keypress
  if (!expanded || isDesktop.matches) {
    // collapse menu on escape press
    window.addEventListener('keydown', closeOnEscape);
    // collapse menu on focus lost
    nav.addEventListener('focusout', closeOnFocusLost);
  } else {
    window.removeEventListener('keydown', closeOnEscape);
    nav.removeEventListener('focusout', closeOnFocusLost);
  }
}

/**
 * Resolves relative image references against the nav document location
 * (authored as images/x.svg next to the nav file).
 * @param {Element} nav The nav element
 * @param {string} navPath The nav fragment path
 */
function rebaseNavImages(nav, navPath) {
  const base = new URL(navPath.replace(/^\/content(?=\/)/, ''), window.location);
  nav.querySelectorAll('img[src]').forEach((img) => {
    const src = img.getAttribute('src');
    if (/^([a-z]+:|\/|\.\/media_)/i.test(src)) return;
    img.src = new URL(src, base).href;
  });
}

/**
 * Opens links to other hosts in a new tab and marks links to an ancestor of the current page.
 * @param {Element} container The element holding the links
 */
function decorateLinks(container) {
  const here = normalizePath(window.location.pathname);
  container.querySelectorAll('a[href]').forEach((a) => {
    const url = new URL(a.href, window.location);
    if (!url.protocol.startsWith('http')) return;
    if (url.host !== window.location.host) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      return;
    }
    const there = normalizePath(url.pathname);
    if (there === here) {
      a.setAttribute('aria-current', 'page');
    } else if (
      (there === '/' && a.closest('.nav-utility'))
      || (there !== '/' && here.startsWith(`${there}/`))
    ) {
      a.setAttribute('aria-current', 'true');
    }
  });
}

/**
 * Turns the brand link holding two images into a logo with a scrolled-state alternative.
 * @param {Element} navBrand The brand section
 */
function decorateBrandLogos(navBrand) {
  const images = navBrand.querySelectorAll('img');
  if (images.length < 2) return;
  images[0].classList.add('nav-brand-logo');
  images[1].classList.add('nav-brand-logo-alt');
  images[1].setAttribute('aria-hidden', 'true');
  images[1].alt = '';
}

/**
 * Builds a slide carousel from a list (one slide per list item) with previous/next controls.
 * @param {Element} list The list element
 * @returns {Element} the carousel element
 */
function buildListCarousel(list) {
  const carousel = document.createElement('div');
  carousel.className = 'nav-carousel';
  carousel.setAttribute('role', 'region');
  carousel.setAttribute('aria-roledescription', 'carousel');
  const track = document.createElement('div');
  track.className = 'nav-carousel-track';
  const slides = document.createElement('div');
  slides.className = 'nav-carousel-slides';
  slides.setAttribute('aria-live', 'polite');
  [...list.children].forEach((item) => {
    const slide = document.createElement('div');
    slide.className = 'nav-carousel-slide';
    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-roledescription', 'slide');
    slide.append(...item.childNodes);
    slides.append(slide);
  });
  track.append(slides);
  carousel.append(track);
  list.replaceWith(carousel);

  const count = slides.children.length;
  let index = 0;
  const show = (i) => {
    index = (i + count) % count;
    slides.style.transform = `translateX(-${index * 100}%)`;
    [...slides.children].forEach((slide, n) => {
      slide.setAttribute('aria-hidden', n !== index);
    });
  };
  if (count > 1) {
    [['prev', 'Previous slide', -1], ['next', 'Next slide', 1]].forEach(([dir, label, step]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `nav-carousel-arrow nav-carousel-${dir}`;
      button.setAttribute('aria-label', label);
      button.addEventListener('click', () => show(index + step));
      carousel.append(button);
    });
  }
  show(0);
  return carousel;
}

/**
 * Builds the bar that is revealed under the header once the page is scrolled:
 * each block of content becomes a full-width row, a list becomes a carousel.
 * Fragment links in it are resolved by the fragment auto-block when the nav loads.
 * The address row ends with a copy of the main bar's call link, as on the source.
 * @param {Element} section The sticky section of the nav
 * @param {Element} [callLink] The main bar's call (tel:) link
 * @returns {Element} the sticky bar
 */
function buildStickyBar(section, callLink) {
  const bar = document.createElement('div');
  bar.className = 'nav-sticky-bar';
  const lookup = document.createElement('div');
  lookup.className = 'nav-sticky-row nav-sticky-lookup';
  const offers = document.createElement('div');
  offers.className = 'nav-sticky-row nav-sticky-offers';
  // page metadata "Offers: off" hides the offers strip, "Lookup: off" the address bar
  // (the store page has its own address field), "Call: off" the address bar's call button
  // (CAF II lists its own program numbers)
  const isOff = (name) => /^(off|false|no|hide|none)$/i.test(getMetadata(name).trim());
  const hideOffers = isOff('offers');
  const hideLookup = isOff('lookup');
  const hideCall = isOff('call');
  const items = [...section.children].flatMap((child) => (
    child.classList.contains('default-content-wrapper') ? [...child.children] : [child]
  ));
  items.forEach((child) => {
    if (child.matches('ul, ol')) {
      if (!hideOffers) offers.append(buildListCarousel(child));
    } else if (!hideLookup) lookup.append(child);
  });
  if (callLink && !hideCall && lookup.children.length) {
    const call = callLink.cloneNode(true);
    call.className = 'nav-sticky-call';
    lookup.append(call);
  }
  [lookup, offers].forEach((row) => {
    if (row.children.length) bar.append(row);
  });
  return bar;
}

/**
 * loads and decorates the header, mainly the nav
 * @param {Element} block The header block element
 */
export default async function decorate(block) {
  // load nav as fragment
  const navPath = getNavPath();
  if (!navPath) return;
  const site = document.body.classList.contains('viasatinternet') ? 'viasatinternet' : getFragmentSite(navPath);
  const fragment = site === 'viasatinternet'
    ? await decorateFragment((await readViasatNav(navPath))?.cloneNode(true))
    : await loadFragment(navPath);
  if (!fragment?.firstElementChild) return;

  // decorate nav DOM
  block.textContent = '';
  const nav = document.createElement('nav');
  nav.id = 'nav';
  while (fragment.firstElementChild) nav.append(fragment.firstElementChild);

  // optional 4th/5th nav sections: utility bar above, scroll-revealed sticky bar below
  const classes = ['brand', 'sections', 'tools', 'utility', 'sticky'];
  classes.forEach((c, i) => {
    const section = nav.children[i];
    if (section && (c !== 'sticky' || section.childElementCount)) section.classList.add(`nav-${c}`);
  });
  const navUtility = nav.querySelector('.nav-utility');
  const navSticky = nav.querySelector('.nav-sticky');
  const extended = site === 'viasatinternet' || !!(navUtility || navSticky);
  if (extended) {
    block.classList.add('header-extended');
    if (site) block.classList.add(`header-${site}`);
    rebaseNavImages(nav, navPath);
    decorateLinks(nav);
  }

  const navBrand = nav.querySelector('.nav-brand');
  const brandLink = navBrand.querySelector('.button');
  if (brandLink) {
    brandLink.className = '';
    brandLink.closest('.button-container')?.classList.remove('button-container');
  }
  if (extended && site !== 'viasatinternet') decorateBrandLogos(navBrand);

  const navSections = nav.querySelector('.nav-sections');
  if (navSections && extended) {
    // pill links: label wrapped so the pill (link) and its label can be styled separately
    navSections.querySelectorAll(':scope .default-content-wrapper > ul > li > a').forEach((a) => {
      const label = document.createElement('span');
      label.className = 'nav-link-label';
      label.append(...a.childNodes);
      a.append(label);
    });
  }
  if (navSections) {
    // mark the link to the current page
    // "/x/index" and "/x/" are the same page; the local preview serves pages under /content
    const here = normalizePath(window.location.pathname);
    navSections.querySelectorAll('a[href]').forEach((a) => {
      const there = normalizePath(new URL(a.href, window.location).pathname);
      if (there === here) a.setAttribute('aria-current', 'page');
    });
    navSections.querySelectorAll(':scope .default-content-wrapper > ul > li').forEach((navSection) => {
      const subList = navSection.querySelector(':scope > ul');
      if (!subList) return;
      navSection.classList.add('nav-drop');
      // wrap the dropdown label in a button so it is announced as expandable
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-expanded', false);
      [...navSection.childNodes].forEach((node) => {
        if (node !== subList) button.append(node);
      });
      navSection.prepend(button);
      button.addEventListener('click', () => {
        const expanded = button.getAttribute('aria-expanded') === 'true';
        if (isDesktop.matches) {
          button.focus();
          toggleAllNavSections(navSections);
        }
        button.setAttribute('aria-expanded', !expanded);
      });
    });
  }

  // hamburger for mobile
  const hamburger = document.createElement('div');
  hamburger.classList.add('nav-hamburger');
  hamburger.innerHTML = `<button type="button" aria-controls="nav" aria-label="Open navigation">
      <span class="nav-hamburger-icon"></span>
    </button>`;
  hamburger.addEventListener('click', () => toggleMenu(nav, navSections));
  nav.prepend(hamburger);
  nav.setAttribute('aria-expanded', 'false');
  // prevent mobile nav behavior on window resize
  toggleMenu(nav, navSections, isDesktop.matches);
  isDesktop.addEventListener('change', () => toggleMenu(nav, navSections, isDesktop.matches));

  const navWrapper = document.createElement('div');
  navWrapper.className = 'nav-wrapper';
  if (extended) {
    // full-width bar holding the (max-width) main nav, like the utility and sticky bars
    const navBar = document.createElement('div');
    navBar.className = 'nav-bar';
    navBar.append(nav);
    navWrapper.append(navBar);
  } else {
    navWrapper.append(nav);
  }
  if (navUtility) {
    // desktop: bar above the main bar; mobile: footer of the open menu
    const placeUtility = () => {
      if (isDesktop.matches) navWrapper.prepend(navUtility);
      else nav.append(navUtility);
    };
    placeUtility();
    isDesktop.addEventListener('change', placeUtility);
  }
  if (navSticky) {
    navSticky.remove();
    const stickyBar = buildStickyBar(navSticky, nav.querySelector('.nav-tools a[href^="tel:"]'));
    if (stickyBar.children.length) navWrapper.append(stickyBar);
  }
  block.append(navWrapper);
  if (extended) {
    applyHeaderStyle(block.parentElement);
    watchHeaderScroll(block.parentElement);
  }
}
