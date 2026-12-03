/**
 * Fetches the `.plain.html` of a content path (fragments, FAQ topics).
 *
 * On Edge Delivery the path resolves as authored (e.g. /viasatinternet/fragments/faq/about).
 * The local preview serves imported content under /content/..., so when the page itself is
 * served from /content/ and the plain request 404s, the same path is retried under /content.
 * @param {string} path Root-relative content path, without extension
 * @returns {Promise<Response>}
 */
export default async function fetchPlain(path) {
  const resp = await fetch(`${path}.plain.html`);
  if (resp.ok || resp.status !== 404) return resp;
  const prefix = '/content';
  if (window.location.pathname.startsWith(`${prefix}/`) && !path.startsWith(`${prefix}/`)) {
    const local = await fetch(`${prefix}${path}.plain.html`);
    if (local.ok) return local;
  }
  return resp;
}

/** Read the authored fragment without loading its blocks. */
export async function readFragment(path) {
  if (!path || !path.startsWith('/') || path.startsWith('//')) return null;
  const resp = await fetchPlain(path);
  if (!resp.ok) return null;
  const template = document.createElement('template');
  template.innerHTML = await resp.text();
  const base = new URL(path, window.location);
  template.content.querySelectorAll('img[src^="./media_"]').forEach((img) => {
    img.src = new URL(img.getAttribute('src'), base).href;
  });
  template.content.querySelectorAll('source[srcset^="./media_"]').forEach((source) => {
    source.setAttribute('srcset', source.getAttribute('srcset').replace(/(^|,\s*)(\.\/media_[^\s,]+)/g, (match, prefix, url) => (
      prefix + new URL(url, base).href
    )));
  });
  const main = document.createElement('main');
  main.append(template.content);
  return main;
}
