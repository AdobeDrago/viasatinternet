/*
 * Fragment Block
 * Include content on a page as a fragment.
 * https://www.aem.live/developer/block-collection/fragment
 */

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

const pendingFragments = new WeakMap();

function getFragmentPath(block) {
  const link = block.querySelector('a');
  const raw = link ? link.getAttribute('href') : block.textContent.trim();
  if (!raw) return null;
  try {
    return new URL(raw, window.location).pathname;
  } catch {
    return raw;
  }
}

function startFragment(block) {
  if (!pendingFragments.has(block)) {
    const path = getFragmentPath(block);
    pendingFragments.set(
      block,
      path
        ? loadFragment(path).catch((error) => {
          // eslint-disable-next-line no-console
          console.error('Fragment loading failed', error);
          return null;
        })
        : Promise.resolve(null),
    );
  }
  return pendingFragments.get(block);
}

export default async function decorate(block) {
  // Preload sibling fragment blocks in the same section in parallel so
  // loadSection()'s sequential block loop does not create a fetch waterfall.
  const section = block.closest('.section');
  if (section) {
    section.querySelectorAll('.fragment.block').forEach((sibling) => {
      if (sibling !== block && sibling.dataset.blockStatus === 'initialized') {
        startFragment(sibling);
      }
    });
  }
  const fragment = await startFragment(block);
  pendingFragments.delete(block);
  if (fragment) block.replaceChildren(...fragment.childNodes);
}
