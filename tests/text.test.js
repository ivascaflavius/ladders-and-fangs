// tests/text.test.js
// Both languages have to say the same things, and index.html may only ask for
// wording that exists.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXTS, T, setLanguage, deviceLanguage, logText } from '../js/text.js';
import * as Game from '../js/game.js';
import { ACHIEVEMENTS } from '../js/stats.js';
import BoardData from '../js/board-data.js';

const shape = (node) => {
  if (typeof node === 'function') return `function(${node.length})`;
  if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, shape(v)]));
  return typeof node;
};

test('both languages have the same entries', () => {
  assert.deepEqual(shape(TEXTS.ro), shape(TEXTS.en));
});

test('Romanian uses comma-below letters, not the old cedilla ones', () => {
  assert.doesNotMatch(readFileSync(new URL('../js/text/ro.js', import.meta.url), 'utf8'), /[şţŞŢ]/);
});

test('everything index.html asks for exists', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const keys = [...html.matchAll(/data-t(?:-label|-placeholder)?="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length > 80);
  keys.forEach((key) => assert.equal(typeof key.split('.').reduce((n, k) => n?.[k], TEXTS.en), 'string', key));
});

test('every card, board and achievement has a name', () => {
  Object.values(Game.CARD_TYPES).forEach((type) => assert.ok(TEXTS.en.cards[type]?.label, type));
  [...BoardData.getBoardList(), { id: 'random' }].forEach(({ id }) => assert.ok(TEXTS.en.boards[id], id));
  ACHIEVEMENTS.forEach(({ id }) => assert.ok(TEXTS.en.achievements[id], id));
});

test('the log is read in the player’s language, and kept in English', () => {
  let state = Game.createInitialState('Ana', 'Bo', 'classic');
  state = Game.reduce(state, { ...Game.prepareRollEvent(state, 'host'), values: [1, 3] });
  const entry = state.log.at(-1);
  setLanguage('ro');
  assert.equal(logText(entry), 'Ana a dat 1 și 3.');
  assert.equal(entry.text, 'Ana rolled a 1 and a 3.');
  assert.equal(logText({ text: 'From an older copy' }), 'From an older copy');
  assert.equal(logText({ id: 'constructor', args: [], text: 'x' }), 'x');
  assert.equal(TEXTS.ro.stats.slide(20), 'Cea mai lungă alunecare: 20 de pătrate');
  setLanguage('en');
  assert.equal(T.computer, 'Computer');
});

test('the device decides the language until the player does', () => {
  assert.equal(deviceLanguage(['fr-FR', 'ro-RO', 'en']), 'ro');
  assert.equal(deviceLanguage(['de']), 'en');
});
