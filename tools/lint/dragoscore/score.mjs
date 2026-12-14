import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { catalogCoverage, codeTemplates } from './library.mjs';
import { scoreBlocks } from '../standards-score.mjs';

// The seven original E*TRADE weights total 95. Scale them together to 90 before rounding.
const weights = [10, 20, 20, 20, 15, 5, 5].map((weight) => (90 * weight) / 95);
const round = (value) => Number(value.toFixed(2));
const normalize = (value) => value.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();

function phrases(value) {
  const words = normalize(value).match(/[\p{L}\p{N}]+/gu) || [];
  return new Set(words.slice(2).map((word, i) => [words[i], words[i + 1], word].join(' ')));
}

export function comparePage(reference, candidate) {
  const remaining = candidate.headings.map(normalize);
  const headings = reference.headings.map(normalize).filter(Boolean);
  let headingsMatched = 0;
  headings.forEach((heading) => {
    const index = remaining.indexOf(heading);
    if (index >= 0) {
      remaining.splice(index, 1);
      headingsMatched += 1;
    }
  });
  const source = phrases(reference.text);
  const target = phrases(candidate.text);
  if (!headings.length || !source.size) throw Error('Live page has no comparable headings or phrases');
  return {
    headingsMatched,
    headingsTotal: headings.length,
    phrasesMatched: [...source].filter((phrase) => target.has(phrase)).length,
    phrasesTotal: source.size,
    h1Matches: normalize(reference.h1) === normalize(candidate.h1),
  };
}

// A check can earn only the levels its implementation actually tests.
function check(name, ...levels) {
  return {
    name,
    rating: levels.findLastIndex(Boolean) + 1,
    maximum: levels.length,
    evidence: levels.filter(Boolean),
  };
}

function group(name, weight, checks) {
  const strength = checks.reduce((sum, item) => sum + item.rating / item.maximum, 0)
    / checks.length;
  return {
    name, weight, points: weight * strength, checks,
  };
}

const budgetPath = 'tools/lint/dragoscore/load-budget.json';

function readOptionalJson(root, file) {
  const path = join(root, file);
  if (!existsSync(path)) return undefined;
  const data = readFileSync(path, 'utf8');
  try {
    return JSON.parse(data);
  } catch (error) {
    process.stderr.write(`Ignoring invalid JSON in ${file}. ${error.message}\n`);
    return null;
  }
}

export function performanceBudgetCheck(pages, budget) {
  const name = 'Measured mobile and desktop performance budget';
  const missingBudget = { name, rating: 0, maximum: 4 };
  if (budget === undefined) {
    return { ...missingBudget, evidence: [`No limits configured in ${budgetPath}`] };
  }
  const positive = (n) => Number.isFinite(n) && n > 0;
  if (!positive(budget?.desktopMs) || !positive(budget?.mobileMs)) {
    return { ...missingBudget, evidence: [`${budgetPath} requires positive desktopMs and mobileMs limits`] };
  }
  const measured = pages.filter((p) => positive(p.candidate.loadMs) && positive(p.mobile.loadMs));
  const allMeasured = measured.length > 0 && measured.length === pages.length;
  const desktop = measured.filter((p) => p.candidate.loadMs <= budget.desktopMs).length;
  const mobile = measured.filter((p) => p.mobile.loadMs <= budget.mobileMs).length;
  return check(
    name,
    measured.length && `${measured.length}/${pages.length} preview routes measured against ${budgetPath} (${budget.desktopMs} ms desktop, ${budget.mobileMs} ms mobile)`,
    allMeasured && `Measured every route on both viewports. ${desktop} desktop and ${mobile} mobile routes met the budget`,
    allMeasured && (desktop === pages.length || mobile === pages.length) && 'Every route meets the budget on at least one common viewport',
    allMeasured && desktop === pages.length && mobile === pages.length && 'Every route meets both load budgets',
  );
}

function libraryCheck(name, sheets, coverage) {
  const sources = sheets.filter((sheet) => sheet.entries > 0)
    .map((sheet) => `${sheet.entries} nonempty library rows at ${sheet.url}`);
  const evidence = sources.length ? [sources.join(' and ')] : [];
  let rating = sources.length ? 1 : 0;
  if (rating && coverage.total > 0) {
    rating += coverage.listed.length / coverage.total;
    evidence.push(`${coverage.listed.length}/${coverage.total} implementations listed`);
  }
  return {
    name, rating: round(rating), maximum: 2, evidence,
  };
}

