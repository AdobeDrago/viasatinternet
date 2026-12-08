# Viasat Internet

[![Code checks](https://img.shields.io/github/actions/workflow/status/AdobeDrago/viasatinternet/main.yaml?branch=main&label=code%20checks&style=for-the-badge)](https://github.com/AdobeDrago/viasatinternet/actions/workflows/main.yaml)
[![Drago standards](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FAdobeDrago%2Fviasatinternet%2Fbadges%2Fstandards.json&style=for-the-badge)](https://github.com/AdobeDrago/viasatinternet/actions/workflows/main.yaml?query=branch%3Amain)
[![DragoScore for the last completed main audit](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FAdobeDrago%2Fviasatinternet%2Fdragoscore-results%2Fdragoscore.json&query=%24.score&suffix=%2F100&label=DragoScore%20%C2%B7%20main%20audit&color=blue&style=for-the-badge)](https://github.com/AdobeDrago/viasatinternet/blob/dragoscore-results/dragoscore.json)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow?style=for-the-badge)](https://www.conventionalcommits.org/en/v1.0.0/)

Viasat Internet site on AEM Edge Delivery Services, authored in DA.

The [DragoScore workflow](.github/workflows/dragoscore.yml) audits `main` on pushes to `main` and `dragoscore-badge`. Once on the default branch it also runs daily for content changes and supports manual runs. Click the badge for the audited commit, date, 13 root routes, browser observations and ratings for each check. The first successful run creates the badge. Failed runs preserve the last completed result.

The automated rubric assigns 90 points to EDS capability, 5 to page demonstration and 5 to editorial matching. The seven EDS categories retain their relative weights. Each category and the demonstration score use four checks rated 0–4 by the [scoring rules](tools/lint/dragoscore/score.mjs). A check earns its highest evidenced level. DA block-library insertion, DA starter creation and a measured performance budget currently earn zero because the runner lacks evidence for those checks. The editorial score compares visible desktop H1/H2 labels (2 points) and distinct three-word phrases within each matched page (3 points). Desktop and mobile comparisons use 1440 × 900 and 390 × 844 viewports.

To reproduce a run, install the scorer dependencies with `npm ci` and Chromium with `npx playwright-core install chromium --only-shell`. Run `npm ci --ignore-scripts` in the clean, up-to-date main checkout being audited, then run `npm run dragoscore -- /path/to/main /tmp/dragoscore.json` from the scorer checkout.

## Environments
- Preview: https://main--viasatinternet--AdobeDrago.aem.page/
- Live: https://main--viasatinternet--AdobeDrago.aem.live/

## Documentation

Before using the aem-boilerplate, we recommend you to go through the documentation on https://www.aem.live/docs/ and more specifically:
1. [Developer Tutorial](https://www.aem.live/developer/tutorial)
2. [The Anatomy of a Project](https://www.aem.live/developer/anatomy-of-a-project)
3. [Web Performance](https://www.aem.live/developer/keeping-it-100)
4. [Markup, Sections, Blocks, and Auto Blocking](https://www.aem.live/developer/markup-sections-blocks)

## Installation

```sh
npm i
```

## Code checks

`npm i` also installs git hooks ([husky](https://typicode.github.io/husky/)). They run on every commit, and CI runs the same checks on every push and pull request.

| When | Check | Blocks? |
| --- | --- | --- |
| `git commit` | ESLint and stylelint on staged files, zero warnings | yes |
| `git commit` | Project checks: `scripts/aem.js` unchanged, no merge markers, devDependencies only, no `.DS_Store`/`.env`/`node_modules` | yes |
| `git commit` | Commit message follows [Conventional Commits](https://www.conventionalcommits.org/), subject 72 characters max | yes |
| `git checkout` | Sets `.github/.gitmessage` as your commit template (unless you have a global one) | no |
| Pull request | Title follows Conventional Commits, since squash merges use it as the commit on `main` (72 characters max, including ` (#NN)`) | yes |
| Pull request | Description links the branch preview, `https://{branch}--viasatinternet--adobedrago.aem.page/{path}` | yes |
| CI | **Drago standards report**: grades every block against the Drago EDS standards and posts it on the run's summary page; `main` updates the badge | no |

```sh
npm run lint        # everything the commit hook and CI check
npm run standards   # the graded standards report, locally
```

**Intentional exceptions.** For the standards report, add a comment with a reason on the line or the line above: `/* drago-allow no-hardcoded-color -- logo color is fixed by the brand guide */` (CSS) or `// drago-allow js-import-extensions -- remote module` (JS). For ESLint, use `// eslint-disable-next-line <rule> -- reason`. To skip the local hooks once, `git commit --no-verify`; CI still runs every check.

## Local development

1. Create a new repository based on the `aem-boilerplate` template
1. Add the [AEM Code Sync GitHub App](https://github.com/apps/aem-code-sync) to the repository
1. Install the [AEM CLI](https://github.com/adobe/helix-cli): `npm install -g @adobe/aem-cli`
1. Start AEM Proxy: `aem up` (opens your browser at `http://localhost:3000`)
1. Open the `viasatinternet` directory in your favorite IDE and start coding :)
