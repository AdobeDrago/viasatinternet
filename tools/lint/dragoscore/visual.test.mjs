import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdtemp, readFile, rm, writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { PNG } from 'pngjs';
import { compareScreenshots } from './visual.mjs';

function solid(width, height, color) {
  const png = new PNG({ width, height });
  png.data.fill(Buffer.from([...color, 255]));
  return PNG.sync.write(png);
}

test('visual diff counts changed pixels and all extra rows on either site', () => {
  const black = solid(20, 20, [0, 0, 0]);
  const white = solid(20, 20, [255, 255, 255]);
  const taller = solid(20, 25, [0, 0, 0]);
  assert.equal(compareScreenshots(black, black).changedPixels, 0);
  assert.equal(compareScreenshots(black, white).changedPercent, 100);
  [compareScreenshots(black, taller), compareScreenshots(taller, black)].forEach((result) => {
    assert.equal(result.changedPixels, 100);
    assert.equal(result.totalPixels, 500);
    assert.equal(result.changedPercent, 20);
    const diff = PNG.sync.read(result.image);
    assert.equal(diff.height, 25);
    assert.deepEqual([...diff.data.subarray(-4)], [255, 0, 128, 255]);
  });
  assert.throws(() => compareScreenshots(black, solid(19, 20, [0, 0, 0])), /same capture width/);
});

test('missing screenshots produce a report and a successful visual step', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dragoscore-visual-'));
  try {
    const source = join(dir, 'audit.json');
    const reason = 'Live reference returned 403';
    await writeFile(source, JSON.stringify({ unavailable: { '/': { mobile: reason } } }));
    const output = execFileSync('node', ['tools/lint/dragoscore/visual.mjs', source, dir], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_STEP_SUMMARY: join(dir, 'summary.md') },
    });
    assert.match(output, /0\/26 screenshot pairs compared/);
    const { comparisons } = JSON.parse(await readFile(join(dir, 'comparisons.json'), 'utf8'));
    assert.equal(comparisons.length, 26);
    assert.ok(comparisons.every((pair) => pair.unavailable));
    const mobileHome = comparisons.find((pair) => pair.route === '/' && pair.viewport === 'mobile');
    assert.equal(mobileHome.reason, reason);
    const plans = comparisons.find((pair) => pair.route === '/satellite-internet/plans');
    assert.equal(plans.liveUrl, 'https://www.viasatinternet.com/satellite-internet/plans/');
    assert.equal(plans.previewUrl, 'https://main--viasatinternet--adobedrago.aem.page/satellite-internet/plans');
    const summary = await readFile(join(dir, 'summary.md'), 'utf8');
    assert.ok(summary.includes(`[Live](${plans.liveUrl}) · [EDS](${plans.previewUrl})`));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