export function scoreAudit(root, pages, qualityPassed, { blocks = [], templates = [] } = {}) {
  const has = (file) => existsSync(join(root, file));
  const source = (file) => (has(file) ? readFileSync(join(root, file), 'utf8') : '');
  const script = source('scripts/scripts.js');
  const files = readdirSync(join(root, 'blocks'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  const modules = files.filter((name) => has(`blocks/${name}/${name}.js`));
  const blockIds = files.filter((name) => modules.includes(name) || has(`blocks/${name}/${name}.css`));
  const libraryCoverage = {
    blocks: catalogCoverage(blockIds, blocks),
    templates: catalogCoverage(codeTemplates(root, script, pages), templates),
  };
  const contracts = modules.filter((name) => has(`blocks/${name}/README.md`) && has(`blocks/${name}/metadata.json`));
  const { rules } = scoreBlocks(root);
  const clean = (rule) => rules.some((r) => (
    r.rule === rule && r.total > 0 && r.passing === r.total
  ));
  const { length: total } = pages;
  const count = (test) => pages.filter(test).length;
  const hits = (test) => new Set(pages.flatMap(({ candidate }) => [...new Set(test(candidate))])
    .filter((val, i, values) => values.indexOf(val) !== i)).size;
  const reused = hits((p) => p.blocks.filter((b) => modules.includes(b)));
  const variants = hits((p) => p.variants);
  const rendered = new Set(pages.flatMap((p) => p.candidate.blocks)).size;
  const themed = count(({ candidate: p }) => p.template && p.styles.includes('/styles/viasatinternet.css'));
  const shells = count(({ candidate: p }) => p.nav && p.footer);
  const fits = count(({ mobile: p }) => p.fits);
  const desktop = count((p) => p.reference);
  const mobile = count((p) => p.liveMobile);
  const paired = count((p) => p.reference && p.liveMobile);
  const recorded = count((p) => (p.reference || p.unavailable?.desktop)
    && (p.liveMobile || p.unavailable?.mobile));
  const titles = count((p) => p.editorial?.h1Matches);
  const closeTop = (a, b) => a !== null && b !== null && Math.abs(a - b) <= 80;
  const aligned = count((p) => p.reference && p.liveMobile
    && closeTop(p.mobile.h1Top, p.liveMobile.h1Top)
    && closeTop(p.reference.h1Top, p.candidate.h1Top));
  const forms = count((p) => p.candidate.forms);
  const validated = count((p) => p.mobile.blankRejected);
  const orders = count((p) => p.candidate.orderLink);
  const faqKeyboard = pages.some((p) => p.mobile.faqOpens);
  const planKeyboard = pages.some((p) => p.mobile.planChanges);
  const faqData = pages.some((p) => p.candidate.faq > 0 && p.candidate.faqSchema);
  const controls = pages.some((p) => p.candidate.faq) && pages.some((p) => p.mobile.tables);
  const links = count((p) => p.candidate.links > 0 && p.candidate.legacyLinks === 0);
  const delayed = script.includes('await loadLazy(document)') && script.includes('loadDelayed();')
    && script.includes("import('./consent-check.js')");
  const eager = script.includes('loadSection(') && script.includes('waitForFirstImage');
  const lazy = script.includes('loadSections(') && script.includes('lazy-styles.css');
  const demonstrable = (n, detail) => n > 0 && `${n}/${total} routes ${detail}`;
  const groups = [
    group('Repository workflow and review', weights[0], [
      check(
        'Repository guidance and architecture',
        has('AGENTS.md') && 'Repository guidance',
        modules.length > 0 && has('scripts/aem.js') && 'EDS runtime and block modules',
        has('AGENTS.md') && has('tools/lint/project-checks.mjs') && qualityPassed && 'Documented boundaries and passing project checks',
      ),
      check(
        'Executable quality workflow',
        has('.github/workflows/main.yaml') && 'Code checks configured',
        has('tools/lint/project-checks.mjs') && 'Project lint present',
        qualityPassed && 'npm run check passed on the audited checkout',
      ),
      check(
        'Requirements and review traceability',
        has('import-work/ledger.md') && 'Import ledger',
        has('import-work/gate/home.json') && 'Homepage acceptance evidence',
        contracts.length > 0 && has('.github/pull_request_template.md') && `${contracts.length} authoring contracts and PR review template`,
      ),
    ]),
    group('Reusable blocks and block library', weights[1], [
      check(
        'Native block implementations',
        modules.length > 0 && `${modules.length} native modules`,
        rendered > 0 && `${rendered} rendered block types`,
        reused > 0 && `${reused} native types on multiple routes`,
        controls && faqKeyboard && planKeyboard && reused > 0 && 'Reused blocks and both specialist controls exercised',
      ),
      check(
        'Variants and composition reuse',
        rendered > 0 && 'Rendered blocks',
        reused > 0 && 'Repeated native block types',
        variants > 0 && `${variants} repeated authored block variants`,
      ),
      check(
        'Documented authoring contracts',
        has('docs/index.html') && 'Author handoff',
        contracts.length > 0 && `${contracts.length} README and metadata pairs`,
        contracts.some((b) => pages.some((p) => p.candidate.blocks.includes(b))) && 'Documented block renders',
        contracts.some((b) => count((p) => p.candidate.blocks.includes(b)) >= 2 && source(`blocks/${b}/README.md`).includes('## Authoring')) && 'Documented authoring contract exercised across routes',
      ),
      libraryCheck('Block library coverage', blocks, libraryCoverage.blocks),
    ]),
    group('Templates and content modeling', weights[2], [
      check(
        'Repeatable page pattern models',
        has('import-work/pages.json') && 'Imported model',
        rendered > 0 && 'Rendered page composition',
        reused > 0 && themed > 1 && 'Repeated block types and themed routes',
      ),
      check(
        'Section and metadata authoring',
        has('import-work/pages.json') && 'Page model',
        script.includes('decorateSectionMetadata') && 'Section metadata decorator',
        demonstrable(themed, 'load their authored template theme'),
        themed === total && contracts.length > 0 && 'Template verified across scope with block metadata',
      ),
      check(
        'Portable composition and shared content',
        has('blocks/fragment/fragment.js') && 'Fragment module',
        demonstrable(shells, 'render shared header and footer'),
        faqData && shells > 1 && 'Shared chrome and composed FAQ content',
      ),
      libraryCheck('Template library coverage', templates, libraryCoverage.templates),
    ]),
    group('Style system and design standards', weights[3], [
      check(
        'Shared style foundation',
        has('styles/styles.css') && 'Base stylesheet',
        has('styles/brand.css') && 'Brand stylesheet',
        demonstrable(themed, 'load the theme'),
        themed === total && 'Authored theme loaded on every route',
      ),
      check(
        'Theme and author-selectable variants',
        themed > 0 && 'Theme rendered',
        rendered > 0 && themed > 0 && 'Themed blocks rendered',
        variants > 0 && contracts.length > 0 && 'Documented blocks and repeated rendered variants',
      ),
      check(
        'Sizing and component ownership',
        has('styles/styles.css') && 'Base styles',
        demonstrable(fits, 'fit 390px'),
        fits === total && clean('block-scope') && 'All routes fit and all applicable blocks pass selector scoping',
        fits === total && clean('rem-sizing') && clean('block-scope') && 'All routes fit mobile and scoped sizing rules pass',
      ),
      check(
        'Semantic colors',
        has('.stylelintrc.json') && 'Stylelint configuration',
        has('styles/brand.css') && 'Brand style definitions',
        clean('no-hardcoded-color') && 'All applicable blocks pass token color checks',
      ),
    ]),
    group('Custom implementations and author tools', weights[4], [
      check(
        'Availability interaction',
        has('scripts/address-lookup.js') && 'Lookup helper',
        demonstrable(forms, 'render an address form'),
        validated > 0 && 'Keyboard submit rejects a blank address',
      ),
      check(
        'FAQ and plan comparison controls',
        has('blocks/accordion-faq/accordion-faq.js') && 'FAQ implementation',
        controls && 'FAQ and plan controls rendered',
        (faqKeyboard || planKeyboard) && 'Keyboard interaction verified',
        faqKeyboard && planKeyboard && 'FAQ expands and plan selection changes with Enter',
      ),
      check(
        'Customer navigation and story components',
        has('blocks/header/header.js') && 'Header module',
        demonstrable(shells, 'render navigable chrome'),
        shells === total && pages.some((p) => p.candidate.blocks.some((b) => b.startsWith('carousel'))) && 'Sitewide chrome and rendered carousel',
      ),
      check(
        'Reusable data and authoring utilities',
        has('import-work/postbuild.py') && 'Importer tooling',
        has('scripts/fetch-plain.js') && 'Shared content loader',
        faqData && forms > 1 && 'Structured FAQ and shared address UI exercised',
      ),
    ]),
    group('Prototype integrations and boundaries', weights[5], [
      check(
        'Availability handoff contract',
        has('scripts/address-lookup.js') && 'Address helper',
        demonstrable(orders, 'declare an HTTPS buy.viasat.com destination'),
        orders > 0 && validated > 0 && 'Order destination and blank-input boundary verified',
      ),
      check(
        'Shared data delivery',
        has('scripts/fetch-plain.js') && 'Shared content loader',
        demonstrable(shells, 'load shared regions'),
        faqData && controls && 'FAQ data and plan tables rendered',
      ),
      check(
        'Consent and tracking boundary',
        has('scripts/consent-check.js') && 'Consent module',
        delayed && source('scripts/consent-check.js').includes("import('./consented.js')") && 'Delayed loader gates the consented module',
      ),
      check(
        'Public navigation and handoffs',
        total > 0 && 'Reachable root preview pages',
        demonstrable(links, 'have links free of legacy and author-app destinations'),
        links === total && shells === total && 'Shared chrome and clean destinations across scope',
      ),
    ]),
    group('Performance architecture and proof', weights[6], [
      check(
        'Eager first section and hero media',
        eager && 'First-section loading',
        eager && themed > 0 && 'Eager architecture and rendered theme',
        eager && pages.some((p) => p.candidate.eagerImage) && 'Eager image observed in rendered main',
      ),
      check(
        'Below-fold loading',
        lazy && 'Lazy phase',
        lazy && pages.some((p) => p.candidate.styles.includes('/styles/lazy-styles.css')) && 'Lazy stylesheet delivered',
        lazy && pages.some((p) => p.candidate.lazyImages > 0) && 'Lazy images observed',
      ),
      check('Delayed third-party loading', has('scripts/consented.js') && 'Consented module', delayed && 'Consent import follows lazy phase'),
      performanceBudgetCheck(pages, readOptionalJson(root, budgetPath)),
    ]),
    group('Page demonstration and accessibility', 5, [
      check(
        'Scoped page availability',
        total > 0 && 'All required routes respond',
        ...(desktop ? [
          titles > 0 && `${titles}/${desktop} available live H1s match`,
          titles > desktop / 2 && 'Majority of compared titles match',
          titles === desktop && 'All compared titles match',
        ] : []),
      ),
      check(
        'Matched responsive evidence',
        total > 0 && 'Both viewports captured',
        demonstrable(fits, 'fit mobile'),
        ...(paired ? [
          fits === total && aligned > paired / 2 && `${aligned}/${paired} compared routes align within 80px on both viewports`,
          fits === total && aligned === paired && 'All compared routes align on both viewports',
        ] : []),
      ),
      check(
        'Keyboard and accessibility checks',
        controls && 'Interactive controls present',
        (faqKeyboard || planKeyboard) && 'Keyboard operation verified',
        faqKeyboard && planKeyboard && validated > 0 && 'FAQ, plan selector and form validation exercised',
      ),
      check(
        'Retest and reproducibility',
        total > 0 && 'Route manifest executed',
        pages.every((p) => p.candidate.status === 200 && p.candidate.url) && 'Preview responses and final URLs retained',
        pages.every((p) => p.mobile.status === 200 && p.mobile.url) && 'Mobile preview responses and final URLs retained',
        recorded === total && 'Each live comparison recorded a result or a reason for unavailability',
      ),
    ]),
  ];
  const sum = (field) => pages.reduce((n, page) => n + (page.editorial?.[field] ?? 0), 0);
  const editorial = {
    headingsMatched: sum('headingsMatched'),
    headingsTotal: sum('headingsTotal'),
    phrasesMatched: sum('phrasesMatched'),
    phrasesTotal: sum('phrasesTotal'),
  };
  const wording = desktop ? 2 * (editorial.headingsMatched / editorial.headingsTotal)
    + 3 * (editorial.phrasesMatched / editorial.phrasesTotal) : null;
  const eds = groups.slice(0, 7).reduce((n, item) => n + item.points, 0);
  const demo = groups[7].points;
  const score = round(eds + demo + (wording ?? 0));
  const scoreMaximum = desktop ? 100 : 95;
  const partial = paired < total;
  return {
    score,
    scoreMaximum,
    badgeMessage: `${Math.round(score)}/${scoreMaximum}${partial ? '*' : ''}`,
    coverage: { desktop, mobile, total },
    libraryCoverage,
    edsCapability: round(eds),
    pageDemonstration: round(demo),
    editorialMatching: wording === null ? null : round(wording),
    editorial,
    categories: groups.map((g) => ({ ...g, weight: round(g.weight), points: round(g.points) })),
  };
}
