import assert from 'node:assert/strict';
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
