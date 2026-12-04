/*
 * Fragment Block
 * Include content on a page as a fragment.
 * https://www.aem.live/developer/block-collection/fragment
 */

// eslint-disable-next-line import/no-cycle
import {
  decorateMain,
} from '../../scripts/scripts.js';

import {
  loadSections,
} from '../../scripts/aem.js';
import { readFragment } from '../../scripts/fetch-plain.js';

/**
 * Resolve the header or footer's site from its folder. The default root documents
 * use the page's Viasat branding when present. Local previews may start with /content.
 */
export function getFragmentSite(path) {
  const segments = path.replace(/^\/content(?=\/)/, '').split('/').filter(Boolean);
  if (segments.length > 1) return segments[0];
  if (['nav', 'footer'].includes(segments[0]) && document.body.classList.contains('viasatinternet')) {
    return 'viasatinternet';
  }
  return '';
}

/** Apply the normal block lifecycle to a previously fetched fragment. */
export async function decorateFragment(main) {
  if (!main) return null;
  decorateMain(main);
  await loadSections(main);
  return main;
}

export async function loadFragment(path) {
  return decorateFragment(await readFragment(path));
}

export default async function decorate(block) {
  const link = block.querySelector('a');
  const path = link ? link.getAttribute('href') : block.textContent.trim();
  const fragment = await loadFragment(path);
  if (fragment) block.replaceChildren(...fragment.childNodes);
}
