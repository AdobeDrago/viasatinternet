export default function renderSummary(report) {
  const {
    branch, commit, categories, routes, editorial,
  } = report;
  const lines = [
    `## DragoScore ${report.score}/100`,
    '',
    `Audited \`${branch}@${commit.slice(0, 12)}\` across ${routes.length} routes.`,
    '',
    '| Component | Points earned | Available |',
    '| --- | ---: | ---: |',
    `| EDS capability | ${report.edsCapability} | 90 |`,
    `| Page demonstration | ${report.pageDemonstration} | 5 |`,
    `| Editorial matching | ${report.editorialMatching} | 5 |`,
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
    'Each preview is compared with the corresponding live page. Matching headings account for 2 points and matching three-word phrases account for 3.',
    '',
    '| Route | Live H1/H2 headings matched | Live phrases matched |',
    '| --- | ---: | ---: |',
    ...routes.map(({ route, editorial: page }) => (
      `| \`${route}\` | ${page.headingsMatched}/${page.headingsTotal} | ${page.phrasesMatched}/${page.phrasesTotal} |`
    )),
    `| **All routes** | ${editorial.headingsMatched}/${editorial.headingsTotal} | ${editorial.phrasesMatched}/${editorial.phrasesTotal} |`,
    '',
  );
  return lines.join('\n');
}
