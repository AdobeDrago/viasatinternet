# DragoScore evidence

The workflow grades the checked-out `main` commit and its deployed EDS preview. Each run’s `dragoscore.json` records that commit, the route observations, and the evidence for every rating. Open the `dragoscore-visuals` artifact for the screenshots, Pixelmatch diffs, and requested page URLs. The same route uses `/satellite-internet/plans/` on live Viasat and `/satellite-internet/plans` on EDS.

## Scoring in version 2

EDS capability earns up to 90 points, page demonstration earns 5 and editorial matching earns 5. Each category averages the fraction earned on its checks. Each check uses its highest implemented level as its maximum. The repository workflow category checks project guidance, executable quality checks and review traceability. Version 1 used a fixed four-level scale, so compare runs using the same rubric version.

The audit grades preview sizing and selector scoping using the EDS site and repository. Live title matches use routes with a desktop reference. Responsive alignment requires both live viewports and compares the H1 position within 80 pixels on each. With no comparable routes, the demonstration checks use their preview-only levels. When no desktop reference is available, the report shows a subtotal out of 95. Partial runs have an asterisk. Pixelmatch results are informational.

The runner opens one live page per route, captures desktop and resizes the same document for mobile. It reuses the browser cache and waits 15 seconds between routes. EDS uses independent page loads per viewport so timings remain comparable. The report records live HTTP errors and continues with the preview checks.

## Evidence sources

| Check | What the team can provide | How the scorer uses it |
| --- | --- | --- |
| Block library coverage | Preview a block sheet at `/library/blocks.json` or `/tools/sidekick/library/blocks.json`. | One point for a nonempty sheet plus the fraction of implemented blocks listed. |
| Template library coverage | Preview a starter sheet at `/library/templates.json` or `/tools/sidekick/library/templates.json`. A row can link to a DA editor or content URL for this project. | One point for a nonempty sheet plus the fraction of implemented templates listed. |
| Measured mobile and desktop performance budget | Agree on maximum preview page-load times and commit them in `tools/lint/dragoscore/load-budget.json`. | Each run measures its own preview loads and compares them with the limits from the audited checkout. |

### Library coverage

The Actions summary and `dragoscore.json` show which code implementations have a verified listing and which are still missing one. The block inventory includes every `blocks/<id>/<id>.js` or `.css` implementation, including header, footer, and variants with their own directories. The template inventory includes named JS, CSS or HTML implementations in `templates/` and named stylesheets selected by the runtime body class or observed page-template metadata.

The audit combines both sheets for each library. It matches a linked document’s exact slug, falling back to its normalized display name. When a linked starter declares template metadata on the EDS preview, those IDs take precedence. For example, the “Product details page” starter declares `viasatinternet`. Duplicate listings count once, and an empty code inventory earns no completeness credit. The JSON includes the checked URLs, statuses and starter observations.

### Page-load budget

The optional JSON file has two positive numeric fields, `desktopMs` and `mobileMs`. Both limits apply to each of the 13 EDS preview routes. Choose them against representative runs. Without a budget the audit still saves `candidate.loadMs` and `mobile.loadMs` for each route and the budget check earns zero.

The measurement is Chromium’s navigation `loadEventEnd` in milliseconds from the start of navigation. It uses one sample per route and viewport on the Actions runner. The mobile viewport uses the same runner and network as desktop. This measures the browser load event and can miss performance changes in content rendered later.

| Level | Evidence from this run against the committed budget |
| --- | --- |
| 1 | At least one route has a valid measurement on both viewports. |
| 2 | Every route has valid measurements on both viewports. |
| 3 | Every route meets the desktop limit, or every route meets the mobile limit. |
| 4 | Every route meets both limits. |

## Example from December 11

Run 48852046898 audited `cf36b47` and scored 69.35. All 13 previews responded. Six live pages were available on both viewports, yielding 12 screenshot pairs. This run used version 1 of the rubric. [Run and artifacts](https://github.com/AdobeDrago/viasatinternet/actions/runs/48852046898)

PR #79 also has independent Lighthouse measurements for the Installation branch preview. AEM Code Sync reported performance scores of 100 on mobile and desktop. That report covers one route and measures a different metric from navigation load time. [AEM Code Sync measurements](https://github.com/AdobeDrago/viasatinternet/pull/79#issuecomment-7631121849)
