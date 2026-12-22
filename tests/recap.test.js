// tests/recap.test.js
// The match recap and the daily result built from it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRecap } from '../js/recap.js';
import { dailyResultOf, shareText, todayKey, dailyBoardId } from '../js/daily.js';
import BoardData from '../js/board-data.js';

const state = {
  winner: 'host',
  players: { host: { name: 'Ana' }, guest: { name: 'Bo' } },
  stats: { turns: 3 },
  history: [[5, 0], [5, 38], [43, 0]],
  log: [
    { kind: 'turn', text: 'Turn 1' }, { kind: 'info', text: 'Ana moved' },
    { kind: 'turn', text: 'Turn 2' }, { kind: 'ladder', text: 'Bo climbed' },
    { kind: 'turn', text: 'Turn 3' }, { kind: 'ladder', text: 'Ana climbed' }, { kind: 'capture', text: "Ana captured Bo's token on 38!" },
  ],
};

test('leads are seen from the viewer, and the biggest swing is explained', () => {
  const recap = buildRecap(state, 'host');
  assert.deepEqual(recap.leads, [0, 5, -33, 43]);
  assert.deepEqual(recap.turning, { turn: 3, swing: 76, text: "Ana captured Bo's token on 38!" });
  assert.deepEqual(buildRecap(state, 'guest').leads.map((n) => n + 0), [0, -5, 33, -43]);
});

test('a match too short to chart has no recap', () => {
  assert.equal(buildRecap({ log: [], history: [] }, 'host'), null);
});

test('the daily result and its shareable text', () => {
  const result = dailyResultOf(state, 'host', '2026-01-31');
  assert.equal(result.won, true);
  assert.equal(result.captures, 1);
  assert.equal(Array.from(result.strip).length, 10);
  assert.match(shareText(result), /Won in 4 turns, 1 capture\n/);
  assert.equal(todayKey(new Date(2026, 0, 5)), '2026-01-05');
  assert.ok(BoardData.isValidBoardId('classic') && /^random-[a-z0-9]{1,16}$/.test(dailyBoardId('2026-01-05')));
});
