export default function renderSummary(report) {
  const {
    branch, commit, categories, routes, editorial, coverage,
  } = report;
  const lines = [
    `## DragoScore ${report.score}/${report.scoreMaximum}`,
    '',
    `Audited \`${branch}@${commit.slice(0, 12)}\` across ${routes.length} preview routes. Live comparisons completed on ${coverage.desktop}/${coverage.total} desktop and ${coverage.mobile}/${coverage.total} mobile routes.`,
    ...(coverage.desktop < coverage.total || coverage.mobile < coverage.total
      ? ['The `*` on the badge means some live comparisons were unavailable.'] : []),
    ...(report.editorialMatching === null ? ['The 5 editorial points are unavailable. The subtotal covers EDS capability and page demonstration.'] : []),
    '',
    '| Component | Points earned | Available |',
    '| --- | ---: | ---: |',
    `| EDS capability | ${report.edsCapability} | 90 |`,
    `| Page demonstration | ${report.pageDemonstration} | 5 |`,
    `| Editorial matching | ${report.editorialMatching ?? 'Unavailable'} | 5 |`,
    '',
    '### Category scores',
    '',
    'Expand a category to see the evidence for each rating. Each check earns its highest verified level on a scale of 0–4.',
    '',
  ];
  categories.forEach((category) => {
    lines.push(
      `<details><summary>${category.name} (${category.points}/${category.weight} points)</summary>`,
      '',
      '| Check | Rating | Evidence |',
      '| --- | ---: | --- |',
    );
    category.checks.forEach(({ name, rating, evidence }) => {
      lines.push(`| ${name} | ${rating}/4 | ${evidence.join(' · ') || 'No verified evidence'} |`);
    });
    lines.push('', '</details>', '');
  });
  lines.push(
    '### Editorial matching by route',
    '',
    'Editorial matching uses the desktop routes with a live reference. Matching headings account for 2 points and matching three-word phrases account for 3.',
    '',
    '| Route | Live H1/H2 headings matched | Live phrases matched |',
    '| --- | ---: | ---: |',
    ...routes.map(({ route, editorial: page }) => (page
      ? `| \`${route}\` | ${page.headingsMatched}/${page.headingsTotal} | ${page.phrasesMatched}/${page.phrasesTotal} |`
      : `| \`${route}\` | Unavailable | Unavailable |`)),
    ...(coverage.desktop ? [`| **Compared routes** | ${editorial.headingsMatched}/${editorial.headingsTotal} | ${editorial.phrasesMatched}/${editorial.phrasesTotal} |`] : []),
    '',
  );
  return lines.join('\n');
}
