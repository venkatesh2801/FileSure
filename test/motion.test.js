import test from 'node:test';
import assert from 'node:assert/strict';
import { Glide, curve, swap, stagger } from '../js/motion.js';

test('sales are fully gone before profit appears, for every column', () => {
  for (let t = 0; t <= 1.0001; t += 0.01) for (let i = 0; i < 9; i++) {
    const s = swap(t, i, 9);
    assert.ok(s.sales === 0 || s.profit === 0, `t=${t} column ${i}`);
  }
  for (let i = 0; i < 9; i++) {
    assert.deepEqual(swap(0, i, 9), { sales: 1, profit: 0 });
    assert.deepEqual(swap(1, i, 9), { sales: 0, profit: 1 });
  }
});

test('a glide reaches its target without swinging past it, at any frame rate', () => {
  for (const fps of [20, 60, 120]) {
    const g = new Glide(0);
    let top = 0;
    for (let n = 0; n < fps * 4; n++) { g.step(1, 1 / fps); top = Math.max(top, g.value); }
    assert.equal(g.value, 1);
    assert.ok(top < 1.001);
  }
});

test('the camera curve passes through every point and stays between them', () => {
  const points = [[0], [10], [10], [4]];
  points.forEach((p, i) => assert.ok(Math.abs(curve(points, i)[0] - p[0]) < 1e-9));
  for (let t = 0; t <= 3; t += 0.05) assert.ok(curve(points, t)[0] > -1e-9 && curve(points, t)[0] < 10 + 1e-9);
});

test('staggered items all start at 0 and end at 1', () => {
  for (const n of [1, 9]) for (let i = 0; i < n; i++) { assert.equal(stagger(0, i, n), 0); assert.ok(stagger(1, i, n) > 0.999); }
});
