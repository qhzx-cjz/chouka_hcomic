import test from 'node:test';
import assert from 'node:assert/strict';
import { draw, fresh, levels } from '../src/game.js';

const pool = levels.map(rank => ({ id: rank, rank }));
test('pity applies to consecutive singles and across packs', () => {
  let state = fresh();
  for (let i = 0; i < 9; i++) state = draw(pool, state, 1, () => .99).state;
  const next = draw(pool, state, 10, () => .99);
  assert.equal(next.batch[0].id, 'SR');
  assert.equal(next.batch[1].first, false);
  assert.equal(next.state.streak, 9);
  assert.equal(next.state.total, 19);
  assert.equal(state.total, 9);
  assert.equal(next.state.counts.R, 18);
  assert.equal(draw(pool, next.state, 1, () => 0).state.streak, 0);
});
test('first discovery only once per title and persistent history bounded', () => {
  let state = fresh();
  for (let i = 0; i < 110; i++) state = draw(pool.slice(0,1), state, 10).state;
  assert.equal(state.history.length, 100);
  assert.equal(state.counts.UR, 1100);
  assert.equal(state.history[0].batch.some(c => c.first), false);
});
test('weighted draw has the advertised cutoffs', () => {
  const rolls = [.01, .021, .099, .101, .34, .36, .99];
  assert.deepEqual(rolls.map(x => draw(pool, fresh(), 1, () => x).batch[0].id),
    ['UR', 'SSR', 'SSR', 'SR', 'SR', 'R', 'R']);
});
