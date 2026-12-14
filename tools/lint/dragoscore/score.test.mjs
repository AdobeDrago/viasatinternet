import assert from 'node:assert/strict';
import test from 'node:test';
import { routes } from './browser.mjs';
import buildReport from './run.mjs';
import { comparePage, performanceBudgetCheck } from './score.mjs';
import renderSummary from './summary.mjs';

function sample() {
  return {
    h1: 'Satellite internet',
    status: 200,
    url: 'https://example.org/',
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

test('budget credit uses the measured route pairs and the limits for each viewport', () => {
  const budget = { desktopMs: 500, mobileMs: 800 };
  const pair = (desktopMs, mobileMs) => ({
    candidate: { loadMs: desktopMs }, mobile: { loadMs: mobileMs },
  });
  const rate = (...pages) => performanceBudgetCheck(pages, budget).rating;
  assert.equal(performanceBudgetCheck([pair(100, 100)], undefined).rating, 0);
  const invalid = performanceBudgetCheck([], { desktopMs: -2 });
  assert.equal(invalid.rating, 0);
  assert.match(invalid.evidence[0], /load-budget.json/);
  assert.equal(rate(pair(null, 500), pair(100, 0)), 0);
  assert.equal(rate(pair(200, 700), pair(200, null)), 1);
  assert.equal(rate(pair(501, 800), pair(500, 801)), 2);
  assert.equal(rate(pair(500, 801), pair(499, 800)), 3);
  assert.equal(rate(pair(501, 800), pair(499, 800)), 3);
  assert.equal(rate(pair(500, 800), pair(499, 799)), 4);
});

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

test('two preview libraries still earn a single availability level and retain both observations', () => {
  const libraries = ['/library/blocks.json', '/tools/sidekick/library/blocks.json']
    .map((url) => ({ url, status: 200, entries: 2 }));
  const report = buildReport('.', observations(), true, { commit: 'feedcafe' }, { blocks: libraries });
  assert.deepEqual(report.blockLibraries, libraries);
  assert.equal(report.categories[1].checks[3].rating, 1);
  assert.ok(report.categories[1].checks[3].evidence[0].includes(libraries[1].url));
});

test('run summary shows the score, evidence and route comparisons from this audit', () => {
  const report = buildReport('.', observations(), true, { commit: '0123456789abcdef', scorerCommit: 'feedcafe' });
  const summary = renderSummary(report);
  assert.equal(report.badgeMessage, `${Math.round(report.score)}/100`);
  assert.ok(summary.includes(`## DragoScore ${report.score}/100`));
  assert.ok(summary.includes('main@0123456789ab'));
  assert.ok(summary.includes('/blob/feedcafe/tools/lint/dragoscore/EVIDENCE.md'));
  assert.ok(summary.includes(`| EDS capability | ${report.edsCapability} | 90 |`));
  report.categories.forEach(({
    name, points, weight, checks,
  }) => {
    assert.ok(summary.includes(`${name} (${points}/${weight} points)`));
    checks.forEach((check) => {
      assert.ok(summary.includes(`| ${check.name} | ${check.rating}/${check.maximum} |`));
      check.evidence.forEach((item) => assert.ok(summary.includes(item)));
    });
  });
  assert.ok(summary.includes('| Block library coverage | 0/2 | No verified evidence |'));
  routes.forEach((route) => assert.ok(summary.includes(`| \`${route}\` | 2/2 | 4/4 |`)));
  assert.ok(summary.includes('| **Compared routes** | 26/26 | 52/52 |'));
});

test('live denials preserve all preview routes and use only measured editorial evidence', () => {
  const pages = observations();
  pages.slice(1).forEach((p) => { p.reference = null; });
  pages.forEach((p) => { p.liveMobile = null; });
  const report = buildReport('.', pages, true, { commit: '0123456789abcdef' });
  assert.deepEqual(report.coverage, { desktop: 1, mobile: 0, total: 13 });
  assert.equal(report.editorialMatching, 5);
  assert.equal(report.editorial.headingsTotal, 2);
  assert.equal(report.routes[1].editorial, null);
  assert.equal(report.routes.length, 13);
  assert.equal(report.categories[7].checks[0].rating, 4);
  assert.ok(report.categories[7].checks[0].evidence.includes('1/1 available live H1s match'));
  assert.equal(report.edsCapability, buildReport('.', observations(), true, {}).edsCapability);
  assert.equal(report.badgeMessage, `${Math.round(report.score)}/100*`);
  assert.ok(renderSummary(report).includes('The `*` on the badge'));
  assert.match(renderSummary(report), /1\/13 desktop and 0\/13 mobile/);

  pages[0].reference = null;
  const blocked = buildReport('.', pages, true, { commit: '0123456789abcdef' });
  assert.equal(blocked.editorialMatching, null);
  assert.equal(blocked.scoreMaximum, 95);
  assert.ok(Number.isFinite(blocked.score));
  assert.equal(blocked.badgeMessage, `${Math.round(blocked.score)}/95*`);
  assert.match(renderSummary(blocked), /Editorial matching \| Unavailable/);
});

test('every check has an attainable denominator and workflow scoring excludes skill settings', () => {
  const report = buildReport('.', observations(), true, {});
  assert.equal(report.categories[0].checks.length, 3);
  assert.doesNotMatch(JSON.stringify(report.categories), /skill/i);
  assert.equal(report.categories[0].points, report.categories[0].weight);
  report.categories.forEach((group) => {
    group.checks.forEach(({ maximum, rating }) => {
      assert.ok(maximum > 0 && maximum <= 4 && rating >= 0 && rating <= maximum);
    });
    const earned = group.checks.reduce((sum, c) => sum + c.rating / c.maximum, 0);
    assert.ok(Math.abs(group.points - group.weight * (earned / group.checks.length)) < 0.01);
  });
});

test('live denials affect coverage while real title and layout mismatches cost points', () => {
  const pages = observations();
  const full = buildReport('.', pages, true, {});
  pages.slice(5).forEach((page) => {
    page.reference = null;
    page.liveMobile = null;
    page.unavailable = { desktop: 'HTTP 403', mobile: 'HTTP 403' };
  });
  const partial = buildReport('.', pages, true, { commit: 'abcd' });
  assert.equal(partial.pageDemonstration, full.pageDemonstration);
  assert.equal(partial.edsCapability, full.edsCapability);
  assert.equal(partial.editorialMatching, full.editorialMatching);
  assert.ok(renderSummary(partial).includes('HTTP 403'));
  pages[0].candidate.h1 = 'Unrelated';
  pages[0].mobile.h1Top = 400;
  const mismatched = buildReport('.', pages, true, {});
  assert.ok(mismatched.pageDemonstration < partial.pageDemonstration);
  assert.equal(mismatched.edsCapability, partial.edsCapability);
});

test('score changes with measured behavior and wording using the 90/5/5 weights', () => {
  const pages = observations();
  const before = buildReport('.', pages, false, {});
  assert.equal(before.categories.flatMap((g) => g.checks).length, 31);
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
