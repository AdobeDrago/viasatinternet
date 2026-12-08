import assert from 'node:assert/strict';
import test from 'node:test';
import { routes } from './browser.mjs';
import buildReport from './run.mjs';
import { comparePage } from './score.mjs';

function sample() {
  return {
    h1: 'Satellite internet',
    headings: ['Satellite internet', 'Available plans'],
    text: 'Satellite internet plans are available today.',
    h1Top: 40,
    fits: true,
    links: 2,
    legacyLinks: 0,
    blocks: [],
    variants: [],
    styles: [],
    forms: 0,
    faq: 0,
    tables: 0,
  };
}

function observations() {
  return routes.map((route) => ({
    route, reference: sample(), candidate: sample(), liveMobile: sample(), mobile: sample(),
  }));
}

test('editorial comparison normalizes headings, counts duplicates once per occurrence and compares unique trigrams', () => {
  const reference = { ...sample(), headings: ['Plans', 'PLANS', 'Viasat   Voice'], text: 'a b c a b c' };
  const preview = { ...sample(), headings: ['plans', 'Viasat Voice'], text: 'A B C' };
  assert.deepEqual(comparePage(reference, preview), {
    headingsMatched: 2, headingsTotal: 3, phrasesMatched: 1, phrasesTotal: 3, h1Matches: true,
  });
  assert.throws(() => comparePage({ ...reference, text: ' ' }, preview), /no comparable/);
});

test('a missing or duplicate route cannot produce a score', () => {
  const pages = observations();
  assert.throws(() => buildReport('.', pages.slice(1), true, {}), /13 root routes/);
  pages.splice(0, 1, pages[1]);
  assert.throws(() => buildReport('.', pages, true, {}), /13 root routes/);
});

test('score changes with measured behavior and wording using the 90/5/5 weights', () => {
  const pages = observations();
  const before = buildReport('.', pages, false, {});
  assert.equal(before.categories.flatMap((g) => g.checks).length, 32);
  assert.equal(before.editorialMatching, 5);
  assert.equal(before.categories[1].checks[3].rating, 0);
  assert.ok(before.edsCapability <= 90 && before.pageDemonstration <= 5);
  assert.ok(Math.abs(before.score - before.edsCapability - before.pageDemonstration - 5) < 0.02);
  pages.forEach((page) => {
    page.candidate.headings = ['Unrelated'];
    page.candidate.text = 'different promotional copy';
  });
  const wording = buildReport('.', pages, false, {});
  assert.equal(wording.editorialMatching, 0);
  assert.equal(Number((before.score - wording.score).toFixed(2)), 5);
  const faq = pages.find((p) => p.route.endsWith('/faq'));
  faq.mobile.faqOpens = true;
  const plans = pages.find((p) => p.route.endsWith('/plans'));
  plans.mobile.planChanges = true;
  const after = buildReport('.', pages, true, {});
  assert.ok(after.edsCapability > wording.edsCapability);
  assert.ok(after.pageDemonstration > wording.pageDemonstration);
  assert.equal(after.categories[4].checks[1].rating, 4);
  assert.ok(!('text' in after.routes[0].reference));
});
