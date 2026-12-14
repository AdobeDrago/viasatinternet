# DragoScore evidence

The workflow grades the checked-out `main` commit and its deployed EDS preview. Each run’s `dragoscore.json` records that commit, the route observations, and the evidence for every rating. Open the `dragoscore-visuals` artifact for the screenshots, Pixelmatch diffs, and requested page URLs. The same route uses `/satellite-internet/plans/` on live Viasat and `/satellite-internet/plans` on EDS.

## Checks that need additional evidence

| Check | What the team can provide | How the scorer uses it |
| --- | --- | --- |
| Versioned Drago skill package | Enable the actual Drago plugin in the repository’s `.agents/settings.json` or `.claude/settings.json`. | Level 1 records the enabled plugin ID and file. The scorer looks for a Drago name component in an `enabledPlugins` entry set to `true`. Installation and execution require separate evidence. |
| DA block library availability and insertion | Preview a block sheet at `/library/blocks.json` or `/tools/sidekick/library/blocks.json`. | Level 1 requires a nonempty sheet. Level 2 requires a listing for every implemented block. Authoring and saving a block still requires a separate executable test. |
| DA starter template creation | Preview a starter sheet at `/library/templates.json` or `/tools/sidekick/library/templates.json`. A row can link to a DA editor or content URL for this project. | Level 1 requires a nonempty sheet. Level 2 requires a listing for every implemented template. Creating and saving a new document from a starter still requires a separate executable test. |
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

Run 48852046898 audited `cf36b47` and scored 69.35. All 13 previews responded. Six live pages were available on both viewports, yielding 12 screenshot pairs. The four checks above had no verified evidence in that run. [Run and artifacts](https://github.com/AdobeDrago/viasatinternet/actions/runs/48852046898)

PR #79 also has independent Lighthouse measurements for the Installation branch preview. AEM Code Sync reported performance scores of 100 on mobile and desktop. That report covers one route and measures a different metric from navigation load time. [AEM Code Sync measurements](https://github.com/AdobeDrago/viasatinternet/pull/79#issuecomment-7631121849)
