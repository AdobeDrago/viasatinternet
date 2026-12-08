/* global document, window -- screenshot preparation runs in Chromium. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { chromium } from 'playwright-core';
import {
  live, loadPage, preview, routes, sizes,
} from './browser.mjs';
import { verifyRuntime } from './run.mjs';

const threshold = 0.1;

export function compareScreenshots(before, after) {
  const a = PNG.sync.read(before);
  const b = PNG.sync.read(after);
  if (a.width !== b.width) throw Error('Live and preview must have the same capture width');
  const { width } = a;
  const height = Math.max(a.height, b.height);
  const overlap = Math.min(a.height, b.height);
  const bytes = width * overlap * 4;
  const diff = new PNG({ width, height });
  const highlight = [255, 0, 128];
  const differences = pixelmatch(
    a.data.subarray(0, bytes),
    b.data.subarray(0, bytes),
    diff.data.subarray(0, bytes),
    width,
    overlap,
    { threshold, diffColor: highlight },
  );
  // Rows present on only one site count in full, including white space.
  diff.data.fill(Buffer.from([...highlight, 255]), bytes);
  const totalPixels = width * height;
  const changedPixels = differences + (height - overlap) * width;
  return {
    image: PNG.sync.write(diff),
    width,
    liveHeight: a.height,
    previewHeight: b.height,
    changedPixels,
    totalPixels,
    changedPercent: Number(((100 * changedPixels) / totalPixels).toFixed(2)),
  };
}

export async function capturePage(browser, base, route, viewport) {
  const page = await browser.newPage({
    viewport, deviceScaleFactor: 1, reducedMotion: 'reduce', colorScheme: 'light', locale: 'en-US',
  });
  try {
    await loadPage(page, base, route);
    // Visit each viewport to activate lazy media, then restore the top before capture.
    const height = await page.evaluate(async () => {
      const root = document.documentElement;
      const images = new Set();
      const checkHeight = () => {
        if (root.scrollHeight > 30000 || root.scrollHeight * window.innerWidth > 24000000) {
          throw Error('Page exceeds the full-page image size limit');
        }
      };
      for (let y = 0; y < root.scrollHeight; y += window.innerHeight) {
        checkHeight();
        window.scrollTo({ top: y, behavior: 'instant' });
        // eslint-disable-next-line no-await-in-loop
        await new Promise((done) => { setTimeout(done, 100); });
        Array.from(document.images).forEach((img) => {
          const rect = img.getBoundingClientRect();
          if (img.currentSrc && rect.width && rect.bottom > 0 && rect.top < window.innerHeight
            && rect.right > 0 && rect.left < window.innerWidth) images.add(img);
        });
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
      await Promise.race([
        Promise.all([...images].map((img) => img.decode().catch(() => {}))),
        new Promise((_, reject) => {
          setTimeout(() => reject(Error('Timed out decoding page images')), 20000);
        }),
      ]);
      await document.fonts.ready;
      document.querySelectorAll('video').forEach((video) => video.pause());
      checkHeight();
      return root.scrollHeight;
    });
    return await page.screenshot({
      fullPage: true,
      clip: {
        x: 0, y: 0, width: viewport.width, height,
      },
      animations: 'disabled',
      caret: 'hide',
      timeout: 30000,
    });
  } finally {
    await page.close();
  }
}

const method = 'Full-page screenshots are aligned at the top. Pink marks changed pixels, including rows present on only one site. Pixelmatch uses a 0.1 threshold and ignores anti-aliasing differences.';

async function writeReports(output, audit, comparisons) {
  await writeFile(join(output, 'comparisons.json'), `${JSON.stringify({
    commit: audit.commit,
    workflowRun: audit.workflowRun,
    reference: live,
    preview,
    viewports: sizes,
    threshold,
    comparisons,
  }, null, 2)}\n`);
  const rows = comparisons.map((c) => `<tr><td>${c.route}</td><td>${c.viewport}</td><td>${c.changedPercent.toFixed(2)}%</td>
    <td><a href="live/${c.file}">Live</a></td><td><a href="preview/${c.file}">Preview</a></td><td><a href="diff/${c.file}">Diff</a></td></tr>`);
  await writeFile(join(output, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8">
<title>Viasat visual comparisons</title><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{font:1rem system-ui;margin:2rem auto;padding:0 1rem;max-width:72rem}table{border-collapse:collapse}th,td{padding:.5rem;text-align:left;border-bottom:1px solid #ccc}</style>
<h1>Viasat visual comparisons</h1><p>Audited main commit <code>${audit.commit}</code>.</p><p>${method}</p>
<table><thead><tr><th>Route</th><th>Viewport</th><th>Changed</th><th colspan="3">Screenshots</th></tr></thead>
<tbody>${rows.join('\n')}</tbody></table></html>\n`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = [
      '## Visual comparison', '',
      `${comparisons.length} comparisons across ${routes.length} routes. Desktop uses 1440 × 900 and mobile uses 390 × 844.`,
      method, 'These measurements are reported separately from the badge score.', '',
      '| Route | Desktop pixels changed | Mobile pixels changed |', '| --- | ---: | ---: |',
      ...routes.map((route) => {
        const values = comparisons.filter((c) => c.route === route)
          .map((c) => c.changedPercent.toFixed(2));
        return `| ${route} | ${values[0]}% | ${values[1]}% |`;
      }),
      '',
    ];
    await writeFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'), { flag: 'a' });
  }
}

async function main() {
  const [source, output] = process.argv.slice(2);
  if (!source || !output) throw Error('Usage: node visual.mjs <dragoscore.json> <new output directory>');
  const audit = JSON.parse(await readFile(source, 'utf8'));
  await mkdir(output);
  await Promise.all(['live', 'preview', 'diff'].map((name) => mkdir(join(output, name))));
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    await verifyRuntime(context.request, audit.runtimeSha256);
    const comparisons = [];
    const pairs = routes.flatMap((route) => Object.entries(sizes)
      .map(([viewport, size]) => ({ route, viewport, size })));
    // Limit browser and image memory to one comparison at a time.
    /* eslint-disable no-await-in-loop */
    for (let i = 0; i < pairs.length; i += 1) {
      const { route, viewport, size } = pairs[i];
      process.stdout.write(`Comparing ${viewport} ${route}\n`);
      const [before, after] = await Promise.all([
        capturePage(browser, live, route, size), capturePage(browser, preview, route, size),
      ]);
      const { image, ...metrics } = compareScreenshots(before, after);
      const file = `${route.slice(1).replaceAll('/', '__') || 'home'}-${viewport}.png`;
      await Promise.all([
        writeFile(join(output, 'live', file), before), writeFile(join(output, 'preview', file), after),
        writeFile(join(output, 'diff', file), image),
      ]);
      comparisons.push({
        route, viewport, file, ...metrics,
      });
    }
    /* eslint-enable no-await-in-loop */
    await verifyRuntime(context.request, audit.runtimeSha256);
    await writeReports(output, audit, comparisons);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1; });
}
